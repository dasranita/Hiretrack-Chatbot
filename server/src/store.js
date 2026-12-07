// Tiny JSON-file data store. Live data = whatever is in db.json right now.
// If you already have Part 01 (CRUD app), swap these functions for your real DB queries.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, "..", "data");
const DB_FILE = path.join(DATA_DIR, "db.json");
const SEED_FILE = path.join(DATA_DIR, "seed.json");

function load() {
  if (!fs.existsSync(DB_FILE)) fs.copyFileSync(SEED_FILE, DB_FILE);
  return JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
}

export function getJobs() {
  return load().jobs;
}

export function getCandidates() {
  return load().candidates;
}

export function getCandidateById(id) {
  return getCandidates().find((c) => c.id.toLowerCase() === String(id).toLowerCase()) || null;
}
