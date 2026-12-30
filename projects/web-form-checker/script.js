// Formwise: browser-local pose tracking and exercise-specific repetition counters.
(function () {
  "use strict";

  const MIN_VISIBILITY = 0.4;
  const LANDMARK = { LEFT_SHOULDER: 11, RIGHT_SHOULDER: 12, LEFT_ELBOW: 13, RIGHT_ELBOW: 14, LEFT_WRIST: 15, RIGHT_WRIST: 16, LEFT_HIP: 23, RIGHT_HIP: 24, LEFT_KNEE: 25, RIGHT_KNEE: 26, LEFT_ANKLE: 27, RIGHT_ANKLE: 28 };

  const $ = (id) => document.getElementById(id);
  const welcome = $("welcome");
  const app = $("app");
  const video = $("webcam");
  const canvas = $("output_canvas");
  const ctx = canvas.getContext("2d");
  const exerciseSelect = $("exercise-select");
  const viewSelect = $("view-select");
  const viewControl = $("view-control");
  const startButton = $("start-button");
  const stopButton = $("stop-button");
  const feedback = $("feedback");
  const countValue = $("count-value");
  const rangeValue = $("range-value");
  const progressBar = $("progress-bar");
  const phaseLabel = $("phase-label");
  const cameraPlaceholder = $("camera-placeholder");
  const cameraStatus = $("camera-status");
  const cameraDot = $("camera-dot");
  const cameraViewLabel = $("camera-view-label");
  const viewPill = $("view-pill");
  const activeTitle = $("active-title");
  const guideArt = $("guide-art");
  const guideTitle = $("guide-title");
  const guideCopy = $("guide-copy");
  const sessionLabel = $("session-label");
  const sessionIndicator = $("session-indicator");
  const voice = window.FormwiseVoice;

  let pose = null;
  let camera = null;
  let currentCounter = null;
  let running = false;
  let processingFrame = false;
  let lastResultsAt = 0;
  let spokenCount = 0;
  let hasBeenReady = false;
  let lostSince = null;
  let lostAnnounced = false;

  const EXERCISES = {
    pushups: {
      title: "Push-up counter",
      guideTitle: "Set up for push-ups",
      guide: "A low side view gives the clearest elbow and body tracking. Front view is supported; keep one complete arm visible.",
      svg: '<svg viewBox="0 0 240 150" role="img"><path class="guide-ground" d="M14 126H226"/><g class="motion-pushup"><circle class="skeleton" cx="31" cy="55" r="10"/><path class="skeleton" d="M43 59L78 68L143 69L198 91M75 68L82 91L80 122M82 91L97 120M198 91L216 98M144 69L174 81"/></g><path class="guide-accent" d="M204 33V58M199 53L204 59L209 53"/></svg>',
      mode: "cycle"
    },
    squats: {
      title: "Squat counter",
      guideTitle: "Set up for squats",
      guide: "Use a side view at about hip height. Keep your hips, knees, and ankles in frame; begin standing tall.",
      svg: '<svg viewBox="0 0 240 150" role="img"><path class="guide-ground" d="M37 137H203"/><g class="motion-squat"><circle class="skeleton" cx="119" cy="22" r="10"/><path class="skeleton" d="M119 33L119 75L119 88M119 46L91 69L81 99M119 46L145 66L154 97M119 88L92 111L87 135M119 88L154 105L171 132M87 135L70 135M171 132L187 132"/></g><path class="guide-accent" d="M211 59V92M206 86L211 93L216 86"/></svg>',
      mode: "cycle"
    },
    pullups: {
      title: "Pull-up counter",
      guideTitle: "Set up for pull-ups",
      guide: "Mount the camera so your bar, arms, shoulders, and torso stay visible. Start from a full hang with hands overhead. The app does not detect the bar itself.",
      svg: '<svg viewBox="0 0 240 150" role="img"><path class="guide-ground" d="M58 19H182"/><g class="motion-pullup"><circle class="skeleton" cx="120" cy="54" r="10"/><path class="skeleton" d="M120 64L120 99L120 107M120 72L91 45L83 25M120 72L149 45L157 25M120 107L101 126L97 143M120 107L139 126L143 143M97 143L88 143M143 143L152 143"/></g><path class="guide-accent" d="M205 95V61M200 67L205 60L210 67"/></svg>',
      mode: "pullup"
    }
  };

  function usable(landmarks, index, minVisibility) {
    const point = landmarks && landmarks[index];
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return false;
    const visibility = Number.isFinite(point.visibility) ? point.visibility : 1;
    return visibility >= (minVisibility == null ? MIN_VISIBILITY : minVisibility);
  }

  function confidence(landmarks, indices) {
    if (!indices.every((index) => usable(landmarks, index))) return 0;
    return indices.reduce((sum, index) => sum + (landmarks[index].visibility == null ? 1 : landmarks[index].visibility), 0) / indices.length;
  }

  function px(landmark, width, height) {
    return { x: landmark.x * width, y: landmark.y * height };
  }

  function angleAt(a, b, c) {
    const ux = a.x - b.x;
    const uy = a.y - b.y;
    const vx = c.x - b.x;
    const vy = c.y - b.y;
    const nu = Math.hypot(ux, uy);
    const nv = Math.hypot(vx, vy);
    if (nu < 1e-5 || nv < 1e-5) return null;
    const dot = ux * vx + uy * vy;
    const cross = ux * vy - uy * vx;
    return Math.atan2(Math.abs(cross), dot) * 180 / Math.PI;
  }

  function distance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  class TimeEMA {
    constructor(tauSeconds) {
      this.tau = tauSeconds || 0.1;
      this.value = null;
      this.lastTime = null;
    }
    update(value, time) {
      if (this.value == null || this.lastTime == null || time <= this.lastTime) {
        this.value = value;
      } else {
        const dt = (time - this.lastTime) / 1000;
        const alpha = 1 - Math.exp(-dt / this.tau);
        this.value += alpha * (value - this.value);
      }
      this.lastTime = time;
      return this.value;
    }
    reset() {
      this.value = null;
      this.lastTime = null;
    }
  }

  class RepCycleCounter {
    constructor(config) {
      this.config = config;
      this.count = 0;
      this.phase = "waiting";
      this.topFrames = 0;
      this.bottomFrames = 0;
      this.maxProgress = 0;
      this.startedAt = 0;
      this.filter = new TimeEMA(0.09);
    }

    setAngleRange(topAngle, bottomAngle) {
      this.config.topAngle = topAngle;
      this.config.bottomAngle = bottomAngle;
      this.lostPose();
    }

    update(angle, time) {
      const filtered = this.filter.update(angle, time);
      const top = this.config.topAngle;
      const bottom = this.config.bottomAngle;
      const progress = clamp(((top - filtered) / (top - bottom)) * 100, 0, 100);
      let completed = false;
      let cue = null;

      if (this.phase === "waiting") {
        this.topFrames = progress <= 20 ? this.topFrames + 1 : 0;
        if (this.topFrames >= 3) {
          this.phase = "ready";
          this.topFrames = 0;
          cue = "ready";
        }
      } else if (this.phase === "ready") {
        if (progress >= 25) {
          this.phase = "descending";
          this.startedAt = time;
          this.maxProgress = progress;
          this.bottomFrames = 0;
        }
      } else if (this.phase === "descending") {
        this.maxProgress = Math.max(this.maxProgress, progress);
        this.bottomFrames = progress >= 55 ? this.bottomFrames + 1 : 0;
        if (this.bottomFrames >= 2) this.phase = "bottom";
        else if (progress <= 10) {
          if (this.maxProgress >= 30) cue = "lower";
          this.resetAttempt();
        }
      } else if (this.phase === "bottom") {
        this.maxProgress = Math.max(this.maxProgress, progress);
        if (progress <= 42) this.phase = "ascending";
      } else if (this.phase === "ascending") {
        this.maxProgress = Math.max(this.maxProgress, progress);
        if (progress >= 60) this.phase = "bottom";
        else if (progress <= 20) {
          if (this.maxProgress >= 55 && time - this.startedAt >= 450) {
            this.count += 1;
            completed = true;
          }
          this.phase = "ready";
          this.maxProgress = 0;
          this.bottomFrames = 0;
        }
      }

      return { count: this.count, progress, phase: this.phase, completed, cue };
    }

    resetAttempt() {
      this.phase = "ready";
      this.maxProgress = 0;
      this.bottomFrames = 0;
      this.startedAt = 0;
    }

    lostPose() {
      this.phase = "waiting";
      this.topFrames = 0;
      this.maxProgress = 0;
      this.bottomFrames = 0;
      this.startedAt = 0;
      this.filter.reset();
    }
  }

  function bestSide(landmarks, sideChains) {
    const candidates = sideChains
      .map((chain) => ({ chain, score: confidence(landmarks, chain) }))
      .filter((candidate) => candidate.score > 0)
      .sort((a, b) => b.score - a.score);
    return candidates[0] || null;
  }

  function chooseArm(landmarks, width, height, preferredShoulder, averageVisibleSides) {
    const left = [LANDMARK.LEFT_SHOULDER, LANDMARK.LEFT_ELBOW, LANDMARK.LEFT_WRIST];
    const right = [LANDMARK.RIGHT_SHOULDER, LANDMARK.RIGHT_ELBOW, LANDMARK.RIGHT_WRIST];
    const candidates = [left, right].map((chain) => {
      const score = confidence(landmarks, chain);
      if (!score) return null;
      const [s, e, w] = chain.map((i) => px(landmarks[i], width, height));
      return { chain, score, angle: angleAt(s, e, w) };
    }).filter((candidate) => candidate && candidate.angle != null).sort((a, b) => b.score - a.score);

    if (!candidates.length) return null;
    if (preferredShoulder != null) {
      return candidates.find((candidate) => candidate.chain[0] === preferredShoulder) || null;
    }
    if (averageVisibleSides !== false && candidates.length > 1 && Math.abs(candidates[0].angle - candidates[1].angle) < 35) {
      const score = candidates[0].score + candidates[1].score;
      return {
        chain: candidates[0].chain,
        score: score / 2,
        angle: (candidates[0].angle * candidates[0].score + candidates[1].angle * candidates[1].score) / score,
        both: true
      };
    }
    return { ...candidates[0], both: false };
  }

  function detectView(landmarks, width, height) {
    const leftS = usable(landmarks, LANDMARK.LEFT_SHOULDER) ? px(landmarks[LANDMARK.LEFT_SHOULDER], width, height) : null;
    const rightS = usable(landmarks, LANDMARK.RIGHT_SHOULDER) ? px(landmarks[LANDMARK.RIGHT_SHOULDER], width, height) : null;
    const leftH = usable(landmarks, LANDMARK.LEFT_HIP) ? px(landmarks[LANDMARK.LEFT_HIP], width, height) : null;
    const rightH = usable(landmarks, LANDMARK.RIGHT_HIP) ? px(landmarks[LANDMARK.RIGHT_HIP], width, height) : null;
    if (!leftS || !rightS || !leftH || !rightH) return "side";
    const shoulderWidth = distance(leftS, rightS);
    const shoulderMid = { x: (leftS.x + rightS.x) / 2, y: (leftS.y + rightS.y) / 2 };
    const hipMid = { x: (leftH.x + rightH.x) / 2, y: (leftH.y + rightH.y) / 2 };
    const torsoLength = distance(shoulderMid, hipMid);
    return shoulderWidth / Math.max(torsoLength, 1) > 0.55 ? "front" : "side";
  }

  function postureCue(landmarks, width, height, mode) {
    if (mode === "front") return null;
    const candidates = [
      [LANDMARK.LEFT_SHOULDER, LANDMARK.LEFT_HIP, LANDMARK.LEFT_ANKLE],
      [LANDMARK.RIGHT_SHOULDER, LANDMARK.RIGHT_HIP, LANDMARK.RIGHT_ANKLE]
    ].map((chain) => {
      const score = confidence(landmarks, chain);
      if (!score) return null;
      const [s, h, a] = chain.map((index) => px(landmarks[index], width, height));
      const lineLength = distance(s, a);
      if (lineLength < 1) return null;
      const deviation = Math.abs((a.x - s.x) * (s.y - h.y) - (s.x - h.x) * (a.y - s.y)) / lineLength;
      const torsoLength = distance(s, h);
      return { score, ratio: deviation / Math.max(torsoLength, 1) };
    }).filter(Boolean).sort((a, b) => b.score - a.score);
    if (!candidates.length) return null; // ankle hidden: don't infer bad form
    return candidates[0].ratio > 0.34 ? "Try to keep your shoulders, hips, and ankles in one line." : null;
  }

  class PushupCounter {
    constructor() {
      this.cycle = new RepCycleCounter({ topAngle: 165, bottomAngle: 112 });
      this.view = "side";
      this.calibrationStartedAt = null;
      this.calibrationSamples = [];
      this.lastCalibrationAngle = null;
      this.calibrated = false;
      this.trackedShoulder = null;
    }
    update(landmarks, width, height, time) {
      const requested = viewSelect.value;
      this.view = requested === "auto" ? detectView(landmarks, width, height) : requested;
      const arm = chooseArm(landmarks, width, height, this.trackedShoulder, false);
      if (!arm) return this.invalid(this.trackedShoulder == null
        ? "Move so one shoulder, elbow, and wrist are visible."
        : "Keep the same arm visible while you finish the set.");
      if (this.trackedShoulder == null) this.trackedShoulder = arm.chain[0];
      const hipVisible = usable(landmarks, LANDMARK.LEFT_HIP) || usable(landmarks, LANDMARK.RIGHT_HIP);
      if (!hipVisible) return this.invalid("Move back until your hips are in view.");
      const cue = postureCue(landmarks, width, height, this.view);
      if (!this.calibrated) return this.calibrate(arm.angle, time, cue);
      const result = this.cycle.update(arm.angle, time);
      const phase = cycleMessage(result.phase, result.completed, "pushup");
      return {
        count: result.count, progress: result.progress, phase, cue: result.cue,
        message: cue || (arm.score < 0.55 ? "Tracking from the clearer arm." : phase),
        view: this.view
      };
    }
    calibrate(angle, time, cue) {
      if (angle < 118) {
        this.calibrationStartedAt = null;
        this.calibrationSamples = [];
        this.lastCalibrationAngle = null;
        return {
          count: this.cycle.count, progress: null, phase: "Calibration",
          message: "Start at the top of the push-up with your arms almost straight, then hold still.",
          view: this.view
        };
      }
      const suddenChange = this.lastCalibrationAngle != null && Math.abs(angle - this.lastCalibrationAngle) > 18;
      const driftedDuringHold = this.calibrationSamples.length > 0 && Math.abs(angle - this.calibrationSamples[0]) > 12;
      if (suddenChange || driftedDuringHold) {
        this.calibrationStartedAt = time;
        this.calibrationSamples = [];
      }
      if (this.calibrationStartedAt == null) this.calibrationStartedAt = time;
      this.lastCalibrationAngle = angle;
      this.calibrationSamples.push(angle);
      if (this.calibrationSamples.length > 60) this.calibrationSamples.shift();

      if (time - this.calibrationStartedAt < 650 || this.calibrationSamples.length < 12) {
        return {
          count: this.cycle.count, progress: null, phase: "Calibrating your range",
          message: cue || "Hold the top position briefly while the counter learns your arm range.",
          view: this.view
        };
      }

      const sorted = this.calibrationSamples.slice().sort((a, b) => a - b);
      const topAngle = sorted[Math.floor((sorted.length - 1) * 0.9)];
      const excursion = Math.min(65, Math.max(38, topAngle * 0.33));
      const bottomAngle = Math.max(65, topAngle - excursion);
      this.cycle.setAngleRange(topAngle, bottomAngle);
      this.calibrated = true;
      return {
        count: this.cycle.count, progress: 0, phase: "Range calibrated",
        message: "Range set. Lower with control, then press all the way back to the top.",
        view: this.view
      };
    }
    invalid(message) {
      this.cycle.lostPose();
      this.calibrationStartedAt = null;
      this.calibrationSamples = [];
      this.lastCalibrationAngle = null;
      return { count: this.cycle.count, progress: null, phase: this.calibrated ? "Paused" : "Calibration", message, lost: true, view: this.view };
    }
    lostPose() { this.cycle.lostPose(); }
  }

  class SquatCounter {
    constructor() {
      this.cycle = new RepCycleCounter({ topAngle: 168, bottomAngle: 92 });
      this.view = "side";
    }
    update(landmarks, width, height, time) {
      const chains = [
        [LANDMARK.LEFT_HIP, LANDMARK.LEFT_KNEE, LANDMARK.LEFT_ANKLE],
        [LANDMARK.RIGHT_HIP, LANDMARK.RIGHT_KNEE, LANDMARK.RIGHT_ANKLE]
      ];
      const candidate = bestSide(landmarks, chains);
      if (!candidate) return this.invalid("Keep one hip, knee, and ankle in frame. A side view is clearest.");
      const [hip, knee, ankle] = candidate.chain.map((index) => px(landmarks[index], width, height));
      const angle = angleAt(hip, knee, ankle);
      if (angle == null) return this.invalid("Adjust the camera so your leg joints are visible.");
      this.view = viewSelect.value === "auto" ? detectView(landmarks, width, height) : viewSelect.value;
      const result = this.cycle.update(angle, time);
      const phase = cycleMessage(result.phase, result.completed, "squat");
      return {
        count: result.count, progress: result.progress, phase, cue: result.cue,
        message: candidate.score < 0.55 ? "Tracking from the clearer leg." : phase,
        view: this.view
      };
    }
    invalid(message) {
      this.cycle.lostPose();
      return { count: this.cycle.count, progress: null, phase: "Paused", message, lost: true, view: this.view };
    }
    lostPose() { this.cycle.lostPose(); }
  }

  class PullupCounter {
    constructor() {
      this.count = 0;
      this.phase = "setup";
      this.readyFrames = 0;
      this.startTime = 0;
      this.anchorShoulderY = null;
      this.bottomReached = false;
      this.tightestAngle = 180;
      this.filter = new TimeEMA(0.09);
      this.filteredAngle = null;
    }

    update(landmarks, width, height, time) {
      const arm = chooseArm(landmarks, width, height);
      const hipIndex = usable(landmarks, LANDMARK.LEFT_HIP) ? LANDMARK.LEFT_HIP : (usable(landmarks, LANDMARK.RIGHT_HIP) ? LANDMARK.RIGHT_HIP : null);
      if (!arm || hipIndex == null) return this.invalid("Keep one arm and your hips visible.");
      const shoulderIndex = arm.chain[0];
      const wristIndex = arm.chain[2];
      const shoulder = px(landmarks[shoulderIndex], width, height);
      const wrist = px(landmarks[wristIndex], width, height);
      const hip = px(landmarks[hipIndex], width, height);
      const torsoLength = distance(shoulder, hip);
      if (torsoLength < 20) return this.invalid("Move the camera back so your upper body is visible.");

      const wristAboveShoulder = landmarks[wristIndex].y < landmarks[shoulderIndex].y - 0.015;
      if (!wristAboveShoulder) return { ...this.invalid("Start from a hang with your hands above your shoulders."), lost: false };

      const angle = this.filter.update(arm.angle, time);
      this.filteredAngle = angle;
      const progress = clamp(((165 - angle) / (165 - 85)) * 100, 0, 100);
      const shoulderRise = this.anchorShoulderY == null ? 0 : (this.anchorShoulderY - shoulder.y) / torsoLength;

      let cue = null;

      if (this.phase === "setup") {
        this.readyFrames = angle >= 145 ? this.readyFrames + 1 : 0;
        if (this.readyFrames >= 5) {
          this.phase = "ready";
          this.anchorShoulderY = shoulder.y;
          cue = "ready";
        }
      } else if (this.phase === "ready") {
        if (angle < 140) {
          this.phase = "pulling";
          this.tightestAngle = angle;
          this.startTime = time;
        }
      } else if (this.phase === "pulling") {
        this.tightestAngle = Math.min(this.tightestAngle, angle);
        if (angle <= 105 && shoulderRise >= 0.16) {
          this.phase = "top";
          this.bottomReached = true;
        } else if (angle >= 150) {
          if (this.tightestAngle <= 125) cue = "higher";
          this.phase = "ready";
          this.anchorShoulderY = shoulder.y;
        }
      } else if (this.phase === "top") {
        if (angle >= 145 && shoulderRise <= 0.12 && time - this.startTime >= 500) {
          this.count += 1;
          this.phase = "ready";
          this.bottomReached = false;
          this.anchorShoulderY = shoulder.y;
          return { count: this.count, progress, phase: "Ready", message: "Pull-up counted. Begin the next rep from a full hang.", view: "side" };
        }
      }

      const messages = {
        setup: "Find a full hang with arms extended. Hold still briefly to calibrate.",
        ready: "Ready. Pull your body upward.",
        pulling: "Pull smoothly until your shoulders rise and your elbows bend.",
        top: "Return to a full hang to complete the rep."
      };
      return { count: this.count, progress, phase: messages[this.phase], message: messages[this.phase], cue, view: "side" };
    }

    invalid(message) {
      this.phase = "setup";
      this.readyFrames = 0;
      this.anchorShoulderY = null;
      this.bottomReached = false;
      this.filter.reset();
      return { count: this.count, progress: null, phase: "Paused", message, lost: true, view: "side" };
    }

    lostPose() {
      this.invalid("Pose temporarily lost. Re-establish a full hang to continue.");
    }
  }

  function cycleMessage(phase, completed, exercise) {
    if (completed) return "Rep counted.";
    if (phase === "waiting") return "Get into the starting position and hold briefly.";
    if (phase === "ready") return exercise === "squat" ? "Ready. Lower into your squat." : "Ready. Lower with control.";
    if (phase === "descending") return exercise === "squat" ? "Lower under control." : "Keep lowering.";
    if (phase === "bottom") return exercise === "squat" ? "Good depth. Stand back up." : "Press back up.";
    if (phase === "ascending") return "Return all the way to the start.";
    return "Tracking your movement.";
  }

  function createCounter(name) {
    if (name === "squats") return new SquatCounter();
    if (name === "pullups") return new PullupCounter();
    return new PushupCounter();
  }

  function updateGuide() {
    const config = EXERCISES[exerciseSelect.value];
    activeTitle.textContent = config.title;
    guideTitle.textContent = config.guideTitle;
    guideCopy.textContent = config.guide;
    guideArt.innerHTML = config.svg;
    viewControl.hidden = exerciseSelect.value === "pullups";
    if (exerciseSelect.value === "pullups") {
      viewPill.textContent = "HANGING VIEW";
    } else if (!running) {
      viewPill.textContent = "CAMERA OFF";
    }
    currentCounter = createCounter(exerciseSelect.value);
    countValue.textContent = "0";
    rangeValue.textContent = "--";
    progressBar.style.width = "0%";
    phaseLabel.textContent = running ? "Exercise changed. Start a new session" : "Ready to begin";
    if (running) stopSession("Exercise changed. Start a new session to track it.");
  }

  function drawResults(results) {
    const now = performance.now();
    lastResultsAt = now;
    const image = video;
    const width = image.videoWidth || 0;
    const height = image.videoHeight || 0;
    if (width && height && (canvas.width !== width || canvas.height !== height)) {
      canvas.width = width;
      canvas.height = height;
    }
    if (!width || !height) return;
    ctx.save();
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(image, 0, 0, width, height);

    const landmarks = results.poseLandmarks;
    if (landmarks && landmarks.length) {
      if (window.drawConnectors && window.POSE_CONNECTIONS) {
        window.drawConnectors(ctx, landmarks, window.POSE_CONNECTIONS, { color: "#ffffff", lineWidth: Math.max(2, width / 320) });
        window.drawLandmarks(ctx, landmarks, { color: "#ff4b1f", lineWidth: Math.max(2, width / 280), radius: Math.max(2, width / 240) });
      }
      if (running && currentCounter) {
        const output = currentCounter.update(landmarks, width, height, now);
        renderOutput(output);
        speak(output, now);
      }
    } else if (running && currentCounter) {
      currentCounter.lostPose();
      renderPaused("I can’t see a usable pose. Step into view and hold still briefly.");
      speak({ count: spokenCount, lost: true }, now);
    }
    ctx.restore();
  }

  function renderOutput(output) {
    countValue.textContent = String(output.count);
    phaseLabel.textContent = output.phase;
    feedback.textContent = output.message;
    if (output.progress == null) {
      rangeValue.textContent = "--";
      progressBar.style.width = "0%";
    } else {
      rangeValue.textContent = Math.round(output.progress) + "%";
      progressBar.style.width = output.progress + "%";
    }
    if (output.view) {
      const label = output.view === "front" ? "FRONT VIEW" : "SIDE VIEW";
      viewPill.textContent = label;
      cameraViewLabel.textContent = label;
    }
  }

  function speak(output, now) {
    if (output.count > spokenCount) voice.sayCount(output.count);
    else if (output.cue) voice.sayCue(output.cue);
    spokenCount = output.count;
    if (output.cue === "ready") hasBeenReady = true;

    if (!output.lost) {
      lostSince = null;
      lostAnnounced = false;
      return;
    }
    if (lostSince == null) lostSince = now;
    // Allow time to walk into position at the start of a session.
    const patience = hasBeenReady ? 1500 : 10000;
    if (!lostAnnounced && now - lostSince >= patience) {
      voice.sayCue("lost");
      lostAnnounced = true;
    }
  }

  function renderPaused(message) {
    feedback.textContent = message;
    phaseLabel.textContent = "Tracking paused";
    rangeValue.textContent = "--";
    progressBar.style.width = "0%";
  }

  async function ensurePose() {
    if (pose) return;
    if (typeof window.Pose !== "function") throw new Error("The pose model did not load. Check your internet connection and refresh.");
    pose = new window.Pose({ locateFile: (file) => "https://cdn.jsdelivr.net/npm/@mediapipe/pose/" + file });
    pose.setOptions({ modelComplexity: 1, smoothLandmarks: true, minDetectionConfidence: 0.55, minTrackingConfidence: 0.55 });
    pose.onResults(drawResults);
  }

  async function startSession() {
    if (running) return;
    voice.prepare();
    spokenCount = 0;
    hasBeenReady = false;
    lostSince = null;
    lostAnnounced = false;
    startButton.disabled = true;
    startButton.textContent = "Starting camera…";
    feedback.textContent = "Loading pose tracking and requesting camera access…";
    phaseLabel.textContent = "Starting";
    try {
      await ensurePose();
      if (typeof window.Camera !== "function") throw new Error("The camera helper did not load. Refresh the page and try again.");
      currentCounter = createCounter(exerciseSelect.value);
      camera = new window.Camera(video, {
        onFrame: async () => {
          if (processingFrame || !pose || video.readyState < 2) return;
          processingFrame = true;
          try { await pose.send({ image: video }); }
          finally { processingFrame = false; }
        },
        width: 640,
        height: 480
      });
      running = true;
      cameraPlaceholder.hidden = true;
      cameraStatus.textContent = "CAMERA LIVE";
      cameraDot.classList.add("is-live");
      sessionLabel.textContent = "LIVE SESSION";
      sessionIndicator.classList.add("is-live");
      startButton.textContent = "Session running";
      stopButton.disabled = false;
      feedback.textContent = "Step into view and hold your starting position.";
      phaseLabel.textContent = "Position yourself";
      await camera.start();
    } catch (error) {
      console.error(error);
      running = false;
      startButton.disabled = false;
      startButton.textContent = "Start session";
      stopButton.disabled = true;
      sessionLabel.textContent = "SETUP";
      sessionIndicator.classList.remove("is-live");
      cameraPlaceholder.hidden = false;
      cameraStatus.textContent = "CAMERA OFF";
      cameraDot.classList.remove("is-live");
      feedback.textContent = error && error.name === "NotAllowedError"
        ? "Camera permission was denied. Allow camera access in your browser settings and try again."
        : (error && error.message) || "Could not start the camera. Check browser permissions and try again.";
      phaseLabel.textContent = "Camera unavailable";
      camera = null;
    }
  }

  function stopSession(message) {
    voice.stop();
    running = false;
    processingFrame = false;
    if (camera) {
      try { camera.stop(); } catch (error) { console.warn("Camera stop failed", error); }
      camera = null;
    }
    const stream = video.srcObject;
    if (stream && typeof stream.getTracks === "function") stream.getTracks().forEach((track) => track.stop());
    video.srcObject = null;
    if (currentCounter) currentCounter.lostPose();
    cameraPlaceholder.hidden = false;
    cameraStatus.textContent = "CAMERA OFF";
    cameraDot.classList.remove("is-live");
    sessionLabel.textContent = "SETUP";
    sessionIndicator.classList.remove("is-live");
    startButton.disabled = false;
    startButton.textContent = "Start session";
    stopButton.disabled = true;
    viewPill.textContent = "CAMERA OFF";
    cameraViewLabel.textContent = "MIRROR VIEW";
    rangeValue.textContent = "--";
    progressBar.style.width = "0%";
    phaseLabel.textContent = "Ready to begin";
    feedback.textContent = message || "Session stopped. Your completed reps are shown above.";
  }

  function openWorkout(exercise) {
    if (exercise) exerciseSelect.value = exercise;
    welcome.hidden = true;
    app.hidden = false;
    window.scrollTo(0, 0);
    updateGuide();
  }

  function openIntro(sectionId) {
    stopSession("Choose an exercise, follow the setup tip, then start a new session.");
    app.hidden = true;
    welcome.hidden = false;
    $(sectionId).scrollIntoView({ behavior: "instant" });
  }

  $("enter-app").addEventListener("click", () => openWorkout());
  document.querySelectorAll("[data-exercise]").forEach((button) => {
    button.addEventListener("click", () => openWorkout(button.dataset.exercise));
  });
  $("how-it-works").addEventListener("click", () => openIntro("setup"));
  document.querySelector("[data-home]").addEventListener("click", (event) => {
    event.preventDefault();
    openIntro("welcome");
  });

  exerciseSelect.addEventListener("change", updateGuide);
  viewSelect.addEventListener("change", () => {
    if (running) stopSession("Camera angle changed. Start a new session with the new view.");
  });
  startButton.addEventListener("click", startSession);
  stopButton.addEventListener("click", () => stopSession("Session stopped. Your completed reps are shown above."));

  updateGuide();
})();
