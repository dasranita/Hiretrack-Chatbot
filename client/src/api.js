async function handle(res) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export const api = {
  chat: (message, history) =>
    fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, history })
    }).then(handle),
  listDocuments: () => fetch("/api/documents").then(handle),
  uploadDocument: (file) => {
    const form = new FormData();
    form.append("file", file);
    return fetch("/api/documents", { method: "POST", body: form }).then(handle);
  },
  deleteDocument: (name) => fetch(`/api/documents/${encodeURIComponent(name)}`, { method: "DELETE" }).then(handle)
};
