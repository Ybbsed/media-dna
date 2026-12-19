(() => {
  const NON_CHANNEL_PATHS = new Set([
    "", "directory", "downloads", "jobs", "p", "settings", "subscriptions",
    "inventory", "drops", "wallet", "turbo", "search", "moderator", "u",
    "following", "browse", "popout", "embed", "login", "signup", "friends",
  ]);

  let lastTickMs = 0;
  let accumulatedSec = 0;
  let lastKey = "";
  let sentInitial = false;

  function parseRoute() {
    const parts = location.pathname.split("/").filter(Boolean);
    if (parts.length === 0) return null;
    if (parts[0] === "videos" && parts[1] && /^\d+$/.test(parts[1])) {
      return { isVod: true, vodId: parts[1], channelFromUrl: "" };
    }
    if (NON_CHANNEL_PATHS.has(parts[0].toLowerCase())) return null;
    return { isVod: false, vodId: "", channelFromUrl: parts[0] };
  }

  function pickText(selectors) {
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      const txt = el?.textContent?.trim();
      if (txt) return txt;
    }
    return "";
  }

  function getMetadata(route) {
    const channel =
      pickText([
        'h1.tw-title',
        'a[data-a-target="user-channel-header-item"]',
        '[data-a-target="stream-channel-link"]',
      ]) || route.channelFromUrl;

    const title =
      pickText([
        '[data-a-target="stream-title"]',
        'h2[data-a-target="stream-title"]',
        'p[data-a-target="stream-title"]',
      ]) || document.title.replace(/\s*-\s*Twitch$/i, "").trim() || channel;

    const category = pickText([
      'a[data-a-target="stream-game-link"]',
      '[data-a-target="stream-game-link"]',
    ]);

    const avatarImg =
      document.querySelector('img.tw-image-avatar[src]') ||
      document.querySelector('.channel-info-content img[src*="jtvnw.net"]');

    return {
      channel: channel || "Twitch",
      title,
      category,
      cover_url: avatarImg?.src || "",
    };
  }

  function sendPayload(video, route, watchedSec, state) {
    const meta = getMetadata(route);
    const key = route.isVod ? `vod:${route.vodId}` : `live:${meta.channel.toLowerCase()}`;
    const duration = route.isVod && Number.isFinite(video.duration) ? Math.floor(video.duration) : 0;
    const position = Number.isFinite(video.currentTime) ? Math.floor(video.currentTime) : 0;

    chrome.runtime.sendMessage({
      type: "MEDIA_DNA_TWITCH_EVENT",
      payload: {
        stream_key: key,
        channel: meta.channel,
        title: meta.title,
        category: meta.category,
        cover_url: meta.cover_url,
        url: location.href,
        is_vod: route.isVod,
        state,
        watched_seconds: Math.max(0, Math.round(watchedSec)),
        position_seconds: position,
        duration_seconds: duration,
      },
    });
  }

  setInterval(() => {
    const route = parseRoute();
    const video = document.querySelector("video");
    const now = Date.now();

    if (!route || !video) {
      lastTickMs = 0;
      accumulatedSec = 0;
      return;
    }

    const routeKey = route.isVod ? `vod:${route.vodId}` : `live:${route.channelFromUrl.toLowerCase()}`;
    if (routeKey !== lastKey) {
      lastKey = routeKey;
      accumulatedSec = 0;
      sentInitial = false;
      lastTickMs = now;
    }

    const isPlaying = !video.paused && !video.ended && video.readyState >= 2;
    if (!isPlaying) {
      if (accumulatedSec >= 10) {
        sendPayload(video, route, accumulatedSec, "paused");
      }
      accumulatedSec = 0;
      lastTickMs = now;
      return;
    }

    if (lastTickMs > 0) {
      const delta = Math.min(10, (now - lastTickMs) / 1000);
      accumulatedSec += delta;
    }
    lastTickMs = now;

    // Erster Ping nach 10s (fuer schnelles Live-Now), danach alle 30s
    const threshold = sentInitial ? 30 : 10;
    if (accumulatedSec >= threshold) {
      sendPayload(video, route, accumulatedSec, "playing");
      accumulatedSec = 0;
      sentInitial = true;
    }
  }, 5000);
})();