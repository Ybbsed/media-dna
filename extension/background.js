const ENDPOINTS = {
  MEDIA_DNA_YT_EVENT: "http://127.0.0.1:8000/api/ingest/youtube",
  MEDIA_DNA_TWITCH_EVENT: "http://127.0.0.1:8000/api/ingest/twitch",
};

const sessionStore = chrome.storage.session || chrome.storage.local;

async function getLocalSettings() {
  const data = await chrome.storage.local.get(["ingestToken", "ignoreMutedTabs", "uiLang"]);
  return {
    ingestToken: (data.ingestToken || "").trim(),
    ignoreMutedTabs: Boolean(data.ignoreMutedTabs),
    uiLang: data.uiLang === "en" ? "en" : "de",
  };
}

async function getSessionData() {
  const data = await sessionStore.get(["ignoredTabs", "tabStates", "lastGlobalSync"]);
  return {
    ignoredTabs: Array.isArray(data.ignoredTabs) ? data.ignoredTabs : [],
    tabStates: data.tabStates && typeof data.tabStates === "object" ? data.tabStates : {},
    lastGlobalSync: data.lastGlobalSync || null,
  };
}

async function setSessionData(patch) {
  await sessionStore.set(patch);
}

async function pushFlagsToTab(tabId, tabObj = null) {
  try {
    const [{ ignoreMutedTabs }, { ignoredTabs }] = await Promise.all([
      getLocalSettings(),
      getSessionData(),
    ]);
    const tab = tabObj || (await chrome.tabs.get(tabId));
    const flags = {
      type: "MEDIA_DNA_FLAGS_UPDATED",
      ignored: ignoredTabs.includes(tabId),
      tabMuted: Boolean(tab?.mutedInfo?.muted),
      ignoreMutedTabs,
    };
    await chrome.tabs.sendMessage(tabId, flags).catch(() => {});
  } catch {
    // Tab existiert nicht mehr oder hat kein Content-Script
  }
}

async function broadcastMuteSetting() {
  try {
    const tabs = await chrome.tabs.query({
      url: ["https://www.youtube.com/*", "https://www.twitch.tv/*"],
    });
    for (const tab of tabs) {
      if (tab.id != null) await pushFlagsToTab(tab.id, tab);
    }
  } catch {
    // ignore
  }
}

chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === "install") chrome.runtime.openOptionsPage();
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  const { ignoredTabs, tabStates } = await getSessionData();
  const nextIgnored = ignoredTabs.filter((id) => id !== tabId);
  const nextStates = { ...tabStates };
  delete nextStates[String(tabId)];
  await setSessionData({ ignoredTabs: nextIgnored, tabStates: nextStates });
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if ("mutedInfo" in changeInfo) {
    pushFlagsToTab(tabId, tab);
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg?.type) return;

  if (msg.type === "MEDIA_DNA_GET_TAB_FLAGS") {
    (async () => {
      const [{ ignoreMutedTabs }, { ignoredTabs }] = await Promise.all([
        getLocalSettings(),
        getSessionData(),
      ]);
      const tabId = sender.tab?.id;
      sendResponse({
        ignored: tabId != null ? ignoredTabs.includes(tabId) : false,
        tabMuted: Boolean(sender.tab?.mutedInfo?.muted),
        ignoreMutedTabs,
      });
    })().catch(() => sendResponse({ ignored: false, tabMuted: false, ignoreMutedTabs: false }));
    return true;
  }

  if (msg.type === "MEDIA_DNA_TAB_STATUS") {
    const tabId = sender.tab?.id;
    if (tabId == null) return;
    (async () => {
      const { tabStates } = await getSessionData();
      const prev = tabStates[String(tabId)] || {};
      tabStates[String(tabId)] = {
        ...prev,
        ...msg.status,
        updatedAt: Date.now(),
      };
      await setSessionData({ tabStates });
    })().catch(() => {});
    return;
  }

  if (msg.type === "MEDIA_DNA_POPUP_GET_STATE") {
    (async () => {
      const [settings, session, tabs] = await Promise.all([
        getLocalSettings(),
        getSessionData(),
        chrome.tabs.query({ active: true, currentWindow: true }),
      ]);
      const activeTab = tabs[0] || null;
      const tabId = activeTab?.id ?? null;
      const url = activeTab?.url || "";
      const isSupported =
        url.startsWith("https://www.youtube.com/") || url.startsWith("https://www.twitch.tv/");
      sendResponse({
        tabId,
        url,
        isSupported,
        tabMuted: Boolean(activeTab?.mutedInfo?.muted),
        ignored: tabId != null ? session.ignoredTabs.includes(tabId) : false,
        tabState: tabId != null ? session.tabStates[String(tabId)] || null : null,
        lastGlobalSync: session.lastGlobalSync,
        ignoreMutedTabs: settings.ignoreMutedTabs,
        hasToken: Boolean(settings.ingestToken),
        uiLang: settings.uiLang,
      });
    })().catch(() => sendResponse({ error: true }));
    return true;
  }

  if (msg.type === "MEDIA_DNA_POPUP_TOGGLE_IGNORE") {
    (async () => {
      const tabId = msg.tabId;
      if (tabId == null) return sendResponse({ ignored: false });
      const { ignoredTabs } = await getSessionData();
      const exists = ignoredTabs.includes(tabId);
      const nextIgnored = exists
        ? ignoredTabs.filter((id) => id !== tabId)
        : [...ignoredTabs, tabId];
      await setSessionData({ ignoredTabs: nextIgnored });
      await pushFlagsToTab(tabId);
      sendResponse({ ignored: !exists });
    })().catch(() => sendResponse({ ignored: false }));
    return true;
  }

  if (msg.type === "MEDIA_DNA_POPUP_SET_IGNORE_MUTED") {
    (async () => {
      const val = Boolean(msg.value);
      await chrome.storage.local.set({ ignoreMutedTabs: val });
      await broadcastMuteSetting();
      sendResponse({ ignoreMutedTabs: val });
    })().catch(() => sendResponse({ ignoreMutedTabs: false }));
    return true;
  }

  if (msg.type === "MEDIA_DNA_POPUP_SET_LANG") {
    (async () => {
      const lang = msg.value === "en" ? "en" : "de";
      await chrome.storage.local.set({ uiLang: lang });
      sendResponse({ uiLang: lang });
    })().catch(() => sendResponse({ uiLang: "de" }));
    return true;
  }

  const url = ENDPOINTS[msg.type];
  if (!url || !msg.payload) return;

  const tabId = sender.tab?.id ?? null;
  (async () => {
    const [{ ingestToken }, session] = await Promise.all([getLocalSettings(), getSessionData()]);
    if (tabId != null && session.ignoredTabs.includes(tabId) && msg.payload.state !== "paused") {
      return;
    }

    let status = 0;
    let errorMsg = "";
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Local-Token": ingestToken,
        },
        body: JSON.stringify(msg.payload),
      });
      status = res.status;
      if (res.status === 401 || res.status === 403) {
        chrome.action?.setBadgeText({ text: "!" });
        chrome.action?.setBadgeBackgroundColor({ color: "#EF4444" });
        errorMsg = "Token abgelehnt";
        console.warn("[Media DNA] Token abgelehnt – bitte in den Optionen der Erweiterung prüfen.");
      } else if (res.ok) {
        chrome.action?.setBadgeText({ text: "" });
      } else {
        chrome.action?.setBadgeText({ text: "!" });
        chrome.action?.setBadgeBackgroundColor({ color: "#F59E0B" });
        errorMsg = `HTTP ${res.status}`;
      }
    } catch (err) {
      status = 0;
      errorMsg = "Backend offline";
      console.error("[Media DNA] Verbindungsfehler:", err);
    }

    const platform =
      msg.type === "MEDIA_DNA_TWITCH_EVENT"
        ? "twitch"
        : msg.payload.is_short
          ? "youtube_short"
          : "youtube";
    const label = msg.payload.title || msg.payload.channel || platform;
    const now = Date.now();

    const syncInfo = {
      platform,
      title: msg.payload.title || "",
      channel: msg.payload.channel || "",
      category: msg.payload.category || "",
      status,
      error: errorMsg,
      at: now,
    };

    const freshSession = await getSessionData();
    const tabStates = { ...freshSession.tabStates };
    if (tabId != null) {
      tabStates[String(tabId)] = {
        ...(tabStates[String(tabId)] || {}),
        platform,
        title: msg.payload.title || tabStates[String(tabId)]?.title || "",
        channel: msg.payload.channel || tabStates[String(tabId)]?.channel || "",
        category: msg.payload.category || tabStates[String(tabId)]?.category || "",
        lastHttpStatus: status,
        lastError: errorMsg,
        lastSyncAt: now,
        updatedAt: now,
      };
    }
    await setSessionData({ tabStates, lastGlobalSync: syncInfo });

    const tag =
      platform === "twitch" ? "[TWITCH]" : platform === "youtube_short" ? "[SHORT]" : "[VIDEO]";
    console.log("[Media DNA] Backend:", status || "OFFLINE", tag, label);
  })();
});