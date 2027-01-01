class Workout {
  static readTemplates(raw, exercises) {
    if (raw === null) return [];
    const templates = JSON.parse(raw);
    const within = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
    const valid = (item) => item && typeof item.name === "string" && item.name.trim() &&
      within(item.rounds, 1, 20) && within(item.rest, 0, 600) &&
      Array.isArray(item.movements) && item.movements.length && item.movements.every((set) =>
        set && typeof set.exercise === "string" && Object.hasOwn(exercises, set.exercise) &&
        within(set.target, 1, exercises[set.exercise].timed ? 600 : 100));
    if (!Array.isArray(templates) || !templates.every(valid)) throw new Error("Invalid saved workout");
    return templates;
  }

  constructor(movements, rounds, restSeconds, tracking, now) {
    this.plan = Array.from({ length: rounds }, () => movements).flat();
    this.restMs = restSeconds * 1000;
    this.tracking = tracking;
    this.started = now;
    this.pausedAt = null;
    this.restUntil = null;
    this.reps = 0;
    this.legs = [];
    this.holdMs = 0;
    this.lastHoldAt = null;
    this.log = [];
  }

  get current() { return this.plan[this.log.length]; }
  get resting() { return this.restUntil !== null; }
  get paused() { return this.pausedAt !== null; }
  get active() { return !!this.current && !this.paused && !this.resting; }
  get heldSeconds() { return Math.floor(this.holdMs / 1000); }
  get left() { return this.legs.filter((side) => side === "left").length; }

  elapsed(now) {
    return (this.pausedAt ?? now) - this.started;
  }

  remaining(now) {
    return Math.max(0, Math.ceil((this.restUntil - (this.pausedAt ?? now)) / 1000));
  }

  togglePause(now) {
    this.lastHoldAt = null;
    if (!this.paused) {
      this.pausedAt = now;
      return;
    }
    const delay = now - this.pausedAt;
    this.started += delay;
    if (this.resting) this.restUntil += delay;
    this.pausedAt = null;
  }

  changeReps(delta, now, side) {
    if (!this.active || this.current.timed) return;
    if (this.current.exercise === "lunges") {
      if (delta === -1) this.legs.pop();
      else if (delta === 1 && (side === "left" || side === "right")) this.legs.push(side);
      else throw new Error("Lunges must be logged one leg at a time.");
    }
    this.reps = Math.max(0, this.reps + delta);
    if (this.current.target && this.reps >= this.current.target) this.endSet(now);
  }

  sampleHold(now, holding) {
    if (!this.active || !this.current.timed) return;
    if (holding && this.lastHoldAt !== null) {
      const gap = now - this.lastHoldAt;
      // A stalled or hidden camera cannot confirm the pose during a gap.
      if (this.tracking === "manual" || gap <= 500) this.holdMs += gap;
    }
    this.lastHoldAt = holding ? now : null;
    if (this.current.target && this.heldSeconds >= this.current.target) {
      this.holdMs = this.current.target * 1000;
      this.endSet(now);
      return true;
    }
    return false;
  }

  currentResult() {
    if (this.current?.timed) {
      return this.heldSeconds ? { ...this.current, heldSeconds: this.heldSeconds } : null;
    }
    if (!this.reps) return null;
    const result = { ...this.current, reps: this.reps };
    if (this.legs.length) {
      result.left = this.left;
      result.right = this.reps - result.left;
    }
    return result;
  }

  endSet(now) {
    const result = this.currentResult();
    if (!this.active || !result) return;
    this.log.push(result);
    this.reps = 0;
    this.legs = [];
    this.holdMs = 0;
    this.lastHoldAt = null;
    if (this.current && this.restMs) this.restUntil = now + this.restMs;
  }

  summary(now) {
    const sets = this.log.slice();
    const partial = this.currentResult();
    if (partial) sets.push(partial);
    return {
      date: Date.now(),
      seconds: Math.floor(this.elapsed(now) / 1000),
      tracking: this.tracking,
      planned: this.plan.length,
      sets,
      total: sets.reduce((sum, set) => sum + (set.reps ?? 0), 0),
      heldSeconds: sets.reduce((sum, set) => sum + (set.heldSeconds ?? 0), 0)
    };
  }
}

if (typeof module !== "undefined" && module.exports) module.exports = Workout;

function workoutHistory(action, record) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("formwise", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("workouts", { autoIncrement: true });
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const transaction = db.transaction("workouts", action === "getAll" ? "readonly" : "readwrite");
      const store = transaction.objectStore("workouts");
      const request = action === "add" ? store.add(record) : store[action]();
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
      db.close();
    };
  });
}
