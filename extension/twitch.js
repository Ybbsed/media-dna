(() => {
  console.log("[Media DNA] Twitch Tracker geladen.");

  const NON_CHANNEL_PATHS = new Set([
    "", "directory", "downloads", "jobs", "p", "settings", "subscriptions",
    "inventory", "drops", "wallet", "turbo", "search", "moderator", "u",
    "following", "browse", "popout", "embed", "login", "signup", "friends",
  ]);

  let lastTickMs = 0;
  let accumulatedSec = 0;
  let sessionWatchedSec = 0;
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

  function findActiveVideo() {
    const videos = Array.from(document.querySelectorAll("video"));
    const playing = videos.find((v) => !v.paused && !v.ended && v.readyState >= 2);
    return playing || videos[0] || null;
  }

  function pickText(selectors) {
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      const txt = el?.textContent?.trim();
      if (txt) return txt;
    }
    return "";
  }

  function findChannelAvatar(channel, route) {
    const targetName = (channel || route.channelFromUrl || "").trim().toLowerCase();
    const isExcluded = (img) =>
      Boolean(
        img.closest(
          'nav, .side-nav, [data-a-target="top-nav-container"], [data-a-target="side-nav-bar"], [data-a-target="user-menu-toggle"], .chat-room'
        )
      );

    const headerSelectors = [
      '#live-channel-stream-information img.tw-image-avatar[src]',
      '.channel-info-content img.tw-image-avatar[src]',
      '.channel-root__info img.tw-image-avatar[src]',
      '#live-channel-stream-information img[src*="jtv_user_pictures"]',
      '.channel-info-content img[src*="jtv_user_pictures"]',
    ];

    for (const sel of headerSelectors) {
      const imgs = Array.from(document.querySelectorAll(sel)).filter((img) => !isExcluded(img));
      if (imgs.length === 0) continue;
      const exact = imgs.find((img) => {
        const alt = (img.getAttribute("alt") || "").trim().toLowerCase();
        const href = (img.closest("a")?.getAttribute("href") || "").toLowerCase();
        return targetName && (alt === targetName || href === `/${targetName}`);
      });
      return (exact || imgs[0]).src;
    }

    if (targetName) {
      const mainImgs = Array.from(document.querySelectorAll('main img.tw-image-avatar[src]')).filter(
        (img) => !isExcluded(img)
      );
      const exact = mainImgs.find((img) => {
        const alt = (img.getAttribute("alt") || "").trim().toLowerCase();
        const href = (img.closest("a")?.getAttribute("href") || "").toLowerCase();
        return alt === targetName || href === `/${targetName}`;
      });
      if (exact) return exact.src;
    }

    return "";
  }

  function getMetadata(route) {
    const channel =
      pickText([
        '#live-channel-stream-information h1.tw-title',
        '.channel-info-content h1.tw-title',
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

    return {
      channel: channel || "Twitch",
      title,
      category,
      cover_url: findChannelAvatar(channel, route),
    };
  }

  function sendPayload(route, watchedSec, state) {
    const meta = getMetadata(route);
    const key = route.isVod ? `vod:${route.vodId}` : `live:${meta.channel.toLowerCase()}`;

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
        position_seconds: Math.round(sessionWatchedSec),
        duration_seconds: 0,
      },
    });
  }

  setInterval(() => {
    const route = parseRoute();
    const video = findActiveVideo();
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
      sessionWatchedSec = 0;
      sentInitial = false;
      lastTickMs = now;
    }

    const isPlaying = !video.paused && !video.ended && video.readyState >= 2;
    if (!isPlaying) {
      if (accumulatedSec >= 10) {
        sendPayload(route, accumulatedSec, "paused");
      }
      accumulatedSec = 0;
      lastTickMs = now;
      return;
    }

    if (lastTickMs > 0) {
      const delta = Math.min(10, (now - lastTickMs) / 1000);
      accumulatedSec += delta;
      sessionWatchedSec += delta;
    }
    lastTickMs = now;

    const threshold = sentInitial ? 30 : 10;
    if (accumulatedSec >= threshold) {
      sendPayload(route, accumulatedSec, "playing");
      accumulatedSec = 0;
      sentInitial = true;
    }
  }, 5000);
})();