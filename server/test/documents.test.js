import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { addDocument, searchDocuments, clearDocuments, chunkText, listDocuments } from "../src/documents.js";

beforeEach(() => clearDocuments());

test("chunkText keeps section headings and ids", () => {
  const chunks = chunkText("p.md", "# Leave\nTen days per year.\n\n# Remote\nBackend only.");
  assert.equal(chunks.length, 2);
  assert.equal(chunks[0].section, "Leave");
  assert.equal(chunks[1].id, "p.md#2");
});

test("search finds the right policy section", () => {
  addDocument("policy.md", "# Joining\nA candidate can join soon if notice period is 30 days or less.\n\n# Remote\nRemote is allowed for backend roles.");
  const hits = searchDocuments("who can join soon notice period");
  assert.ok(hits.length > 0);
  assert.equal(hits[0].section, "Joining");
});

test("search returns nothing for unrelated query", () => {
  addDocument("policy.md", "# Joining\nNotice period rules.");
  assert.deepEqual(searchDocuments("pizza recipe"), []);
});

test("re-uploading a document replaces it", () => {
  addDocument("a.md", "old text");
  addDocument("a.md", "new text here");
  assert.equal(listDocuments().length, 1);
  assert.equal(searchDocuments("old").length, 0);
});
