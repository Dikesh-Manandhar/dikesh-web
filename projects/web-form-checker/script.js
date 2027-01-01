// Formwise: browser-local pose tracking and exercise-specific repetition counters.
(function () {
  "use strict";

  const MIN_VISIBILITY = 0.4;
  const LANDMARK = { LEFT_SHOULDER: 11, RIGHT_SHOULDER: 12, LEFT_ELBOW: 13, RIGHT_ELBOW: 14, LEFT_WRIST: 15, RIGHT_WRIST: 16, LEFT_HIP: 23, RIGHT_HIP: 24, LEFT_KNEE: 25, RIGHT_KNEE: 26, LEFT_ANKLE: 27, RIGHT_ANKLE: 28 };

  if (typeof document === "undefined" && typeof module !== "undefined" && module.exports) {
    module.exports = { observeMovement };
    return;
  }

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
  const plan = $("plan");
  const routine = $("routine");
  const tracking = $("tracking");
  const names = Object.fromEntries(Array.from(exerciseSelect.options, (option) => [option.value, option.text]));
  const routines = {
    home: { jacks: 15, squats: 12, pushups: 8, bridges: 10, planks: 30 },
    bodyweight: { pushups: 8, squats: 12 },
    bar: { pullups: 4, pushups: 8, squats: 12 },
    legs: { lunges: 10, bridges: 12, wallsits: 30 },
    core: { jacks: 15, planks: 30 }
  };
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
  const guideTitle = $("guide-title");
  const guideCopy = $("guide-copy");
  const sessionLabel = $("session-label");
  const sessionIndicator = $("session-indicator");
  const voice = window.FormwiseVoice;
  const targets = $("targets");
  const templateKey = "formwiseWorkouts";
  let templates = [];
  let quickExercise = null;

  let pose = null;
  let workout = null;
  let timer = null;
  let lastRemaining = null;
  let pendingCamera = null;
  let currentCounter = null;
  let frameRequest = null;
  let frameCounter = null;
  let lastVideoTime = null;
  let spokenCount = 0;
  let hasBeenReady = false;
  let lostSince = null;
  let lostAnnounced = false;

  const EXERCISES = {
    pushups: {
      guideTitle: "Set up for push-ups",
      guide: "A low side view gives the clearest elbow and body tracking. Front view is supported; keep one complete arm visible.",
      cue: "Keep your shoulders, hips and ankles in line. Lower with control, then press back up.",
      position: "Place your phone low and side on."
    },
    squats: {
      guideTitle: "Set up for squats",
      guide: "Use a side view at about hip height. Keep your hips, knees, and ankles in frame; begin standing tall.",
      cue: "Start standing tall, bend your knees and hips, then stand tall again.",
      position: "Set your phone at hip height, side on."
    },
    pullups: {
      guideTitle: "Set up for pull-ups",
      guide: "Mount the camera so your bar, arms, shoulders, and torso stay visible. Start from a full hang with hands overhead. The app does not detect the bar itself.",
      cue: "Start in a full hang. Pull up smoothly, then lower back to the starting position.",
      position: "Move your phone back until your hands and hips are in view."
    },
    planks: {
      timed: true, view: "side",
      guideTitle: "Set up for a plank",
      guide: "Use a low side view. Show your shoulder, elbow, hip, knee and ankle on one side.",
      cue: "Rest on your forearms with elbows under shoulders. Keep shoulders, hips and ankles in line.",
      position: "Set your phone low and side on. Keep your whole body in view."
    },
    lunges: {
      view: "side",
      guideTitle: "Set up for lunges",
      guide: "Show both legs from the side, slightly toward the front so both knees are visible. Start with feet together.",
      cue: "Step forward, bend both knees, then step back to standing. Alternate the lead leg.",
      position: "Turn sideways and leave room to step forward.",
      start: "Stand tall with feet together.",
      peak: "Step forward and bend both knees.",
      finish: "Step back to standing with feet together."
    },
    jacks: {
      view: "front",
      guideTitle: "Set up for jumping jacks",
      guide: "Face your phone. Make sure it can see both hands overhead and both feet when you jump wide.",
      cue: "Jump your feet apart as you raise both arms overhead. Return to feet together and arms down.",
      position: "Face the camera. Leave room above your head.",
      start: "Bring your feet together and arms down.",
      peak: "Jump wide and raise both hands overhead.",
      finish: "Return to feet together and arms down."
    },
    bridges: {
      view: "side",
      guideTitle: "Set up for glute bridges",
      guide: "Lie on your back, side on to the camera. Keep your shoulder, hip, knee and ankle visible.",
      cue: "Bend your knees and plant your feet. Raise your hips until shoulders, hips and knees line up, then lower.",
      position: "Set your phone on the floor, side on.",
      start: "Start with your hips down and knees bent.",
      peak: "Raise your hips until your shoulders, hips and knees line up.",
      finish: "Lower your hips back to the floor."
    },
    wallsits: {
      timed: true, view: "side",
      guideTitle: "Set up for a wall sit",
      guide: "Show your shoulder, hip, knee and ankle from the side. The camera estimates your posture, not wall contact.",
      cue: "Keep your back against the wall, thighs level and feet flat with knees over ankles.",
      position: "Place your phone beside the wall, facing your side."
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
      const requested = quickExercise ? "auto" : viewSelect.value;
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
      this.view = quickExercise || viewSelect.value === "auto" ? detectView(landmarks, width, height) : viewSelect.value;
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

  function observeMovement(name, landmarks, width, height) {
    const visible = (i) => usable(landmarks, i) &&
      [landmarks[i].x, landmarks[i].y].every((n) => n >= 0 && n <= 1);
    const point = (i) => px(landmarks[i], width, height);
    const L = LANDMARK;
    if (name === "jacks") {
      const joints = [L.LEFT_SHOULDER, L.RIGHT_SHOULDER, L.LEFT_WRIST, L.RIGHT_WRIST,
        L.LEFT_HIP, L.RIGHT_HIP, L.LEFT_ANKLE, L.RIGHT_ANKLE];
      if (!joints.every(visible)) return null;
      const [ls, rs, lw, rw, lh, rh, la, ra] = joints.map(point);
      const torso = (lh.y + rh.y - ls.y - rs.y) / 2;
      if (torso < 10 || la.y <= lh.y || ra.y <= rh.y) return null;
      // Shoulder width can collapse briefly when the tracker swaps sides overhead.
      const spread = Math.abs(la.x - ra.x) / torso;
      const lift = Math.min(ls.y - lw.y, rs.y - rw.y) / torso;
      return {
        start: spread <= 0.7 && lw.y > ls.y + torso * 0.65 && rw.y > rs.y + torso * 0.65,
        peak: spread >= 1.05 && lift > 0.42,
        progress: Math.min((spread - 0.45) / 0.6, (lift + 0.65) / 1.07)
      };
    }

    const legs = [[L.LEFT_HIP, L.LEFT_KNEE, L.LEFT_ANKLE], [L.RIGHT_HIP, L.RIGHT_KNEE, L.RIGHT_ANKLE]];
    if (name === "lunges") {
      if (!legs.every((leg) => leg.every(visible))) return null;
      const [[lh, lk, la], [rh, rk, ra]] = legs.map((leg) => leg.map(point));
      const scale = (distance(lk, la) + distance(rk, ra)) / 2;
      const left = angleAt(lh, lk, la);
      const right = angleAt(rh, rk, ra);
      if (scale < 10 || left == null || right == null || lh.y >= la.y || rh.y >= ra.y) return null;
      const split = Math.abs(la.x - ra.x) / scale;
      // At the bottom the front thigh is closer to horizontal than the trailing thigh.
      const lead = Math.abs(lh.y - lk.y) < Math.abs(rh.y - rk.y) ? "left" : "right";
      const front = lead === "left" ? left : right;
      return {
        start: split < 0.8 && Math.min(left, right) > 150,
        peak: split > 1.05 && front < 125 && Math.max(left, right) < 150 && Math.abs(lk.y - rk.y) > scale * 0.25,
        side: lead, progress: Math.min(split / 1.05, (165 - front) / 40)
      };
    }

    const chains = legs.map((leg, side) => [side ? L.RIGHT_SHOULDER : L.LEFT_SHOULDER,
      ...leg, ...(name === "planks" ? [side ? L.RIGHT_ELBOW : L.LEFT_ELBOW] : [])]);
    const candidate = bestSide(landmarks, chains.filter((chain) => chain.every(visible)));
    if (!candidate) return null;
    const [shoulder, hip, knee, ankle, elbow] = candidate.chain.map(point);
    const torso = distance(shoulder, hip);
    const hipAngle = angleAt(shoulder, hip, knee);
    const kneeAngle = angleAt(hip, knee, ankle);
    if (torso < 10 || hipAngle == null || kneeAngle == null) return null;
    if (name === "planks") {
      // A raised chest alone can pass the joint angles. Measure lift above the sloping
      // elbow-to-ankle line, with less clearance needed near the feet.
      const span = ankle.x - elbow.x;
      if (Math.abs(span) < torso) return null;
      const clearance = (joint) => elbow.y + (ankle.y - elbow.y) * (joint.x - elbow.x) / span - joint.y;
      if (clearance(hip) < torso * 0.18 || clearance(knee) < torso * 0.04) {
        return { holding: false, cue: "Lift your hips and knees off the floor. Balance on your forearms and toes." };
      }
      return { holding: hipAngle >= 155 && kneeAngle >= 155 &&
        Math.abs(shoulder.y - ankle.y) < distance(shoulder, ankle) * 0.35 &&
        elbow.y > shoulder.y + torso * 0.25 && Math.abs(elbow.x - shoulder.x) < torso * 0.4 };
    }
    if (name === "wallsits") {
      return { holding: hip.y - shoulder.y > torso * 0.9 && ankle.y > knee.y &&
        Math.abs(hip.y - knee.y) < distance(hip, knee) * 0.31 && kneeAngle >= 70 && kneeAngle <= 115 };
    }
    const lift = (shoulder.y - hip.y) / torso;
    if (Math.abs(shoulder.x - hip.x) < torso * 0.65 || ankle.y <= knee.y || shoulder.y <= knee.y) return null;
    return {
      start: lift < 0.16 && hipAngle < 148,
      peak: lift > 0.27 && hipAngle >= 155 && kneeAngle < 135,
      progress: Math.min((hipAngle - 120) / 35, lift / 0.27)
    };
  }

  class MovementCounter {
    constructor(name) {
      this.name = name;
      this.count = 0;
      this.lostPose();
    }

    lostPose() {
      this.stage = "start";
      this.frames = 0;
      this.side = null;
      this.lastSeen = null;
    }

    update(landmarks, width, height, now) {
      const config = EXERCISES[this.name];
      const pose = observeMovement(this.name, landmarks, width, height);
      const output = { count: this.count, view: config.view, progress: null };
      if (this.lastSeen !== null && now - this.lastSeen > 500) this.lostPose();
      if (!pose) {
        this.frames = 0;
        return { ...output, lost: true, phase: "Tracking paused", message: config.guide };
      }
      this.lastSeen = now;
      if (config.timed) {
        this.frames = pose.holding ? this.frames + 1 : 0;
        const holding = this.frames >= 3;
        return { ...output, holding, cue: this.frames === 3 ? "holding" : null,
          phase: holding ? "Holding" : "Timer paused", message: holding ? "Hold steady." : `Timer paused. ${pose.cue || config.cue}` };
      }
      const matched = this.stage === "peak" ? pose.peak : pose.start;
      this.frames = matched ? this.frames + 1 : 0;
      if (this.frames >= 2) {
        this.frames = 0;
        if (this.stage === "peak") {
          this.stage = "finish";
          this.side = pose.side;
        } else {
          if (this.stage === "finish" && now - this.readyAt >= (this.name === "jacks" ? 250 : 450)) {
            output.count = ++this.count;
            output.side = this.side;
          } else if (this.stage === "start") output.cue = "ready";
          this.stage = "peak";
          this.readyAt = now;
        }
      }
      return { ...output, phase: this.stage === "start" ? "Get into position" : this.stage === "finish" ? "Return" : "Ready",
        progress: clamp(pose.progress * 100, 0, 100), message: config[this.stage] };
    }
  }

  function createCounter(name) {
    if (name === "squats") return new SquatCounter();
    if (name === "pullups") return new PullupCounter();
    if (name === "pushups") return new PushupCounter();
    return new MovementCounter(name);
  }

  function updateGuide(exercise) {
    const config = EXERCISES[exercise];
    const home = !quickExercise && routine.value === "home";
    activeTitle.textContent = home && !workout ? "Full-body home workout" : names[exercise];
    const manual = workout ? workout.tracking === "manual" : !quickExercise && tracking.value === "manual";
    guideTitle.textContent = manual ? "Movement cue" : config.guideTitle;
    guideCopy.textContent = manual ? config.cue : config.guide;
    const liveCamera = !!workout?.active && workout.tracking === "camera";
    cameraPlaceholder.hidden = liveCamera;
    window.FormwiseGuide.show(exercise, names[exercise], liveCamera);
    for (const button of app.querySelectorAll("[data-home-workout]")) {
      button.hidden = home;
    }
    cameraDot.classList.toggle("is-live", liveCamera);
    cameraStatus.textContent = liveCamera ? "CAMERA LIVE" : (video.srcObject ? "CAMERA PAUSED" : "CAMERA OFF");
    cameraViewLabel.textContent = liveCamera ? "MIRROR VIEW" : (workout?.resting ? "UP NEXT" : "MOVEMENT");
    viewPill.textContent = manual ? "Manual" : "Camera";
    rangeValue.textContent = "--";
    progressBar.style.width = "0%";
    phaseLabel.textContent = "";
  }

  function drawResults(results) {
    if (!currentCounter || frameCounter !== currentCounter) return;
    const now = performance.now();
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
      const output = currentCounter.update(landmarks, width, height, now);
      renderOutput(output);
      speak(output, now);
    } else {
      currentCounter.lostPose();
      renderPaused("I can’t see a usable pose. Step into view and hold still briefly.");
      speak({ count: spokenCount, lost: true }, now);
    }
    ctx.restore();
  }

  function renderOutput(output) {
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
    if (workout.current.timed) {
      if (output.holding) hasBeenReady = true;
      else if (workout.lastHoldAt !== null) voice.sayCue("hold-paused");
      if (updateHold(now, !!output.holding)) return;
    }
    if (output.count > spokenCount) {
      spokenCount = output.count;
      changeReps(1, output.side);
      return;
    }
    if (output.cue) voice.sayCue(output.cue);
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

  function loadLibrary(name) {
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = `https://cdn.jsdelivr.net/npm/@mediapipe/${name}`;
      script.onload = resolve;
      script.onerror = () => reject(new Error("Could not load pose tracking. Check your connection or choose Manual."));
      document.head.append(script);
    });
  }

  async function startCamera(request) {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Camera unavailable. Use HTTPS or choose Manual.");
    if (!pose) {
      if (!window.Pose) await loadLibrary("pose");
      if (request !== pendingCamera) return;
      if (!window.drawConnectors) await loadLibrary("drawing_utils");
      if (request !== pendingCamera) return;
      pose = new window.Pose({ locateFile: (file) => "https://cdn.jsdelivr.net/npm/@mediapipe/pose/" + file });
      pose.setOptions({ modelComplexity: 1, smoothLandmarks: true, minDetectionConfidence: 0.55, minTrackingConfidence: 0.55 });
      pose.onResults(drawResults);
    }
    const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: "user" } });
    if (request !== pendingCamera) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    video.srcObject = stream;
    await video.play();
    if (request !== pendingCamera) return;
    stream.getVideoTracks()[0].onended = () => {
      if (video.srcObject === stream) cameraFailed(new Error("Camera disconnected"));
    };
  }

  function stopCamera() {
    currentCounter = null;
    cancelAnimationFrame(frameRequest);
    video.srcObject?.getTracks().forEach((track) => track.stop());
    video.srcObject = null;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  function cameraFailed(error) {
    console.error(error);
    stopCamera();
    if (!workout) return;
    workout.tracking = "manual";
    if (!quickExercise) tracking.value = "manual";
    if (workout.active && workout.current.timed) workout.togglePause(performance.now());
    showPhase();
    feedback.textContent = workout.paused ? "Camera stopped. Resume when ready to track manually." : "Camera tracking stopped. Continue manually.";
    voice.announce("manual");
  }

  async function trackFrame() {
    // A result from before a pause or set change must never enter the next set.
    if (!currentCounter || frameCounter) return;
    frameCounter = currentCounter;
    try {
      // Animation frames keep firing even when the camera freezes on a valid hold.
      if (video.readyState >= 2 && (!workout.current.timed || video.currentTime !== lastVideoTime)) {
        lastVideoTime = video.currentTime;
        await pose.send({ image: video });
      }
    } catch (error) {
      if (currentCounter === frameCounter) cameraFailed(error);
    } finally {
      frameCounter = null;
      if (currentCounter) frameRequest = requestAnimationFrame(trackFrame);
    }
  }

  function positionTip(exercise) {
    if (exercise === "pushups" && viewSelect.value === "front") {
      return "Face the camera and keep one whole arm and your hips in view.";
    }
    return EXERCISES[exercise].position;
  }

  function updateSetup() {
    const manual = tracking.value === "manual";
    const single = routine.value === "single";
    const first = targets.querySelector("input").name;
    viewControl.hidden = manual || !targets.querySelector('[name="pushups"], [name="squats"]');
    $("privacy").textContent = manual ? "Manual tracking does not use your camera." : "Video stays on this device and is not saved.";
    const timed = EXERCISES[first].timed;
    let manualTip = "Count with +1 or set a target to log a full set in one tap.";
    if (timed) manualTip = "The hold timer starts when the set begins. Pause to stop the clock.";
    if (first === "lunges") manualTip = "Tap the lead leg for each lunge. The target is the total for both legs.";
    feedback.textContent = manual ? manualTip : positionTip(first);
    if (routine.value === "home") feedback.textContent = `First: ${names[first]}. ${feedback.textContent}`;
    $("sets-label").textContent = single ? "Sets" : "Rounds";
    if (!single) $("plan-note").textContent = "One set per exercise, in order. Rest between sets and rounds.";
    else if (timed) $("plan-note").textContent = manual ? "Leave seconds blank for an open hold." :
      "Only time in position counts. Leave seconds blank for an open hold.";
    else $("plan-note").textContent = "Set a target to finish each set automatically, or leave reps blank for an open set.";
    updateGuide(first);
  }

  function savedTemplate() {
    return routine.value.startsWith("saved-") ? templates[Number(routine.value.slice(6))] : null;
  }

  function renderTemplates() {
    routine.querySelector("optgroup")?.remove();
    if (!templates.length) return;
    const group = document.createElement("optgroup");
    group.label = "Saved on this device";
    templates.forEach(({ name }, index) => group.append(new Option(name, `saved-${index}`)));
    routine.prepend(group);
  }

  function loadTemplates() {
    try {
      templates = Workout.readTemplates(localStorage.getItem(templateKey), EXERCISES);
      renderTemplates();
    } catch (error) {
      console.error("Workout templates unavailable", error);
      $("template-status").textContent = "Saved workouts unavailable. You can still build and start a workout.";
      $("save-template").hidden = true;
    }
  }

  function writeTemplates(updated, selected) {
    try {
      const stored = Workout.readTemplates(localStorage.getItem(templateKey), EXERCISES);
      if (JSON.stringify(stored) !== JSON.stringify(templates)) {
        $("template-status").textContent = "Saved workouts changed in another tab. Reload before editing them.";
        $("template-status").scrollIntoView({ block: "nearest" });
        return;
      }
      localStorage.setItem(templateKey, JSON.stringify(updated));
    } catch (error) {
      console.error("Could not update saved workouts", error);
      $("template-status").textContent = "Could not update saved workouts. Check your browser’s storage settings.";
      $("template-status").scrollIntoView({ block: "nearest" });
      return;
    }
    templates = updated;
    renderTemplates();
    routine.value = selected;
    selectRoutine();
    $("template-status").textContent = selected === "custom" ? "Workout deleted." : "Workout saved on this device.";
    routine.focus();
  }

  function readMovements() {
    return Array.from(targets.querySelectorAll("input"), (input) => ({
      exercise: input.name, target: input.value === "" ? null : input.valueAsNumber,
      timed: !!EXERCISES[input.name].timed
    }));
  }

  function saveTemplate() {
    const nameField = $("template-name");
    const name = nameField.value.trim();
    const current = savedTemplate();
    if (!plan.reportValidity()) return;
    if (!name || templates.some((item) => item !== current && item.name.toLowerCase() === name.toLowerCase())) {
      nameField.setCustomValidity(name ? "That workout name is already in use." : "Name your workout to save it.");
      nameField.reportValidity();
      nameField.setCustomValidity("");
      return;
    }
    const updated = templates.slice();
    const index = current ? templates.indexOf(current) : updated.length;
    updated[index] = { name, movements: readMovements(), rounds: $("sets").valueAsNumber, rest: $("rest").valueAsNumber };
    writeTemplates(updated, `saved-${index}`);
  }

  function configureTarget(input, label, exercise, target, custom) {
    const single = routine.value === "single";
    const timed = EXERCISES[exercise].timed;
    const unit = timed ? "Seconds" : exercise === "lunges" ? "Total reps" : "Reps";
    label.textContent = custom ? unit : single ? `${unit} per set` : `${names[exercise]} (${unit.toLowerCase()})`;
    input.name = exercise;
    input.max = timed ? "600" : "100";
    input.value = target ?? (timed ? 30 : single ? "" : 10);
  }

  function refreshOrder() {
    Array.from(targets.children).forEach((row, index) => {
      row.querySelector(".exercise-label").textContent = `Exercise ${index + 1}`;
      row.querySelector(".move-up").hidden = !index;
      row.querySelector(".remove-exercise").hidden = targets.children.length === 1;
    });
    updateSetup();
  }

  function appendTarget(exercise, target, custom) {
    const input = document.createElement("input");
    input.type = "number";
    input.inputMode = "numeric";
    input.min = "1";
    input.required = routine.value !== "single";
    input.placeholder = "Open";
    input.className = "select-control";
    const label = document.createElement("label");
    const unit = document.createElement("span");
    configureTarget(input, unit, exercise, target, custom);
    label.append(unit, input);
    if (!custom) {
      label.htmlFor = input.id = "target-" + exercise;
      targets.append(label);
      return;
    }
    const row = document.createElement("div");
    row.className = "custom-row";
    row.innerHTML = `<label><span class="exercise-label"></span></label>
      <div class="row-actions">
        <button class="text-button move-up" type="button">Move up</button>
        <button class="text-button remove-exercise" type="button">Remove</button>
      </div>`;
    const select = exerciseSelect.cloneNode(true);
    select.removeAttribute("id");
    select.value = exercise;
    row.firstElementChild.append(select);
    row.firstElementChild.after(label);
    select.onchange = () => {
      configureTarget(input, unit, select.value, null, true);
      updateSetup();
    };
    row.querySelector(".move-up").onclick = () => {
      targets.insertBefore(row, row.previousElementSibling);
      refreshOrder();
      select.focus();
    };
    row.querySelector(".remove-exercise").onclick = () => {
      const sibling = row.nextElementSibling || row.previousElementSibling;
      row.remove();
      refreshOrder();
      sibling.querySelector("select").focus();
    };
    targets.append(row);
  }

  function buildTargets() {
    const single = routine.value === "single";
    const saved = savedTemplate();
    const custom = routine.value === "custom" || !!saved;
    $("single-exercise").hidden = !single;
    $("add-exercise").hidden = $("template-controls").hidden = !custom;
    $("delete-template").hidden = !saved;
    $("template-name").value = saved?.name || "";
    if (!$("save-template").hidden) $("template-status").textContent = "";
    targets.replaceChildren();
    if (custom) {
      for (const { exercise, target } of saved?.movements || [{ exercise: "pushups" }]) {
        appendTarget(exercise, target, true);
      }
      refreshOrder();
      return;
    }
    if (single) appendTarget(exerciseSelect.value);
    else for (const [exercise, target] of Object.entries(routines[routine.value])) appendTarget(exercise, target);
    updateSetup();
  }

  function clock(seconds) {
    return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
  }

  function repsText(count) {
    return count + (count === 1 ? " rep" : " reps");
  }

  function describe(set) {
    if (set.timed) return `${names[set.exercise]}, ${set.target ? clock(set.target) : "open hold"}`;
    return names[set.exercise] + (set.target ? `, ${repsText(set.target)}` : ", open set");
  }

  function renderCount() {
    const { reps, current, tracking } = workout;
    if (current.timed) {
      countValue.textContent = clock(workout.heldSeconds);
      $("rep-unit").textContent = current.target ? `of ${clock(current.target)}` : "Hold";
      $("end-set").disabled = !workout.heldSeconds;
      $("end-set").textContent = "End hold";
      return;
    }
    countValue.textContent = String(reps);
    $("rep-unit").textContent = current.target ? `of ${repsText(current.target)}` : "Reps";
    $("minus").disabled = !reps;
    const lunges = current.exercise === "lunges";
    if (lunges) $("leg-counts").textContent = `Left: ${workout.left} · Right: ${reps - workout.left}`;
    const logTarget = !lunges && tracking === "manual" && !reps && current.target;
    $("end-set").disabled = !reps && !logTarget;
    $("end-set").textContent = logTarget ? `Log ${repsText(current.target)}` : "End set";
  }

  function showPhase() {
    const { current, resting, paused, active, log, plan, tracking } = workout;
    const manual = tracking === "manual";
    const next = plan[log.length + 1];
    const cameraLive = active && !manual;
    cancelAnimationFrame(frameRequest);
    video.srcObject?.getVideoTracks().forEach((track) => { track.enabled = cameraLive; });
    currentCounter = cameraLive ? createCounter(current.exercise) : null;
    if (cameraLive) {
      lastVideoTime = null;
      spokenCount = 0;
      hasBeenReady = false;
      lostSince = null;
      lostAnnounced = false;
      frameRequest = requestAnimationFrame(trackFrame);
    }
    updateGuide(current.exercise);
    sessionLabel.textContent = paused ? "PAUSED" : resting ? "REST" : "LIVE SESSION";
    sessionIndicator.classList.toggle("is-live", active);
    $("set-label").textContent = quickExercise ? (current.timed ? "Hold timer" : "Rep counter") :
      `${resting ? "Next set" : "Set"} ${log.length + 1} of ${plan.length}`;
    $("up-next").hidden = $("end-set").hidden = !!quickExercise;
    $("elapsed").hidden = !!quickExercise && current.timed;
    $("resume-manual").hidden = !quickExercise || !paused || manual;
    $("finish").textContent = quickExercise ? "Finish" : "Finish workout";
    $("finish").classList.toggle("button-primary", !!quickExercise);
    $("finish").classList.toggle("button-secondary", !quickExercise);
    $("up-next").textContent = resting ? `Next: ${describe(current)}` : next ? `Next: ${describe(next)}` : "Last set";
    const lunges = current.exercise === "lunges";
    $("range").hidden = !cameraLive || current.timed;
    $("leg-counts").hidden = resting || !lunges;
    $("minus").hidden = $("plus").hidden = current.timed;
    $("plus").textContent = lunges ? "+1 left" : "+1 rep";
    $("right-leg").hidden = !lunges;
    $("rep-controls").hidden = !active || (current.timed && !!quickExercise);
    $("rest-controls").hidden = paused || !resting;
    $("pause").textContent = paused ? "Resume" : "Pause";
    countValue.classList.toggle("is-clock", resting || current.timed);
    $("privacy").textContent = manual ? "Manual tracking. Camera off." : "Video stays on this device and is not saved.";
    if (resting) {
      $("rep-unit").textContent = "Rest";
      lastRemaining = workout.remaining(performance.now());
      countValue.textContent = clock(lastRemaining);
    } else renderCount();
    if (paused) {
      voice.stop();
      feedback.textContent = "Workout paused. Resume when you're ready.";
    } else if (resting) {
      feedback.textContent = `Rest. Next: ${describe(current)}.`;
      const reposition = !manual && current.exercise !== log[log.length - 1].exercise;
      const position = current.exercise === "pushups" && viewSelect.value === "front" ? "front" : current.exercise;
      voice.rest(lastRemaining, current.exercise, reposition ? position : null);
    } else {
      feedback.textContent = "Step into view and hold your starting position.";
      if (manual) {
        if (current.timed) {
          workout.sampleHold(performance.now(), true);
          feedback.textContent = "Timer running. Pause to take a break.";
        } else feedback.textContent = lunges ? "Tap the lead leg for each lunge." : "Tap +1 for each rep.";
      }
      const target = current.timed ? voice.durationKeys(current.target) : [current.target ? `reps-${current.target}` : "open"];
      if (quickExercise) voice.announce(current.exercise);
      else if (log.length < 60) voice.announce(`set-${log.length + 1}`, current.exercise, ...target);
      else voice.announce(current.exercise, ...target);
    }
  }

  function updateHold(now, holding) {
    const before = workout.heldSeconds;
    if (workout.sampleHold(now, holding)) {
      advanceSet();
      return true;
    }
    if (workout.heldSeconds !== before) {
      renderCount();
      if (workout.current.target - workout.heldSeconds === 10) voice.sayCue("ten-left");
    }
    return false;
  }

  function tick() {
    if (!workout || workout.paused) return;
    const now = performance.now();
    $("elapsed").textContent = clock(Math.floor(workout.elapsed(now) / 1000));
    if (workout.active && workout.current.timed) {
      if (workout.tracking === "manual") updateHold(now, true);
      else if (workout.lastHoldAt !== null && now - workout.lastHoldAt > 500) {
        updateHold(now, false);
        renderPaused("Timer paused. Waiting for the camera.");
      }
      return;
    }
    if (!workout.resting) return;
    const seconds = workout.remaining(now);
    if (!seconds) {
      workout.restUntil = null;
      showPhase();
    } else if (seconds !== lastRemaining) {
      lastRemaining = seconds;
      countValue.textContent = clock(seconds);
      if (seconds === 10) voice.announce("ten-left");
    }
  }

  function advanceSet() {
    if (!workout.current) finishWorkout();
    else showPhase();
  }

  function changeReps(delta, side) {
    const before = workout.log.length;
    if (delta === 1) voice.sayCount(workout.reps + 1);
    workout.changeReps(delta, performance.now(), side);
    if (before !== workout.log.length) advanceSet();
    else renderCount();
  }

  function setPending(request) {
    pendingCamera = request;
    if (quickExercise) {
      $("retry-camera").hidden = !!request;
      return;
    }
    for (const field of plan.elements) field.disabled = !!request;
    $("cancel-start").disabled = false;
    $("cancel-start").hidden = !request;
    $("history-button").hidden = $("how-it-works").hidden = !!request;
    startButton.textContent = request ? "Starting camera…" : "Start workout";
  }

  function cancelStart() {
    setPending(null);
    stopCamera();
    if (!quickExercise) updateSetup();
  }

  async function startSession(mode) {
    if (workout || pendingCamera) return;
    voice.prepare();
    const movements = quickExercise
      ? [{ exercise: quickExercise, target: null, timed: !!EXERCISES[quickExercise].timed }]
      : readMovements();
    if (mode === "camera") {
      const request = Symbol();
      setPending(request);
      feedback.textContent = "Loading pose tracking and requesting camera access…";
      try {
        await startCamera(request);
        if (request !== pendingCamera) return;
      } catch (error) {
        if (request !== pendingCamera) return;
        console.error(error);
        stopCamera();
        feedback.textContent = error.name === "NotAllowedError"
          ? "Camera permission denied. Allow camera access or use manual tracking."
          : error.message + " Try manual tracking instead.";
        return;
      } finally {
        if (request === pendingCamera) setPending(null);
      }
    }
    workout = new Workout(movements, quickExercise ? 1 : $("sets").valueAsNumber,
      quickExercise ? 0 : $("rest").valueAsNumber, mode, performance.now());
    $("quick-start").hidden = plan.hidden = $("how-it-works").hidden = $("history-button").hidden = true;
    $("live").hidden = false;
    showPhase();
    tick();
    timer = setInterval(tick, 200);
    activeTitle.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function totals(record) {
    if (!record.heldSeconds) return repsText(record.total);
    return (record.total ? repsText(record.total) + " · " : "") + clock(record.heldSeconds) + " held";
  }

  function renderRecord(container, record) {
    const info = document.createElement("p");
    info.textContent = `${totals(record)} in ${clock(record.seconds)} · ${record.sets.length} of ${record.planned} ${record.planned === 1 ? "set" : "sets"} logged · ${record.tracking}`;
    const list = document.createElement("ul");
    record.sets.forEach((set, index) => {
      const row = document.createElement("li");
      row.textContent = `${index + 1}. ${names[set.exercise]}`;
      const value = document.createElement("strong");
      if (set.timed) value.textContent = clock(set.heldSeconds) + (set.target ? ` / ${clock(set.target)}` : "");
      else value.textContent = set.target ? `${set.reps} / ${repsText(set.target)}` : repsText(set.reps);
      if (set.left != null) {
        const split = document.createElement("small");
        split.textContent = `Left: ${set.left} · Right: ${set.right}`;
        value.append(split);
      }
      row.append(value);
      list.append(row);
    });
    container.replaceChildren(info, list);
  }

  async function finishWorkout() {
    const record = workout.summary(performance.now());
    const complete = !workout.current || (!!quickExercise && record.sets.length > 0);
    clearInterval(timer);
    stopCamera();
    window.FormwiseGuide.hide();
    workout = null;
    $("workout-layout").hidden = true;
    $("summary").hidden = false;
    sessionLabel.textContent = "SUMMARY";
    sessionIndicator.classList.remove("is-live");
    $("summary-title").textContent = complete ? "Workout complete" : "Workout ended";
    $("choose-another").hidden = !quickExercise;
    $("back-to-plan").textContent = quickExercise ? "Plan a workout" : "Back to setup";
    voice.announce(complete ? "complete" : "ended");
    renderRecord($("summary-body"), record);
    $("summary-title").focus();
    const status = $("save-status");
    const homeButton = $("summary").querySelector("[data-home-workout]");
    homeButton.disabled = true;
    status.textContent = "Saving on this device…";
    try {
      if (record.sets.length) await workoutHistory("add", record);
      status.textContent = record.sets.length ? "Saved in this browser." : "Nothing logged. Workout not saved.";
      return true;
    } catch (error) {
      console.error("Workout not saved", error);
      status.textContent = "Could not save this workout. Check your browser's storage settings.";
      return false;
    } finally {
      homeButton.disabled = false;
      if (!$("summary").hidden) $("history-button").hidden = false;
    }
  }

  async function showHistory() {
    const status = $("history-status");
    const list = $("history-list");
    $("history").showModal();
    $("clear-history").hidden = true;
    status.textContent = "Loading workouts…";
    list.replaceChildren();
    try {
      const records = await workoutHistory("getAll");
      status.textContent = records.length ? "Saved in this browser, newest first." : "No workouts saved in this browser yet.";
      for (const record of records.reverse()) {
        const entry = document.createElement("details");
        const heading = document.createElement("summary");
        heading.textContent = `${new Date(record.date).toLocaleString()} · ${totals(record)}`;
        const body = document.createElement("div");
        renderRecord(body, record);
        entry.append(heading, body);
        list.append(entry);
      }
      $("clear-history").hidden = !records.length;
    } catch (error) {
      console.error("Workout history unavailable", error);
      status.textContent = "Could not load workouts. Check your browser's storage settings.";
    }
  }

  function openWorkout(exercise = null, preset = null) {
    quickExercise = exercise;
    app.classList.toggle("is-quick", !!quickExercise);
    welcome.hidden = $("summary").hidden = $("live").hidden = true;
    app.hidden = $("workout-layout").hidden = false;
    plan.hidden = $("how-it-works").hidden = $("history-button").hidden = !!quickExercise;
    $("quick-start").hidden = !quickExercise;
    sessionLabel.textContent = quickExercise ? "QUICK START" : "SETUP";
    voice.stop();
    if (quickExercise) {
      updateGuide(quickExercise);
      $("privacy").textContent = "Video stays on this device and is not saved.";
      startSession("camera");
    } else if (preset || !targets.children.length) {
      if (preset) routine.value = preset;
      selectRoutine();
    } else updateSetup();
    activeTitle.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function openIntro(sectionId) {
    if (pendingCamera) cancelStart();
    if (workout) {
      if (!confirm("Finish this workout and return home? Logged reps will be saved.")) return;
      finishWorkout();
    }
    window.FormwiseGuide.hide();
    voice.stop();
    quickExercise = null;
    app.hidden = true;
    welcome.hidden = false;
    $(sectionId).scrollIntoView({ behavior: "instant" });
    if (sectionId === "movements") document.querySelector("[data-exercise]").focus({ preventScroll: true });
  }

  function openPlanner() {
    openWorkout(null, routine.value === "home" ? "custom" : null);
  }

  async function openHomeWorkout() {
    if (workout) {
      const wasPaused = workout.paused;
      if (!wasPaused) workout.togglePause(performance.now());
      if (!confirm("End this session and open the full home workout? Your progress will be saved.")) {
        if (!wasPaused) workout.togglePause(performance.now());
        return;
      }
      tracking.value = workout.tracking;
      if (!await finishWorkout() || $("summary").hidden || app.hidden) return;
    }
    if (pendingCamera) cancelStart();
    openWorkout(null, "home");
  }

  document.querySelectorAll("[data-plan]").forEach((button) => { button.onclick = openPlanner; });
  document.querySelectorAll("[data-home-workout]").forEach((button) => { button.onclick = openHomeWorkout; });
  document.querySelectorAll("[data-exercise]").forEach((button) => {
    button.addEventListener("click", () => openWorkout(button.dataset.exercise));
  });
  document.querySelector("[data-home]").addEventListener("click", (event) => {
    event.preventDefault();
    openIntro("welcome");
  });

  function selectRoutine() {
    const saved = savedTemplate();
    $("sets").value = saved?.rounds ?? (routine.value === "single" ? 1 : 2);
    $("rest").value = saved?.rest ?? 30;
    buildTargets();
  }

  loadTemplates();
  routine.onchange = selectRoutine;
  $("add-exercise").onclick = () => {
    appendTarget("pushups", null, true);
    refreshOrder();
    targets.lastElementChild.querySelector("select").focus();
  };
  $("save-template").onclick = saveTemplate;
  $("delete-template").onclick = () => {
    const current = savedTemplate();
    if (confirm(`Delete "${current.name}" from this device?`)) {
      writeTemplates(templates.filter((item) => item !== current), "custom");
    }
  };
  exerciseSelect.onchange = buildTargets;
  tracking.onchange = updateSetup;
  viewSelect.onchange = updateSetup;
  plan.onsubmit = (event) => {
    event.preventDefault();
    startSession(tracking.value);
  };
  $("quick-manual").onclick = () => {
    if (pendingCamera) cancelStart();
    startSession("manual");
  };
  $("retry-camera").onclick = () => startSession("camera");
  $("quick-cancel").onclick = $("choose-another").onclick = () => openIntro("movements");
  $("cancel-start").onclick = cancelStart;
  $("minus").onclick = () => changeReps(-1);
  $("plus").onclick = () => changeReps(1, "left");
  $("right-leg").onclick = () => changeReps(1, "right");
  $("end-set").onclick = () => {
    if (!workout.current.timed && !workout.reps) return changeReps(workout.current.target);
    workout.endSet(performance.now());
    advanceSet();
  };
  $("extend").onclick = () => { workout.restUntil += 15000; tick(); };
  $("skip-rest").onclick = () => { workout.restUntil = null; showPhase(); };
  $("pause").onclick = () => { workout.togglePause(performance.now()); showPhase(); };
  $("resume-manual").onclick = () => {
    stopCamera();
    workout.tracking = "manual";
    workout.togglePause(performance.now());
    showPhase();
    $("pause").focus();
  };
  $("finish").onclick = finishWorkout;
  $("back-to-plan").onclick = () => quickExercise ? openPlanner() : openWorkout();
  $("history-button").onclick = showHistory;
  $("history").onkeydown = (event) => {
    if (event.key === "Escape") $("history").close();
  };
  $("clear-history").onclick = async () => {
    if (!confirm("Delete all workout history from this browser?")) return;
    try {
      await workoutHistory("clear");
      $("history-list").replaceChildren();
      if (!$("summary").hidden) $("save-status").textContent = "Workout history cleared.";
      $("history-status").textContent = "No workouts saved in this browser yet.";
      $("clear-history").hidden = true;
      if ($("history").open) $("history").querySelector("form button").focus();
    } catch (error) {
      console.error("Workout history not cleared", error);
      $("history-status").textContent = "Could not clear your workout history.";
    }
  };

  const selected = new URLSearchParams(location.search).get("exercise");
  if (selected !== null) {
    const url = new URL(location.href);
    url.searchParams.delete("exercise");
    history.replaceState(null, "", url);
    if (Object.hasOwn(EXERCISES, selected)) {
      routine.value = "single";
      exerciseSelect.value = selected;
      openWorkout();
    }
    else console.warn("Unknown exercise:", selected);
  }
})();
