const API_URL = "http://127.0.0.1:8000/api/ingest/youtube";

// Der Token wird in den Optionen der Erweiterung eingetragen (chrome.storage) und steht nicht im Code.
async function getToken() {
  const { ingestToken } = await chrome.storage.local.get("ingestToken");
  return (ingestToken || "").trim();
}

// Nach der Installation direkt die Optionen öffnen, damit der Token eingetragen werden kann.
chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === "install") chrome.runtime.openOptionsPage();
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type !== "MEDIA_DNA_YT_EVENT") return;
  getToken()
    .then((token) =>
      fetch(API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Local-Token": token
        },
        body: JSON.stringify(msg.payload)
      })
    )
    .then((res) => {
      if (res.status === 401 || res.status === 403) {
        console.warn("[Media DNA] Token abgelehnt – bitte in den Optionen der Erweiterung prüfen.");
      }
      console.log("[Media DNA] Backend:", res.status, msg.payload.is_short ? "[SHORT]" : "[VIDEO]", msg.payload.title);
    })
    .catch((err) => console.error("[Media DNA] Verbindungsfehler:", err));
});
