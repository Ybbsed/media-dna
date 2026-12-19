(() => {
  console.log("[Media DNA] YouTube + Shorts Tracker aktiv.");
  let state = null;

  function getCurrentTarget() {
    const params = new URLSearchParams(window.location.search);
    const v = params.get("v");
    if (v) return { videoId: v, isShort: false };
    const shortsMatch = window.location.pathname.match(/^\/shorts\/([A-Za-z0-9_-]{11})/);
    if (shortsMatch) return { videoId: shortsMatch[1], isShort: true };
    return null;
  }

  function getActiveVideo(isShort) {
    if (isShort) {
      const activeReelVideo = document.querySelector("ytd-reel-video-renderer[is-active] video");
      if (activeReelVideo) return activeReelVideo;
    }
    const videos = Array.from(document.querySelectorAll("video"));
    return videos.find((v) => !v.paused && v.readyState >= 2) || videos[0] || null;
  }

  function getMeta(isShort, video) {
    let title = "";
    let channel = "";

    if (isShort) {
      const reel = document.querySelector("ytd-reel-video-renderer[is-active]") || document;
      title =
        reel.querySelector("yt-shorts-video-title-view-model h2")?.textContent?.trim() ||
        reel.querySelector("h2.title")?.textContent?.trim() ||
        document.title.replace(/^\(\d+\)\s*/, "").replace(/ - YouTube$/, "").trim();
      channel =
        reel.querySelector("ytd-channel-name a")?.textContent?.trim() ||
        reel.querySelector("#channel-name a")?.textContent?.trim() ||
        "";
    } else {
      title =
        document.querySelector("h1.ytd-watch-metadata yt-formatted-string")?.textContent?.trim() ||
        document.title.replace(/^\(\d+\)\s*/, "").replace(/ - YouTube$/, "").trim();
      channel =
        document.querySelector("#owner #channel-name a")?.textContent?.trim() ||
        "";
    }

    const rawDuration = video && Number.isFinite(video.duration) ? Math.round(video.duration) : 0;
    const duration = Math.min(86400, Math.max(0, rawDuration));

    return {
      title: title || (isShort ? "YouTube Short" : "YouTube Video"),
      channel: channel || "Unknown Channel",
      duration
    };
  }

  function flush(keepSession = false) {
    if (!state) return;
    const minSeconds = state.isShort ? 3 : 10;
    if (state.watchedSeconds < minSeconds) {
      if (!keepSession) state = null;
      return;
    }

    const payload = {
      video_id: state.videoId,
      title: state.title,
      channel: state.channel,
      watched_seconds: state.watchedSeconds,
      duration_seconds: state.durationSeconds,
      is_short: state.isShort,
      started_at: state.startedAt,
      ended_at: new Date().toISOString()
    };

    try {
      chrome.runtime.sendMessage({ type: "MEDIA_DNA_YT_EVENT", payload });
      console.log("[Media DNA] Gesendet:", payload.is_short ? "[SHORT]" : "[VIDEO]", payload.title, payload.watched_seconds + "s");
    } catch {
      console.warn("[Media DNA] Extension neu geladen - YouTube-Tab mit F5 aktualisieren.");
    }

    if (keepSession) {
      state.startedAt = new Date().toISOString();
      state.watchedSeconds = 0;
    } else {
      state = null;
    }
  }

  setInterval(() => {
    const target = getCurrentTarget();
    if (!target) {
      if (state) flush(false);
      return;
    }

    const video = getActiveVideo(target.isShort);
    if (!video) return;

    if (!state || state.videoId !== target.videoId) {
      if (state) flush(false);
      const meta = getMeta(target.isShort, video);
      state = {
        videoId: target.videoId,
        isShort: target.isShort,
        title: meta.title,
        channel: meta.channel,
        durationSeconds: meta.duration,
        startedAt: new Date().toISOString(),
        watchedSeconds: 0,
        wasPlaying: false
      };
    }

    const isPlaying = !video.paused && !video.ended && video.readyState >= 2;
    if (isPlaying) {
      state.watchedSeconds += 1;
      state.wasPlaying = true;
      const meta = getMeta(state.isShort, video);
      if (state.title.startsWith("YouTube ") && !meta.title.startsWith("YouTube ")) {
        state.title = meta.title;
      }
      if (state.channel === "Unknown Channel" && meta.channel !== "Unknown Channel") {
        state.channel = meta.channel;
      }
      if (meta.duration > state.durationSeconds) {
        state.durationSeconds = meta.duration;
      }
      if (state.watchedSeconds >= 60) {
        flush(true);
      }
    } else if (state.wasPlaying) {
      state.wasPlaying = false;
      flush(true);
    }
  }, 1000);

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) flush(true);
  });
  window.addEventListener("yt-navigate-start", () => flush(false));
  window.addEventListener("pagehide", () => flush(false));
})();