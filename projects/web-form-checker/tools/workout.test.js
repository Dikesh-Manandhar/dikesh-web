const test = require("node:test");
const assert = require("node:assert/strict");
const Workout = require("../workout.js");
const { observeMovement } = require("../script.js");

function plankPose(hipY, kneeY, ankleY, mirrored = false) {
  const landmarks = [];
  for (const [index, x, y] of [[11, 0, 0], [13, 0, 60], [23, 100, hipY], [25, 180, kneeY], [27, 250, ankleY]]) {
    landmarks[index + (mirrored ? 1 : 0)] = { x: (mirrored ? 285 - x : 35 + x) / 320, y: (60 + y) / 200 };
  }
  return observeMovement("planks", landmarks, 320, 200);
}

test("raising only the chest or resting on the knees does not start a plank", () => {
  assert.equal(plankPose(42, 48, 35).holding, false);
  assert.equal(plankPose(19, 50, 48).holding, false);
});

test("a lifted plank counts facing either way, even with a sloped camera view", () => {
  assert.equal(plankPose(16, 29, 40).holding, true);
  assert.equal(plankPose(16, 29, 40, true).holding, true);
});

test("saved plans preserve repeated exercises, different targets, rounds and zero rest", () => {
  const exercises = { squats: {}, planks: { timed: true } };
  const movements = [
    { exercise: "squats", target: 10 }, { exercise: "planks", target: 120 }, { exercise: "squats", target: 5 }
  ];
  const [saved] = Workout.readTemplates(JSON.stringify([{ name: "Home", movements, rounds: 2, rest: 0 }]), exercises);
  const workout = new Workout(saved.movements, saved.rounds, saved.rest, "manual", 0);
  assert.deepEqual(workout.plan, [...movements, ...movements]);
  assert.equal(workout.restMs, 0);
});

test("invalid saved targets and unknown exercises cannot become workout controls", () => {
  for (const [exercise, target] of [["squats", 101], ["planks", 601], ["constructor", 5], ["planks", null]]) {
    const raw = JSON.stringify([{ name: "Home", rounds: 1, rest: 0, movements: [{ exercise, target }] }]);
    assert.throws(() => Workout.readTemplates(raw, { squats: {}, planks: { timed: true } }), /Invalid saved workout/);
  }
});

test("camera holds exclude lost poses, stalled frames and paused time", () => {
  const workout = new Workout([{ exercise: "planks", timed: true, target: 1 }], 1, 0, "camera", 0);
  workout.sampleHold(100, true);
  workout.sampleHold(400, true);
  workout.sampleHold(500, false);
  workout.sampleHold(1500, true);
  workout.sampleHold(2500, true);
  workout.togglePause(2600);
  workout.sampleHold(2700, true);
  workout.togglePause(3200);
  workout.sampleHold(3300, true);
  assert.equal(workout.holdMs, 300);
  workout.sampleHold(3700, true);
  assert.equal(workout.sampleHold(4100, true), true);
  assert.equal(workout.summary(4100).heldSeconds, 1);
  assert.equal(workout.current, undefined);
});

test("lunge corrections undo the last side and never mix holds into rep totals", () => {
  const workout = new Workout([
    { exercise: "lunges", target: 2 },
    { exercise: "wallsits", timed: true, target: null }
  ], 1, 0, "manual", 0);
  workout.changeReps(1, 500, "left");
  workout.changeReps(-1, 600);
  workout.changeReps(1, 1200, "right");
  workout.changeReps(1, 2000, "left");
  workout.sampleHold(2000, true);
  workout.sampleHold(5500, true);
  const record = workout.summary(5500);
  assert.equal(record.total, 2);
  assert.equal(record.sets[0].left, 1);
  assert.equal(record.sets[0].right, 1);
  assert.equal(record.heldSeconds, 3);
  assert.equal(record.sets[1].heldSeconds, 3);
});

test("manual holds auto-advance once, discard overshoot and ignore rest time", () => {
  const workout = new Workout([{ exercise: "planks", timed: true, target: 2 }], 2, 30, "manual", 0);
  workout.sampleHold(0, true);
  workout.sampleHold(3500, true);
  workout.sampleHold(5000, true);
  assert.equal(workout.remaining(5500), 28);
  assert.equal(workout.summary(5500).heldSeconds, 2);
  assert.equal(workout.heldSeconds, 0);
});
