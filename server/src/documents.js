// Uploaded-document store + keyword (BM25) search.
// Why BM25 instead of embeddings: no extra API key, deterministic, easy to test,
// and good enough for short policy documents. Each chunk keeps its doc name and
// section so the chatbot can cite exactly where an answer came from.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SAMPLE_DOC = path.join(__dirname, "..", "data", "hiring-policy.md");

const STOPWORDS = new Set(
  "a an the is are was were be to of and or in on for with at by from as it this that who what which can how do does i we you they their our any all".split(" ")
);

export function tokenize(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t && !STOPWORDS.has(t));
}

// Split into ~paragraph chunks, remembering the nearest markdown heading.
export function chunkText(docName, text, maxChars = 600) {
  const chunks = [];
  let heading = "";
  let buf = "";
  const flush = () => {
    const t = buf.trim();
    if (t) chunks.push({ doc: docName, section: heading || "General", text: t });
    buf = "";
  };
  for (const line of text.split(/\r?\n/)) {
    const h = line.match(/^#{1,6}\s+(.*)/);
    if (h) {
      flush();
      heading = h[1].trim();
      continue;
    }
    if (!line.trim()) {
      if (buf.length > maxChars / 2) flush();
      continue;
    }
    if (buf.length + line.length > maxChars) flush();
    buf += line + "\n";
  }
  flush();
  return chunks.map((c, i) => ({ ...c, id: `${docName}#${i + 1}` }));
}

let chunks = [];
const docs = new Map(); // name -> { name, chunkCount, uploadedAt }

export function addDocument(name, text) {
  removeDocument(name);
  const newChunks = chunkText(name, text);
  chunks.push(...newChunks);
  docs.set(name, { name, chunkCount: newChunks.length, uploadedAt: new Date().toISOString() });
  return docs.get(name);
}

export function removeDocument(name) {
  chunks = chunks.filter((c) => c.doc !== name);
  docs.delete(name);
}

export function listDocuments() {
  return [...docs.values()];
}

export function clearDocuments() {
  chunks = [];
  docs.clear();
}

// BM25 scoring over all chunks.
export function searchDocuments(query, topK = 3) {
  const q = tokenize(query);
  if (!q.length || !chunks.length) return [];
  const tokenized = chunks.map((c) => tokenize(`${c.section} ${c.text}`));
  const N = chunks.length;
  const avgLen = tokenized.reduce((s, t) => s + t.length, 0) / N;
  const df = {};
  for (const toks of tokenized) for (const t of new Set(toks)) df[t] = (df[t] || 0) + 1;
  const k1 = 1.5;
  const b = 0.75;

  return chunks
    .map((c, i) => {
      const toks = tokenized[i];
      let score = 0;
      for (const term of q) {
        const tf = toks.filter((t) => t === term).length;
        if (!tf) continue;
        const idf = Math.log(1 + (N - df[term] + 0.5) / (df[term] + 0.5));
        score += idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * toks.length) / avgLen)));
      }
      return { ...c, score: Number(score.toFixed(3)) };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

export function loadSampleDocument() {
  if (fs.existsSync(SAMPLE_DOC)) addDocument("hiring-policy.md", fs.readFileSync(SAMPLE_DOC, "utf8"));
}
