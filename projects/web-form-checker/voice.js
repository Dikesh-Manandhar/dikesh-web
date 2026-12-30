// Plays pre-recorded cues from one audio file, so there is no delay and nothing is sent anywhere.
window.FormwiseVoice = (function () {
  "use strict";

  const VERSION = "2"; // Change this whenever tools/make_voice.py is run again.
  const REPEAT_AFTER = 8000;
  const STORAGE_KEY = "formwiseVoice";

  const button = document.getElementById("voice-toggle");
  const lastSaid = {};
  let enabled = localStorage.getItem(STORAGE_KEY) !== "off";
  let context = null;
  let loading = null;
  let cues = null;
  let audio = null;
  let playing = null;

  function showState() {
    button.textContent = enabled ? "Voice on" : "Voice off";
    button.classList.toggle("is-on", enabled);
  }

  async function load() {
    const [map, sound] = await Promise.all(["json", "mp3"].map(async (type) => {
      const response = await fetch("assets/voice." + type + "?v=" + VERSION);
      if (!response.ok) throw new Error("Voice file failed to load: " + response.status);
      return type === "json" ? response.json() : response.arrayBuffer();
    }));
    audio = await context.decodeAudioData(sound);
    cues = map;
    showState();
  }

  // Must be called from a tap or click, or browsers keep the audio blocked.
  function prepare() {
    if (!enabled) return Promise.resolve();
    if (!context) context = new (window.AudioContext || window.webkitAudioContext)();
    context.resume();
    if (!loading) {
      loading = load().catch((error) => {
        console.warn(error);
        loading = null;
        button.textContent = "Voice unavailable";
      });
    }
    return loading;
  }

  function stop() {
    if (playing) playing.source.stop();
    playing = null;
  }

  function play(cue) {
    if (!enabled || !cues || !cues[cue]) return false;
    stop();
    if (context.state !== "running") context.resume();
    const source = context.createBufferSource();
    source.buffer = audio;
    source.connect(context.destination);
    const current = { source, cue };
    source.onended = () => { if (playing === current) playing = null; };
    source.start(0, cues[cue][0], cues[cue][1]);
    playing = current;
    return true;
  }

  function sayCount(count) {
    play(String(count));
  }

  // Coaching never talks over a rep count, and the same cue waits before repeating.
  function sayCue(cue) {
    const now = performance.now();
    if (playing && /^\d+$/.test(playing.cue)) return;
    if (lastSaid[cue] != null && now - lastSaid[cue] < REPEAT_AFTER) return;
    if (play(cue)) lastSaid[cue] = now;
  }

  button.addEventListener("click", async () => {
    enabled = !enabled;
    localStorage.setItem(STORAGE_KEY, enabled ? "on" : "off");
    showState();
    if (!enabled) return stop();
    await prepare();
    play("ready"); // Lets people check the volume before a set.
  });

  showState();
  return { prepare, sayCount, sayCue, stop };
})();
