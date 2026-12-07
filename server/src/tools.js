// Tools the agent can call. All are READ-ONLY (Part 02 never changes data).
// Every result carries `sourceId`s so the answer can be traced back.
import { getCandidates, getCandidateById, getJobs } from "./store.js";
import { searchDocuments } from "./documents.js";

export const toolDefinitions = [
  {
    type: "function",
    function: {
      name: "search_candidates",
      description:
        "Query LIVE candidate data. Filter by stage, job, skill, location, max notice period, or minimum experience. Returns matching candidates with their ids.",
      parameters: {
        type: "object",
        properties: {
          stage: { type: "string", enum: ["applied", "screening", "interview", "offer", "hired", "rejected"] },
          jobId: { type: "string", description: "Job id like J1" },
          skill: { type: "string", description: "One skill, e.g. react" },
          location: { type: "string" },
          maxNoticePeriodDays: { type: "number", description: "Only candidates whose notice period is <= this" },
          minExperienceYears: { type: "number" },
          excludeRejected: { type: "boolean", description: "Default true" }
        }
      }
    }
  },
  {
    type: "function",
    function: {
      name: "get_candidate",
      description: "Get full LIVE details of one candidate by id (e.g. C3).",
      parameters: { type: "object", properties: { id: { type: "string" } }, required: ["id"] }
    }
  },
  {
    type: "function",
    function: {
      name: "list_jobs",
      description: "List all jobs (id, title, location, open/closed).",
      parameters: { type: "object", properties: {} }
    }
  },
  {
    type: "function",
    function: {
      name: "search_policy_documents",
      description:
        "Search uploaded policy / company documents. Use this for rules and definitions, e.g. what 'join soon' means, remote rules, offer approvals.",
      parameters: {
        type: "object",
        properties: { query: { type: "string" } },
        required: ["query"]
      }
    }
  }
];

const candidateSource = (c) => ({ sourceId: `candidate:${c.id}`, ...c });

export function searchCandidates(args = {}) {
  const excludeRejected = args.excludeRejected !== false && args.stage !== "rejected";
  const results = getCandidates().filter((c) => {
    if (excludeRejected && c.stage === "rejected") return false;
    if (args.stage && c.stage !== args.stage) return false;
    if (args.jobId && c.jobId.toLowerCase() !== args.jobId.toLowerCase()) return false;
    if (args.skill && !c.skills.some((s) => s.toLowerCase() === args.skill.toLowerCase())) return false;
    if (args.location && c.location.toLowerCase() !== args.location.toLowerCase()) return false;
    if (args.maxNoticePeriodDays != null && !(c.noticePeriodDays <= args.maxNoticePeriodDays)) return false;
    if (args.minExperienceYears != null && !(c.experienceYears >= args.minExperienceYears)) return false;
    return true;
  });
  return { count: results.length, candidates: results.map(candidateSource) };
}

export function runTool(name, args = {}) {
  switch (name) {
    case "search_candidates":
      return searchCandidates(args);
    case "get_candidate": {
      const c = getCandidateById(args.id);
      return c ? candidateSource(c) : { error: `No candidate with id ${args.id}` };
    }
    case "list_jobs":
      return { jobs: getJobs().map((j) => ({ sourceId: `job:${j.id}`, ...j })) };
    case "search_policy_documents": {
      const hits = searchDocuments(args.query || "");
      return hits.length
        ? { results: hits.map((h) => ({ sourceId: `doc:${h.id}`, doc: h.doc, section: h.section, text: h.text, score: h.score })) }
        : { results: [], note: "No matching text in uploaded documents." };
    }
    default:
      return { error: `Unknown tool ${name}` };
  }
}

// Collect every source the tools returned, so citations can be validated.
export function collectSources(result, into = new Map()) {
  const visit = (v) => {
    if (Array.isArray(v)) return v.forEach(visit);
    if (v && typeof v === "object") {
      if (v.sourceId) {
        const [type] = v.sourceId.split(":");
        into.set(v.sourceId, {
          id: v.sourceId,
          type: type === "doc" ? "document" : type,
          label:
            type === "candidate" ? `Candidate ${v.id} – ${v.name}` :
            type === "job" ? `Job ${v.id} – ${v.title}` :
            `${v.doc} › ${v.section}`,
          snippet: type === "doc" ? v.text.slice(0, 200) : undefined
        });
      }
      Object.values(v).forEach(visit);
    }
  };
  visit(result);
  return into;
}
