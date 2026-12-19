(() => {
console.log("[Media DNA] YouTube + Shorts Tracker v2 aktiv.");
let state = null;

const PLACEHOLDER_TITLES = new Set(["", "youtube", "youtube video", "youtube short"]);
const PLACEHOLDER_CHANNELS = new Set(["", "unknown channel", "unknown"]);

function isPlaceholderTitle(t) {
return PLACEHOLDER_TITLES.has((t || "").trim().toLowerCase());
}

function isPlaceholderChannel(c) {
return PLACEHOLDER_CHANNELS.has((c || "").trim().toLowerCase());
}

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
  // Nur auslesen, wenn das DOM wirklich schon auf die neue video-id umgeschaltet hat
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
  duration
};
}

function flush(keepSession = false) {
if (!state) return;
const minSeconds = state.isShort ? 3 : 10;
if (state.watchedSeconds < minSeconds || state.watchedSeconds <= state.lastFlushedSeconds) {
  if (!keepSession) state = null;
  return;
}

// Effektive Session-Dauer: mindestens die gesehene Zeit, gedeckelt auf Videolaenge
const payload = {
  video_id: state.videoId,
  title: state.title || (state.isShort ? "YouTube Short" : "YouTube Video"),
  channel: state.channel || "Unknown Channel",
  watched_seconds: state.watchedSeconds,
  duration_seconds: state.durationSeconds,
  is_short: state.isShort,
  started_at: state.startedAt,
  ended_at: new Date().toISOString()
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
const target = getCurrentTarget();
if (!target) {
  if (state) flush(false);
  return;
}

if (isAdPlaying()) return;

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
    wasPlaying: false
  };
}

const meta = readVerifiedMeta(state.videoId, state.isShort, video);
if (meta.domMatched) {
  if (meta.title) state.title = meta.title;
  if (meta.channel) state.channel = meta.channel;
  if (meta.duration > 0) state.durationSeconds = meta.duration;
}

const isPlaying = !video.paused && !video.ended && video.readyState >= 2;
if (isPlaying) {
  state.watchedSeconds += 1;
  state.wasPlaying = true;
  if (state.watchedSeconds - state.lastFlushedSeconds >= 30) {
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