const I18N = {
  de: {
    idle: "Inaktiv",
    notSupported: "Kein YouTube- oder Twitch-Tab aktiv",
    waiting: "Warte auf Wiedergabe…",
    lastSync: "Letzter Sync",
    ignoreTab: "Diesen Tab ignorieren",
    ignoreTabSub: "Pausiert Tracking nur für diesen Tab",
    ignoreMuted: "Stummgeschaltete Tabs ignorieren",
    ignoreMutedSub: "Zählt gemutete Streams & Videos nicht",
    dashboard: "Dashboard öffnen",
    options: "Token & Optionen",
    pausedIgnored: "Tracking für diesen Tab pausiert.",
    pausedMuted: "Pausiert, da dieser Tab/Player stumm ist.",
    pausedAd: "Werbung erkannt – pausiert.",
    noToken: "Kein Token hinterlegt – bitte in den Optionen setzen.",
    httpOffline: "Offline",
    httpWait: "Bereit",
  },
  en: {
    idle: "Idle",
    notSupported: "No active YouTube or Twitch tab",
    waiting: "Waiting for playback…",
    lastSync: "Last sync",
    ignoreTab: "Ignore this tab",
    ignoreTabSub: "Pauses tracking for this tab only",
    ignoreMuted: "Ignore muted tabs",
    ignoreMutedSub: "Skip muted streams & videos",
    dashboard: "Open Dashboard",
    options: "Token & Options",
    pausedIgnored: "Tracking paused for this tab.",
    pausedMuted: "Paused because this tab/player is muted.",
    pausedAd: "Ad detected – paused.",
    noToken: "No token configured – set it in Options.",
    httpOffline: "Offline",
    httpWait: "Ready",
  },
};

const PLATFORM_META = {
  twitch: { label: "Twitch", color: "#9146FF" },
  youtube: { label: "YouTube", color: "#FF0033" },
  youtube_short: { label: "YT Shorts", color: "#FF5E7E" },
};

let currentState = null;

function fmtSeconds(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  return `${m}:${String(r).padStart(2, "0")}`;
}

function render(data) {
  currentState = data;
  const lang = data.uiLang === "en" ? "en" : "de";
  const t = I18N[lang];

  document.getElementById("langDe").classList.toggle("active", lang === "de");
  document.getElementById("langEn").classList.toggle("active", lang === "en");
  document.getElementById("lblIgnoreTab").textContent = t.ignoreTab;
  document.getElementById("subIgnoreTab").textContent = t.ignoreTabSub;
  document.getElementById("lblIgnoreMuted").textContent = t.ignoreMuted;
  document.getElementById("subIgnoreMuted").textContent = t.ignoreMutedSub;
  document.getElementById("btnDashboard").textContent = t.dashboard;
  document.getElementById("btnOptions").textContent = t.options;

  const chkIgnoreTab = document.getElementById("chkIgnoreTab");
  chkIgnoreTab.checked = Boolean(data.ignored);
  chkIgnoreTab.disabled = !data.isSupported;

  const chkIgnoreMuted = document.getElementById("chkIgnoreMuted");
  chkIgnoreMuted.checked = Boolean(data.ignoreMutedTabs);

  const dot = document.getElementById("platformDot");
  const pLabel = document.getElementById("platformLabel");
  const httpPill = document.getElementById("httpPill");
  const titleEl = document.getElementById("titleEl");
  const channelEl = document.getElementById("channelEl");
  const watchEl = document.getElementById("watchEl");
  const noticeEl = document.getElementById("noticeEl");

  const st = data.tabState;
  const pInfo = st?.platform ? PLATFORM_META[st.platform] : null;

  if (!data.isSupported) {
    dot.style.background = "#71717A";
    pLabel.textContent = t.idle;
    titleEl.textContent = t.notSupported;
    if (data.lastGlobalSync) {
      const g = data.lastGlobalSync;
      channelEl.textContent = `${t.lastSync}: ${g.channel || g.title || g.platform}`;
      watchEl.textContent = g.status ? `HTTP ${g.status}` : t.httpOffline;
    } else {
      channelEl.textContent = "";
      watchEl.textContent = "";
    }
  } else if (st && (st.title || st.channel)) {
    dot.style.background = st.active ? (pInfo?.color || "#1DB954") : "#71717A";
    pLabel.textContent = pInfo?.label || t.idle;
    titleEl.textContent = st.title || st.channel;
    const subParts = [st.channel, st.category].filter(Boolean);
    channelEl.textContent = subParts.join(" · ");
    watchEl.textContent = st.watchedSeconds > 0 ? fmtSeconds(st.watchedSeconds) : "";
  } else {
    dot.style.background = data.url.includes("twitch.tv") ? "#9146FF" : "#FF0033";
    pLabel.textContent = data.url.includes("twitch.tv") ? "Twitch" : "YouTube";
    titleEl.textContent = t.waiting;
    channelEl.textContent = "";
    watchEl.textContent = "";
  }

  const httpCode = st?.lastHttpStatus ?? data.lastGlobalSync?.status ?? null;
  httpPill.className = "http-pill";
  if (httpCode === null) {
    httpPill.textContent = t.httpWait;
  } else if (httpCode === 0) {
    httpPill.textContent = t.httpOffline;
    httpPill.classList.add("err");
  } else if (httpCode >= 200 && httpCode < 300) {
    httpPill.textContent = `${httpCode} OK`;
    httpPill.classList.add("ok");
  } else if (httpCode === 401 || httpCode === 403) {
    httpPill.textContent = `${httpCode} Token`;
    httpPill.classList.add("err");
  } else {
    httpPill.textContent = `HTTP ${httpCode}`;
    httpPill.classList.add("warn");
  }

  noticeEl.className = "notice hidden";
  if (!data.hasToken) {
    noticeEl.textContent = t.noToken;
    noticeEl.className = "notice err";
  } else if (data.ignored || st?.pauseReason === "ignored") {
    noticeEl.textContent = t.pausedIgnored;
    noticeEl.className = "notice";
  } else if (st?.pauseReason === "muted" || (data.ignoreMutedTabs && data.tabMuted && data.isSupported)) {
    noticeEl.textContent = t.pausedMuted;
    noticeEl.className = "notice";
  } else if (st?.pauseReason === "ad") {
    noticeEl.textContent = t.pausedAd;
    noticeEl.className = "notice";
  }
}

function loadState() {
  chrome.runtime.sendMessage({ type: "MEDIA_DNA_POPUP_GET_STATE" }, (res) => {
    if (chrome.runtime.lastError || !res || res.error) return;
    render(res);
  });
}

document.getElementById("chkIgnoreTab").addEventListener("change", () => {
  if (!currentState?.tabId) return;
  chrome.runtime.sendMessage(
    { type: "MEDIA_DNA_POPUP_TOGGLE_IGNORE", tabId: currentState.tabId },
    () => loadState()
  );
});

document.getElementById("chkIgnoreMuted").addEventListener("change", (e) => {
  chrome.runtime.sendMessage(
    { type: "MEDIA_DNA_POPUP_SET_IGNORE_MUTED", value: e.target.checked },
    () => loadState()
  );
});

document.getElementById("langDe").addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "MEDIA_DNA_POPUP_SET_LANG", value: "de" }, () => loadState());
});

document.getElementById("langEn").addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "MEDIA_DNA_POPUP_SET_LANG", value: "en" }, () => loadState());
});

document.getElementById("btnDashboard").addEventListener("click", () => {
  chrome.tabs.create({ url: "http://127.0.0.1:8000" });
});

document.getElementById("btnOptions").addEventListener("click", () => {
  chrome.runtime.openOptionsPage();
});

loadState();
setInterval(loadState, 2000);