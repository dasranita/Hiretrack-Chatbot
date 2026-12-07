import { test, before } from "node:test";
import assert from "node:assert/strict";
import { runAgent, finalizeAnswer, IDK, callLLM } from "../src/agent.js";
import { searchCandidates } from "../src/tools.js";
import { loadSampleDocument } from "../src/documents.js";

before(() => loadSampleDocument());

// A scripted fake LLM: returns the given messages in order.
const fakeLLM = (script) => {
  let i = 0;
  return async () => script[i++];
};
const toolCall = (name, args, id = "t1") => ({
  content: null,
  tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }]
});

test("search_candidates filters by notice period and hides rejected", () => {
  const r = searchCandidates({ maxNoticePeriodDays: 30 });
  const ids = r.candidates.map((c) => c.id).sort();
  assert.deepEqual(ids, ["C1", "C3", "C4", "C7"]);
});

test("'who can join soon?' uses policy + live data and returns sources", async () => {
  const llm = fakeLLM([
    toolCall("search_policy_documents", { query: "join soon notice period" }, "a"),
    toolCall("search_candidates", { maxNoticePeriodDays: 30 }, "b"),
    {
      content:
        "Policy says join soon = notice ≤ 30 days [doc:hiring-policy.md#1].\n- Priya Nair, 0 days [candidate:C3]\n- Sneha Ghosh, 7 days [candidate:C7]"
    }
  ]);
  const out = await runAgent("who can join soon?", [], llm);
  assert.equal(out.grounded, true);
  assert.deepEqual(out.sources.map((s) => s.id), ["doc:hiring-policy.md#1", "candidate:C3", "candidate:C7"]);
  assert.equal(out.trace.length, 2);
});

test("answer with no tool-backed citation becomes I don't know", async () => {
  const llm = fakeLLM([{ content: "The CEO is Alice." }]);
  const out = await runAgent("who is the CEO?", [], llm);
  assert.equal(out.answer, IDK);
  assert.equal(out.grounded, false);
});

test("made-up citations are removed", () => {
  const map = new Map([["candidate:C1", { id: "candidate:C1" }]]);
  const out = finalizeAnswer("Ananya [candidate:C1] and Bob [candidate:C99]", map);
  assert.equal(out.answer.includes("C99"), false);
  assert.deepEqual(out.droppedCitations, ["candidate:C99"]);
});

test("model saying I don't know is passed through", async () => {
  const llm = fakeLLM([
    toolCall("search_policy_documents", { query: "parental leave" }),
    { content: "I don't know. The policy document does not mention parental leave." }
  ]);
  const out = await runAgent("what is the parental leave policy?", [], llm);
  assert.equal(out.grounded, false);
  assert.match(out.answer, /I don't know/);
});

test("callLLM defaults to Groq's supported tool-use model", async () => {
  const originalEnv = {
    apiKey: process.env.LLM_API_KEY,
    baseUrl: process.env.LLM_BASE_URL,
    model: process.env.LLM_MODEL
  };
  const originalFetch = globalThis.fetch;
  let requestBody;
  try {
    process.env.LLM_API_KEY = "test-key";
    process.env.LLM_BASE_URL = "https://example.test/v1";
    delete process.env.LLM_MODEL;
    globalThis.fetch = async (_url, options) => {
      requestBody = JSON.parse(options.body);
      return { ok: true, json: async () => ({ choices: [{ message: { content: "ok" } }] }) };
    };

    await callLLM([]);
    assert.equal(requestBody.model, "openai/gpt-oss-20b");
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries({
      LLM_API_KEY: originalEnv.apiKey,
      LLM_BASE_URL: originalEnv.baseUrl,
      LLM_MODEL: originalEnv.model
    })) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
