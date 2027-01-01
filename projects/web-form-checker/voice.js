// Counts, form cues and workout transitions share one local recording.
window.FormwiseVoice = (function () {
  "use strict";

  const VERSION = "4"; // Change this whenever tools/make_voice.py is run again.
  const REPEAT_AFTER = 8000;
  const STORAGE_KEY = "formwiseVoice";

  const button = document.getElementById("voice-toggle");
  const lastSaid = {};
  const status = document.getElementById("voice-status");
  let enabled = true;
  try {
    enabled = localStorage.getItem(STORAGE_KEY) !== "off";
  } catch (error) {
    console.warn("Voice preference unavailable", error);
  }
  let context = null;
  let loading = null;
  let cues = null;
  let audio = null;
  let playing = null;
  let pending = null;

  function showState() {
    button.textContent = enabled ? "Voice on" : "Voice off";
    button.classList.toggle("is-on", enabled);
    button.setAttribute("aria-pressed", String(enabled));
  }

  async function load() {
    const [map, sound] = await Promise.all(["json", "mp3"].map(async (type) => {
      const response = await fetch("assets/voice." + type + "?v=" + VERSION);
      if (!response.ok) throw new Error("Voice file failed to load: " + response.status);
      return type === "json" ? response.json() : response.arrayBuffer();
    }));
    audio = await context.decodeAudioData(sound);
    cues = map;
    status.textContent = "";
    showState();
    if (pending) play(pending.keys, pending.kind);
  }

  // Must be called from a tap or click, or browsers keep the audio blocked.
  function prepare() {
    if (!enabled) return Promise.resolve();
    if (!context) {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) {
        status.textContent = "Audio unavailable. Follow the on-screen cues.";
        return Promise.resolve();
      }
      context = new Audio();
    }
    context.resume().catch((error) => {
      console.warn("Audio blocked", error);
      status.textContent = "Audio blocked. Tap Voice off, then Voice on to retry.";
    });
    if (!loading) {
      loading = load().catch((error) => {
        console.warn(error);
        loading = null;
        pending = null;
        status.textContent = "Voice unavailable. Follow the on-screen cues.";
      });
    }
    return loading;
  }

  function stop() {
    pending = null;
    if (playing) playing.sources.forEach((source) => source.stop());
    playing = null;
  }

  function announce(...keys) {
    if (!enabled) return;
    if (playing?.kind === "count") playing.after = keys;
    else play(keys, "announcement");
  }

  function durationKeys(seconds) {
    const keys = [];
    const minutes = Math.floor(seconds / 60);
    if (!seconds) return ["open-hold"];
    if (seconds <= 60) keys.push(`seconds-${seconds}`);
    else if (minutes <= 10) {
      keys.push(`minutes-${minutes}`);
      if (seconds % 60) keys.push(`seconds-${seconds % 60}`);
    }
    return keys;
  }

  function rest(seconds, exercise, position) {
    const keys = ["rest", ...durationKeys(seconds), `next-${exercise}`];
    if (position) keys.push(`position-${position}`);
    announce(...keys);
  }

  function play(keys, kind) {
    if (!enabled) return false;
    if (!cues) {
      if (loading) pending = { keys, kind };
      return false;
    }
    const missing = keys.find((key) => !cues[key]);
    if (missing) {
      console.warn("Missing voice cue:", missing);
      status.textContent = "Voice cue unavailable. Follow the on-screen instructions.";
      return false;
    }
    stop();
    let when = context.currentTime;
    const sources = keys.map((key) => {
      const [offset, duration] = cues[key];
      const source = context.createBufferSource();
      source.buffer = audio;
      source.connect(context.destination);
      source.start(when, offset, duration);
      when += duration + 0.12;
      return source;
    });
    const current = { sources, kind };
    sources[sources.length - 1].onended = () => {
      if (playing !== current) return;
      playing = null;
      if (current.after) announce(...current.after);
    };
    playing = current;
    return true;
  }

  function sayCount(count) {
    if (count <= 100) play([String(count)], "count");
  }

  // Coaching never talks over a rep count, and the same cue waits before repeating.
  function sayCue(cue) {
    const now = performance.now();
    if (pending || playing) return;
    if (lastSaid[cue] != null && now - lastSaid[cue] < REPEAT_AFTER) return;
    if (play([cue], "cue")) lastSaid[cue] = now;
  }

  button.addEventListener("click", async () => {
    enabled = !enabled;
    status.textContent = "";
    try {
      localStorage.setItem(STORAGE_KEY, enabled ? "on" : "off");
    } catch (error) {
      console.warn("Voice preference not saved", error);
      status.textContent = "Voice preference could not be saved on this device.";
    }
    showState();
    if (!enabled) return stop();
    await prepare();
    if (!playing) play(["ready"], "cue");
  });

  showState();
  return { prepare, sayCount, sayCue, announce, durationKeys, rest, stop };
})();
