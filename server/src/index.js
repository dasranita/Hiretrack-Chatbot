import "dotenv/config";
import express from "express";
import cors from "cors";
import multer from "multer";
import { runAgent } from "./agent.js";
import { addDocument, listDocuments, removeDocument, loadSampleDocument } from "./documents.js";
import { getCandidates, getJobs } from "./store.js";

const app = express();
app.use(cors());
app.use(express.json());

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

loadSampleDocument();

app.get("/api/health", (_req, res) => res.json({ ok: true }));
app.get("/api/candidates", (_req, res) => res.json(getCandidates()));
app.get("/api/jobs", (_req, res) => res.json(getJobs()));

// ---- Documents ----
app.get("/api/documents", (_req, res) => res.json(listDocuments()));

app.post("/api/documents", upload.single("file"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "No file uploaded (field name: file)" });
    const name = req.file.originalname;
    let text;
    if (/\.pdf$/i.test(name)) {
      const pdfParse = (await import("pdf-parse/lib/pdf-parse.js")).default;
      text = (await pdfParse(req.file.buffer)).text;
    } else if (/\.(txt|md)$/i.test(name)) {
      text = req.file.buffer.toString("utf8");
    } else {
      return res.status(400).json({ error: "Only .pdf, .txt or .md files are supported" });
    }
    if (!text.trim()) return res.status(400).json({ error: "Could not read any text from this file" });
    res.status(201).json(addDocument(name, text));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete("/api/documents/:name", (req, res) => {
  removeDocument(req.params.name);
  res.json({ ok: true });
});

// ---- Chat ----
app.post("/api/chat", async (req, res) => {
  const { message, history = [] } = req.body || {};
  if (!message || typeof message !== "string") return res.status(400).json({ error: "message is required" });
  try {
    res.json(await runAgent(message, history));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`HireTrack chatbot API on http://localhost:${PORT}`));
