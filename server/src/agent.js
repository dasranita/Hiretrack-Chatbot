// The agent loop: LLM decides which tools to call, we run them, feed results back,
// and repeat until it gives a final answer. Then the SERVER checks the citations:
//   - only citations that match something a tool really returned are kept
//   - an answer with no valid citation is replaced by "I don't know"
// So the "names its sources / admits when it does not know" rule is enforced in code,
// not just requested in the prompt.
import { toolDefinitions, runTool, collectSources } from "./tools.js";

export const IDK =
  "I don't know. I couldn't find that in the live candidate data or the uploaded documents.";

export const SYSTEM_PROMPT = `You are HireTrack Assistant, a recruiting helper.
Rules:
1. Answer ONLY from tool results. Never use outside knowledge or guess.
2. For questions about candidates or jobs, call search_candidates / get_candidate / list_jobs.
3. For rules, definitions or policies (e.g. what "join soon" means), call search_policy_documents FIRST, then apply that rule to live data.
4. After every fact, cite the source in square brackets using the exact sourceId from the tool result, e.g. [candidate:C3] or [doc:hiring-policy.md#1].
5. If the tools do not contain the answer, reply exactly: "I don't know." and briefly say what is missing.
6. You are read-only. You cannot change any data.
Keep answers short and use bullet points for lists.`;

const MAX_STEPS = 6;
const CITATION_RE = /\[((?:candidate|job|doc):[^\]\s]+)\]/g;

export async function callLLM(messages, { tools = toolDefinitions } = {}) {
  const base = process.env.LLM_BASE_URL || "https://api.groq.com/openai/v1";
  const key = process.env.LLM_API_KEY;
  if (!key) throw new Error("LLM_API_KEY is not set. Copy server/.env.example to server/.env and add your key.");
  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: process.env.LLM_MODEL || "openai/gpt-oss-20b",
      messages,
      tools,
      tool_choice: "auto",
      temperature: 0
    })
  });
  if (!res.ok) throw new Error(`LLM API error ${res.status}: ${await res.text()}`);
  const data = await res.json();
  return data.choices[0].message;
}

export function finalizeAnswer(text, sourceMap) {
  const answer = (text || "").trim();
  const cited = [...answer.matchAll(CITATION_RE)].map((m) => m[1]);
  const valid = [...new Set(cited.filter((id) => sourceMap.has(id)))];
  const invalid = [...new Set(cited.filter((id) => !sourceMap.has(id)))];

  const saysIdk = /i don'?t know/i.test(answer);
  if (saysIdk || !answer) {
    return { answer: answer || IDK, sources: [], grounded: false };
  }
  if (!valid.length) {
    // The model answered but could not point at real data: refuse instead of guessing.
    return { answer: IDK, sources: [], grounded: false, droppedCitations: invalid };
  }
  // Strip made-up citation tags so the user never sees a fake source.
  let cleaned = answer;
  for (const bad of invalid) cleaned = cleaned.split(`[${bad}]`).join("");
  return { answer: cleaned.trim(), sources: valid.map((id) => sourceMap.get(id)), grounded: true, droppedCitations: invalid };
}

/**
 * @param {string} question
 * @param {Array<{role:string,content:string}>} history previous user/assistant turns
 * @param {Function} llm injectable for tests
 */
export async function runAgent(question, history = [], llm = callLLM) {
  const messages = [
    { role: "system", content: SYSTEM_PROMPT },
    ...history.slice(-6).map(({ role, content }) => ({ role, content })),
    { role: "user", content: question }
  ];
  const sourceMap = new Map();
  const trace = [];

  for (let step = 0; step < MAX_STEPS; step++) {
    const msg = await llm(messages);
    messages.push({ role: "assistant", content: msg.content ?? "", ...(msg.tool_calls ? { tool_calls: msg.tool_calls } : {}) });

    if (!msg.tool_calls?.length) {
      return { ...finalizeAnswer(msg.content, sourceMap), trace };
    }

    for (const call of msg.tool_calls) {
      let args = {};
      try {
        args = JSON.parse(call.function.arguments || "{}");
      } catch {
        args = {};
      }
      const result = runTool(call.function.name, args);
      collectSources(result, sourceMap);
      trace.push({ tool: call.function.name, args });
      messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(result) });
    }
  }
  return { answer: IDK, sources: [], grounded: false, trace };
}
