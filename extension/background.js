const ENDPOINTS = {
  MEDIA_DNA_YT_EVENT: "http://127.0.0.1:8000/api/ingest/youtube",
  MEDIA_DNA_TWITCH_EVENT: "http://127.0.0.1:8000/api/ingest/twitch",
};

async function getToken() {
  const { ingestToken } = await chrome.storage.local.get("ingestToken");
  return (ingestToken || "").trim();
}

chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === "install") chrome.runtime.openOptionsPage();
});

chrome.runtime.onMessage.addListener((msg) => {
  const url = ENDPOINTS[msg?.type];
  if (!url || !msg.payload) return;

  getToken()
    .then((token) =>
      fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Local-Token": token,
        },
        body: JSON.stringify(msg.payload),
      })
    )
    .then((res) => {
      if (res.status === 401 || res.status === 403) {
        chrome.action?.setBadgeText({ text: "!" });
        chrome.action?.setBadgeBackgroundColor({ color: "#EF4444" });
        console.warn("[Media DNA] Token abgelehnt – bitte in den Optionen der Erweiterung prüfen.");
      } else if (res.ok) {
        chrome.action?.setBadgeText({ text: "" });
      }
      const tag =
        msg.type === "MEDIA_DNA_TWITCH_EVENT"
          ? "[TWITCH]"
          : msg.payload.is_short
            ? "[SHORT]"
            : "[VIDEO]";
      console.log("[Media DNA] Backend:", res.status, tag, msg.payload.title || msg.payload.channel);
    })
    .catch((err) => console.error("[Media DNA] Verbindungsfehler:", err));
});