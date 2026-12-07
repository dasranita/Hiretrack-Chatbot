import { useEffect, useRef, useState } from "react";
import { api } from "./api.js";

const SUGGESTIONS = [
  "Who can join soon?",
  "Which immediate joiners do we have?",
  "Who is in the interview stage for Backend Developer?",
  "Can a Frontend candidate work fully remote?",
  "What is our parental leave policy?"
];

// Replace [candidate:C3] style tags with small numbered markers.
function renderAnswer(text, sources) {
  const index = new Map(sources.map((s, i) => [s.id, i + 1]));
  const parts = text.split(/(\[(?:candidate|job|doc):[^\]\s]+\])/g);
  return parts.map((p, i) => {
    const m = p.match(/^\[(.+)\]$/);
    if (m && index.has(m[1])) return <sup key={i} className="cite">{index.get(m[1])}</sup>;
    return <span key={i}>{p}</span>;
  });
}

export default function App() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [docs, setDocs] = useState([]);
  const [uploadMsg, setUploadMsg] = useState("");
  const endRef = useRef(null);

  const refreshDocs = () => api.listDocuments().then(setDocs).catch(() => {});
  useEffect(() => { refreshDocs(); }, []);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, loading]);

  async function send(text) {
    const question = (text ?? input).trim();
    if (!question || loading) return;
    setInput("");
    const history = messages.map(({ role, content }) => ({ role, content }));
    setMessages((m) => [...m, { role: "user", content: question }]);
    setLoading(true);
    try {
      const res = await api.chat(question, history);
      setMessages((m) => [...m, { role: "assistant", content: res.answer, sources: res.sources || [], grounded: res.grounded, trace: res.trace || [] }]);
    } catch (err) {
      setMessages((m) => [...m, { role: "assistant", content: `Error: ${err.message}`, sources: [], error: true }]);
    } finally {
      setLoading(false);
    }
  }

  async function onUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadMsg("Uploading…");
    try {
      const d = await api.uploadDocument(file);
      setUploadMsg(`Added ${d.name} (${d.chunkCount} sections)`);
      refreshDocs();
    } catch (err) {
      setUploadMsg(err.message);
    }
    e.target.value = "";
  }

  async function onDelete(name) {
    await api.deleteDocument(name);
    refreshDocs();
  }

  return (
    <div className="layout">
      <aside className="sidebar">
        <h1>HireTrack <span>Assistant</span></h1>
        <p className="muted">Answers from live candidate data and your uploaded policy documents. Every answer names its sources.</p>

        <h2>Policy documents</h2>
        <label className="upload">
          <input type="file" accept=".pdf,.txt,.md" onChange={onUpload} />
          + Upload PDF / TXT / MD
        </label>
        {uploadMsg && <p className="muted small">{uploadMsg}</p>}
        <ul className="docs">
          {docs.map((d) => (
            <li key={d.name}>
              <span>📄 {d.name}</span>
              <button onClick={() => onDelete(d.name)} title="Remove">×</button>
            </li>
          ))}
          {!docs.length && <li className="muted small">No documents yet</li>}
        </ul>

        <h2>Try asking</h2>
        {SUGGESTIONS.map((s) => (
          <button key={s} className="suggestion" onClick={() => send(s)}>{s}</button>
        ))}
      </aside>

      <main className="chat">
        <div className="messages">
          {!messages.length && <div className="empty">Ask something like <b>"Who can join soon?"</b></div>}
          {messages.map((m, i) => (
            <div key={i} className={`msg ${m.role} ${m.grounded === false && m.role === "assistant" && !m.error ? "idk" : ""} ${m.error ? "error" : ""}`}>
              <div className="bubble">
                {m.role === "assistant" ? renderAnswer(m.content, m.sources || []) : m.content}
              </div>
              {m.sources?.length > 0 && (
                <div className="sources">
                  <div className="label">Sources</div>
                  {m.sources.map((s, n) => (
                    <div key={s.id} className={`source ${s.type}`} title={s.snippet || ""}>
                      <b>{n + 1}</b> {s.label}
                      {s.snippet && <div className="snippet">"{s.snippet}…"</div>}
                    </div>
                  ))}
                </div>
              )}
              {m.trace?.length > 0 && (
                <details className="trace">
                  <summary>Tools used ({m.trace.length})</summary>
                  {m.trace.map((t, n) => <code key={n}>{t.tool}({JSON.stringify(t.args)})</code>)}
                </details>
              )}
            </div>
          ))}
          {loading && <div className="msg assistant"><div className="bubble typing">Thinking…</div></div>}
          <div ref={endRef} />
        </div>

        <form className="composer" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask about candidates, jobs or policy…" />
          <button disabled={loading || !input.trim()}>Send</button>
        </form>
      </main>
    </div>
  );
}
