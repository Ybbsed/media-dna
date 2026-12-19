(() => {
  console.log("[Media DNA] Twitch Tracker v2.1 geladen:", location.href);

  const NON_CHANNEL_PATHS = new Set([
    "", "directory", "downloads", "jobs", "p", "settings", "subscriptions",
    "inventory", "drops", "wallet", "turbo", "search", "moderator", "u",
    "following", "browse", "embed", "login", "signup", "friends",
  ]);

  let flags = { ignored: false, tabMuted: false, ignoreMutedTabs: false };
  let lastTickMs = 0;
  let accumulatedSec = 0;
  let sessionWatchedSec = 0;
  let activeRouteKey = "";
  let activeCategorySlug = "";
  let activeSnapshot = null;
  let sentInitial = false;
  let wasPlaying = false;
  let tickCount = 0;
  let loggedFirstState = false;

  function refreshFlags() {
    try {
      chrome.runtime.sendMessage({ type: "MEDIA_DNA_GET_TAB_FLAGS" }, (res) => {
        if (chrome.runtime.lastError || !res) return;
        flags = {
          ignored: Boolean(res.ignored),
          tabMuted: Boolean(res.tabMuted),
          ignoreMutedTabs: Boolean(res.ignoreMutedTabs),
        };
      });
    } catch {
      // Extension wurde neu geladen
    }
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === "MEDIA_DNA_FLAGS_UPDATED") {
      flags = {
        ignored: Boolean(msg.ignored),
        tabMuted: Boolean(msg.tabMuted),
        ignoreMutedTabs: Boolean(msg.ignoreMutedTabs),
      };
      if ((flags.ignored || (flags.ignoreMutedTabs && flags.tabMuted)) && wasPlaying && activeSnapshot) {
        sendPayload(activeSnapshot, accumulatedSec, sessionWatchedSec, "paused");
        accumulatedSec = 0;
        wasPlaying = false;
      }
    }
  });

  refreshFlags();

  function slugify(str) {
    return (str || "")
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60);
  }

  function parseRoute() {
    const parts = location.pathname.split("/").filter(Boolean);
    if (parts.length === 0) return null;
    if (parts[0] === "videos" && parts[1] && /^\d+$/.test(parts[1])) {
      return { isVod: true, vodId: parts[1], channelFromUrl: "" };
    }
    if (parts[0].toLowerCase() === "popout" && parts[1]) {
      return { isVod: false, vodId: "", channelFromUrl: parts[1] };
    }
    if (NON_CHANNEL_PATHS.has(parts[0].toLowerCase())) return null;
    return { isVod: false, vodId: "", channelFromUrl: parts[0] };
  }

  function findActiveVideo() {
    const videos = Array.from(document.querySelectorAll("video"));
    const playing = videos.find((v) => !v.paused && !v.ended && v.readyState >= 2);
    return playing || videos.find((v) => v.readyState >= 1) || videos[0] || null;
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

    return "";
  }

  function buildSnapshot(route) {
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

    const cleanChannel = channel || "Twitch";
    const catSlug = slugify(category);
    const streamKey = route.isVod
      ? `vod:${route.vodId}`
      : catSlug
        ? `live:${cleanChannel.toLowerCase()}::${catSlug}`
        : `live:${cleanChannel.toLowerCase()}`;

    return {
      streamKey,
      catSlug,
      channel: cleanChannel,
      title,
      category,
      cover_url: findChannelAvatar(cleanChannel, route),
      url: location.href,
      is_vod: route.isVod,
    };
  }

  function pushStatus(statusObj) {
    try {
      chrome.runtime.sendMessage({ type: "MEDIA_DNA_TAB_STATUS", status: statusObj });
    } catch {
      // ignore
    }
  }

  function sendPayload(snap, watchedSec, sessionSec, state) {
    if (!snap) return;
    try {
      chrome.runtime.sendMessage({
        type: "MEDIA_DNA_TWITCH_EVENT",
        payload: {
          stream_key: snap.streamKey,
          channel: snap.channel,
          title: snap.title,
          category: snap.category,
          cover_url: snap.cover_url,
          url: snap.url,
          is_vod: snap.is_vod,
          state,
          watched_seconds: Math.max(0, Math.round(watchedSec)),
          position_seconds: Math.round(sessionSec),
          duration_seconds: 0,
        },
      });
    } catch (err) {
      console.warn("[Media DNA] Konnte Twitch-Event nicht senden:", err);
    }
  }

  function tick() {
    try {
      tickCount += 1;
      if (tickCount % 4 === 0) refreshFlags();

      const route = parseRoute();
      const video = findActiveVideo();
      const now = Date.now();

      if (!loggedFirstState) {
        loggedFirstState = true;
        console.log("[Media DNA] Twitch Check:", {
          path: location.pathname,
          route,
          hasVideo: Boolean(video),
          paused: video?.paused,
          readyState: video?.readyState,
        });
      }

      if (!route || !video) {
        if (wasPlaying && activeSnapshot) {
          sendPayload(activeSnapshot, accumulatedSec, sessionWatchedSec, "paused");
        }
        lastTickMs = 0;
        accumulatedSec = 0;
        sessionWatchedSec = 0;
        wasPlaying = false;
        activeRouteKey = "";
        activeCategorySlug = "";
        activeSnapshot = null;
        sentInitial = false;
        pushStatus({ platform: "twitch", active: false, state: "idle", pauseReason: "" });
        return;
      }

      const routeKey = route.isVod ? `vod:${route.vodId}` : `live:${route.channelFromUrl.toLowerCase()}`;
      const snap = buildSnapshot(route);

      if (routeKey !== activeRouteKey) {
        if (wasPlaying && activeSnapshot) {
          sendPayload(activeSnapshot, accumulatedSec, sessionWatchedSec, "paused");
        }
        activeRouteKey = routeKey;
        activeCategorySlug = snap.catSlug;
        activeSnapshot = snap;
        accumulatedSec = 0;
        sessionWatchedSec = 0;
        sentInitial = false;
        wasPlaying = false;
        lastTickMs = now;
      } else if (!route.isVod && snap.catSlug && snap.catSlug !== activeCategorySlug) {
        if (!sentInitial && !activeCategorySlug) {
          activeCategorySlug = snap.catSlug;
          activeSnapshot = snap;
        } else {
          if (accumulatedSec >= 5 || wasPlaying) {
            sendPayload(activeSnapshot, accumulatedSec, sessionWatchedSec, "paused");
          }
          activeCategorySlug = snap.catSlug;
          activeSnapshot = snap;
          accumulatedSec = 0;
          sessionWatchedSec = 0;
          sentInitial = false;
          wasPlaying = false;
          lastTickMs = now;
        }
      } else {
        activeSnapshot = {
          ...snap,
          streamKey: activeSnapshot?.streamKey || snap.streamKey,
        };
      }

      const isMutedBlocked = flags.ignoreMutedTabs && (flags.tabMuted || video.muted || video.volume === 0);
      const isPlaying = !video.paused && !video.ended && video.readyState >= 2;

      if (flags.ignored || isMutedBlocked || !isPlaying) {
        const pauseReason = flags.ignored ? "ignored" : isMutedBlocked ? "muted" : "";
        if (wasPlaying || accumulatedSec >= 10) {
          sendPayload(activeSnapshot, accumulatedSec, sessionWatchedSec, "paused");
        }
        accumulatedSec = 0;
        wasPlaying = false;
        lastTickMs = now;
        pushStatus({
          platform: "twitch",
          active: false,
          state: "paused",
          pauseReason,
          title: activeSnapshot.title,
          channel: activeSnapshot.channel,
          category: activeSnapshot.category,
          watchedSeconds: Math.round(sessionWatchedSec),
        });
        return;
      }

      if (lastTickMs > 0) {
        const delta = Math.min(10, (now - lastTickMs) / 1000);
        accumulatedSec += delta;
        sessionWatchedSec += delta;
      }
      lastTickMs = now;
      wasPlaying = true;

      const threshold = sentInitial ? 30 : 10;
      if (accumulatedSec >= threshold) {
        sendPayload(activeSnapshot, accumulatedSec, sessionWatchedSec, "playing");
        accumulatedSec = 0;
        sentInitial = true;
      }

      pushStatus({
        platform: "twitch",
        active: true,
        state: "playing",
        pauseReason: "",
        title: activeSnapshot.title,
        channel: activeSnapshot.channel,
        category: activeSnapshot.category,
        watchedSeconds: Math.round(sessionWatchedSec),
      });
    } catch (err) {
      console.error("[Media DNA] Twitch-Fehler:", err);
    }
  }

  setTimeout(tick, 1500);
  setInterval(tick, 5000);

  window.addEventListener("pagehide", () => {
    if (wasPlaying && activeSnapshot && accumulatedSec >= 5) {
      sendPayload(activeSnapshot, accumulatedSec, sessionWatchedSec, "paused");
    }
  });
})();