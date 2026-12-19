(() => {
  console.log("[Media DNA] YouTube + Shorts Tracker v3 aktiv.");
  let state = null;
  let flags = { ignored: false, tabMuted: false, ignoreMutedTabs: false };
  let tickCount = 0;

  const PLACEHOLDER_TITLES = new Set(["", "youtube", "youtube video", "youtube short"]);
  const PLACEHOLDER_CHANNELS = new Set(["", "unknown channel", "unknown"]);

  function isPlaceholderTitle(t) {
    return PLACEHOLDER_TITLES.has((t || "").trim().toLowerCase());
  }

  function isPlaceholderChannel(c) {
    return PLACEHOLDER_CHANNELS.has((c || "").trim().toLowerCase());
  }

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
      // Extension reloaded
    }
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === "MEDIA_DNA_FLAGS_UPDATED") {
      flags = {
        ignored: Boolean(msg.ignored),
        tabMuted: Boolean(msg.tabMuted),
        ignoreMutedTabs: Boolean(msg.ignoreMutedTabs),
      };
      if (flags.ignored && state?.wasPlaying) {
        state.wasPlaying = false;
        flush(true);
      }
    }
  });

  refreshFlags();

  function getCurrentTarget() {
    const params = new URLSearchParams(window.location.search);
    const v = params.get("v");
    if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return { videoId: v, isShort: false };
    const shortsMatch = window.location.pathname.match(/^\/shorts\/([A-Za-z0-9_-]{11})/);
    if (shortsMatch) return { videoId: shortsMatch[1], isShort: true };
    return null;
  }

  function isAdPlaying() {
    return Boolean(document.querySelector(".html5-video-player.ad-showing"));
  }

  function getActiveVideo(isShort) {
    if (isShort) {
      const activeReelVideo = document.querySelector("ytd-reel-video-renderer[is-active] video");
      if (activeReelVideo) return activeReelVideo;
    }
    const mainVideo = document.querySelector("ytd-watch-flexy video.html5-main-video");
    if (mainVideo) return mainVideo;
    const videos = Array.from(document.querySelectorAll("video"));
    return videos.find((v) => !v.paused && v.readyState >= 2) || videos[0] || null;
  }

  function readVerifiedMeta(videoId, isShort, video) {
    let title = "";
    let channel = "";
    let domMatched = false;

    if (isShort) {
      const reel = document.querySelector("ytd-reel-video-renderer[is-active]");
      if (reel) {
        domMatched = true;
        title =
          reel.querySelector("yt-shorts-video-title-view-model h2")?.textContent?.trim() ||
          reel.querySelector("h2.title")?.textContent?.trim() ||
          "";
        channel =
          reel.querySelector("ytd-channel-name a")?.textContent?.trim() ||
          reel.querySelector("#channel-name a")?.textContent?.trim() ||
          "";
      }
    } else {
      const flexy = document.querySelector("ytd-watch-flexy");
      if (flexy && flexy.getAttribute("video-id") === videoId) {
        domMatched = true;
        title =
          flexy.querySelector("h1.ytd-watch-metadata yt-formatted-string")?.textContent?.trim() ||
          flexy.querySelector("h1.title yt-formatted-string")?.textContent?.trim() ||
          "";
        channel =
          flexy.querySelector("#owner #channel-name a")?.textContent?.trim() ||
          flexy.querySelector("ytd-video-owner-renderer #channel-name a")?.textContent?.trim() ||
          "";

        if (isPlaceholderTitle(title) && document.title.endsWith(" - YouTube")) {
          const docTitle = document.title.replace(/^\(\d+\)\s*/, "").replace(/ - YouTube$/, "").trim();
          if (!isPlaceholderTitle(docTitle)) title = docTitle;
        }
      }
    }

    const rawDuration = video && Number.isFinite(video.duration) && video.duration > 0 ? Math.round(video.duration) : 0;
    const duration = domMatched ? Math.min(86400, Math.max(0, rawDuration)) : 0;

    return {
      domMatched,
      title: isPlaceholderTitle(title) ? "" : title,
      channel: isPlaceholderChannel(channel) ? "" : channel,
      duration,
    };
  }

  function pushStatus(statusObj) {
    try {
      chrome.runtime.sendMessage({ type: "MEDIA_DNA_TAB_STATUS", status: statusObj });
    } catch {
      // ignore
    }
  }

  function flush(keepSession = false) {
    if (!state) return;
    const minSeconds = state.isShort ? 3 : 10;
    if (state.watchedSeconds < minSeconds || state.watchedSeconds <= state.lastFlushedSeconds) {
      if (!keepSession) state = null;
      return;
    }

    const payload = {
      video_id: state.videoId,
      title: state.title || (state.isShort ? "YouTube Short" : "YouTube Video"),
      channel: state.channel || "Unknown Channel",
      watched_seconds: state.watchedSeconds,
      duration_seconds: state.durationSeconds,
      is_short: state.isShort,
      started_at: state.startedAt,
      ended_at: new Date().toISOString(),
    };

    try {
      chrome.runtime.sendMessage({ type: "MEDIA_DNA_YT_EVENT", payload });
      state.lastFlushedSeconds = state.watchedSeconds;
      console.log(
        "[Media DNA] Gesendet:",
        payload.is_short ? "[SHORT]" : "[VIDEO]",
        payload.title,
        `${payload.watched_seconds}s / ${payload.duration_seconds}s`
      );
    } catch {
      console.warn("[Media DNA] Extension neu geladen - YouTube-Tab mit F5 aktualisieren.");
    }

    if (!keepSession) {
      state = null;
    }
  }

  setInterval(() => {
    tickCount += 1;
    if (tickCount % 10 === 0) refreshFlags();

    const target = getCurrentTarget();
    if (!target) {
      if (state) flush(false);
      if (tickCount % 3 === 0) {
        pushStatus({ platform: "youtube", active: false, state: "idle", pauseReason: "" });
      }
      return;
    }

    if (isAdPlaying()) {
      if (tickCount % 3 === 0) {
        pushStatus({
          platform: target.isShort ? "youtube_short" : "youtube",
          active: false,
          state: "paused",
          pauseReason: "ad",
          title: state?.title || "",
          channel: state?.channel || "",
          watchedSeconds: state?.watchedSeconds || 0,
        });
      }
      return;
    }

    const video = getActiveVideo(target.isShort);
    if (!video) return;

    if (!state || state.videoId !== target.videoId) {
      if (state) flush(false);
      state = {
        videoId: target.videoId,
        isShort: target.isShort,
        title: "",
        channel: "",
        durationSeconds: 0,
        startedAt: new Date().toISOString(),
        watchedSeconds: 0,
        lastFlushedSeconds: 0,
        wasPlaying: false,
      };
    }

    const meta = readVerifiedMeta(state.videoId, state.isShort, video);
    if (meta.domMatched) {
      if (meta.title) state.title = meta.title;
      if (meta.channel) state.channel = meta.channel;
      if (meta.duration > 0) state.durationSeconds = meta.duration;
    }

    const isMutedBlocked = flags.ignoreMutedTabs && (flags.tabMuted || video.muted || video.volume === 0);
    const isPlaying = !video.paused && !video.ended && video.readyState >= 2;
    let pauseReason = "";

    if (flags.ignored) {
      pauseReason = "ignored";
      if (state.wasPlaying) {
        state.wasPlaying = false;
        flush(true);
      }
    } else if (isMutedBlocked) {
      pauseReason = "muted";
      if (state.wasPlaying) {
        state.wasPlaying = false;
        flush(true);
      }
    } else if (isPlaying) {
      state.watchedSeconds += 1;
      state.wasPlaying = true;
      if (state.watchedSeconds - state.lastFlushedSeconds >= 30) {
        flush(true);
      }
    } else if (state.wasPlaying) {
      state.wasPlaying = false;
      flush(true);
    }

    if (tickCount % 3 === 0) {
      pushStatus({
        platform: state.isShort ? "youtube_short" : "youtube",
        active: !pauseReason && isPlaying,
        state: !pauseReason && isPlaying ? "playing" : "paused",
        pauseReason,
        title: state.title || (state.isShort ? "YouTube Short" : "YouTube Video"),
        channel: state.channel,
        category: "",
        watchedSeconds: state.watchedSeconds,
      });
    }
  }, 1000);

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) flush(true);
  });
  window.addEventListener("yt-navigate-start", () => flush(false));
  window.addEventListener("pagehide", () => flush(false));
})();