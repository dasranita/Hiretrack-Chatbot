# HireTrack – AI Chatbot (Part 02)

An AI recruiting assistant that answers questions like **"Who can join soon?"** from **live candidate data** and an **uploaded policy document**, **names its sources**, and **says "I don't know"** when it has no answer.

**Stack:** React (Vite) · Node.js / Express · JSON data store · Groq LLM API (any OpenAI-compatible API works) with tool calling

---

## How it works

```
User question
   │
   ▼
Express /api/chat ──► LLM (Groq, openai/gpt-oss-20b, tool calling)
                        │  decides which tools to call
                        ▼
        ┌──────────────────────────────────────────┐
        │ search_candidates   → live candidate data │
        │ get_candidate       → one candidate       │
        │ list_jobs           → jobs                │
        │ search_policy_documents → uploaded docs   │
        └──────────────────────────────────────────┘
                        │ results carry sourceIds
                        ▼
              LLM writes answer with [sourceId] citations
                        │
                        ▼
      Server checks citations against real tool results
        • fake citations are removed
        • no valid citation  ⇒  "I don't know"
                        │
                        ▼
        React UI shows answer + numbered sources + tools used
```

Example for "Who can join soon?":
1. Agent searches the policy → finds *"can join soon = notice period 30 days or less"* `[doc:hiring-policy.md#1]`
2. Agent calls `search_candidates({ maxNoticePeriodDays: 30 })` on live data
3. Answers with each candidate cited, e.g. `Priya Nair – 0 days [candidate:C3]`

## Key decisions (plain words)

| Decision | Why |
|---|---|
| **Tool calling, not stuffing all data in the prompt** | The model reads *live* data each time and only what it needs. |
| **Citations checked on the server** | "Names its sources" and "admits when it does not know" are enforced in code (`finalizeAnswer` in `agent.js`), not just asked for in the prompt. An answer that can't point at real data becomes "I don't know". |
| **BM25 keyword search instead of embeddings** | No second API key, deterministic, easy to test; enough for short policy docs. Can be swapped for a vector DB later. |
| **Read-only tools** | Part 02 can never change data. Writes belong to Part 03 (safe actions with user approval). |
| **Any OpenAI-compatible LLM** | The Groq default is `openai/gpt-oss-20b`; set `LLM_BASE_URL` + `LLM_MODEL` to use another provider/model. |
| **`temperature: 0`, max 6 tool steps** | Repeatable answers and no infinite loops. |

## Project structure

```
hiretrack-chatbot/
├── README.md
├── .gitignore
├── server/
│   ├── package.json
│   ├── .env.example           # copy to .env and add your API key
│   ├── data/
│   │   ├── seed.json          # sample jobs + candidates (copied to db.json on first run)
│   │   └── hiring-policy.md   # sample policy, loaded at startup
│   ├── src/
│   │   ├── index.js           # Express routes: /api/chat, /api/documents, /api/candidates
│   │   ├── agent.js           # LLM tool-calling loop + citation check / "I don't know"
│   │   ├── tools.js           # tool schemas + read-only implementations
│   │   ├── documents.js       # upload store, chunking, BM25 search
│   │   └── store.js           # JSON data store (swap for your Part 01 DB)
│   └── test/
│       ├── agent.test.js      # agent tests with a fake LLM (no API key needed)
│       └── documents.test.js  # chunking + search tests
└── client/
    ├── package.json
    ├── vite.config.js         # proxies /api → localhost:5000
    ├── index.html
    └── src/
        ├── main.jsx
        ├── App.jsx            # chat UI, sources, doc upload
        ├── api.js
        └── styles.css
```

## Run it locally

**Needs:** Node.js 18+ and a free Groq API key from https://console.groq.com/keys

```bash
# 1. Backend
cd server
npm install
cp .env.example .env        # Windows: copy .env.example .env
# open .env and paste your key into LLM_API_KEY
npm start                   # → http://localhost:5000

# 2. Frontend (new terminal)
cd client
npm install
npm run dev                 # → http://localhost:5173
```

Open http://localhost:5173 and try:
- *Who can join soon?*
- *Which immediate joiners do we have?*
- *Can a Frontend candidate work fully remote?*
- *What is our parental leave policy?* → should answer **"I don't know"** (not in the policy)

Upload your own `.pdf`, `.txt` or `.md` policy from the sidebar; it's searchable right away.

## Tests

```bash
cd server
npm test
```

Tests use a scripted fake LLM, so they run without an API key. They cover: notice-period filtering, the full "who can join soon?" flow with sources, fake citations being removed, and answers without sources becoming "I don't know".

## API

| Method | Path | Body | Returns |
|---|---|---|---|
| POST | `/api/chat` | `{ message, history? }` | `{ answer, sources[], grounded, trace[] }` |
| GET | `/api/documents` | – | uploaded documents |
| POST | `/api/documents` | multipart `file` | `{ name, chunkCount }` |
| DELETE | `/api/documents/:name` | – | `{ ok }` |
| GET | `/api/candidates` | – | live candidates |
| GET | `/api/jobs` | – | jobs |

## Limitations / next steps
- Uploaded documents are kept in memory (lost on restart); the sample policy reloads automatically.
- Keyword search can miss synonyms; embeddings + a vector store would fix that.
- Part 03 will add write tools that propose a change, wait for user approval, and check permissions on the server.
