const input = document.getElementById("token");
const statusEl = document.getElementById("status");

function show(text, cls) {
  statusEl.textContent = text;
  statusEl.className = cls || "";
}

chrome.storage.local.get("ingestToken").then(({ ingestToken }) => {
  if (ingestToken) input.value = ingestToken;
});

document.getElementById("save").addEventListener("click", async () => {
  await chrome.storage.local.set({ ingestToken: input.value.trim() });
  show("Gespeichert.", "ok");
});

document.getElementById("test").addEventListener("click", async () => {
  show("Prüfe Verbindung …");
  try {
    const res = await fetch("http://127.0.0.1:8000/api/health");
    show(res.ok ? "Media DNA ist erreichbar." : `Media DNA antwortet mit Status ${res.status}.`, res.ok ? "ok" : "err");
  } catch {
    show("Media DNA ist nicht erreichbar. Läuft das Programm?", "err");
  }
});
