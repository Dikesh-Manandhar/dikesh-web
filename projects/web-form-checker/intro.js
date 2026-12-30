// Draws Formwise's tracking over the intro footage.
(function () {
  "use strict";

  // Output of the app's own pose model on hero-pushup.mp4, one row every 2 frames at 29fps.
  // Each row is x,y in thousandths for: shoulder, elbow, wrist, hip, knee, ankle.
  const TRACK = [
    [447,272,527,595,547,879,601,404,733,595,851,665],
    [446,270,525,593,546,882,603,406,735,593,852,671],
    [446,266,523,588,545,882,601,404,732,591,848,669],
    [441,263,521,585,544,880,600,404,725,597,842,666],
    [438,263,521,587,544,879,602,405,724,602,841,666],
    [441,268,524,591,544,883,601,412,730,605,843,664],
    [445,279,533,596,544,889,600,428,737,608,846,667],
    [449,298,550,603,546,892,605,450,746,610,850,671],
    [450,326,573,609,550,887,611,474,753,619,854,671],
    [448,363,589,616,552,881,610,506,750,634,851,673],
    [445,422,598,631,550,887,607,556,741,654,843,677],
    [443,481,604,647,546,897,605,604,732,670,840,670],
    [441,533,606,665,543,902,610,641,733,687,839,663],
    [437,588,603,680,539,899,615,680,741,714,846,672],
    [426,627,601,676,537,891,604,707,740,731,851,676],
    [416,652,599,664,535,891,584,722,736,734,851,672],
    [408,671,595,658,535,894,578,727,738,737,856,670],
    [406,683,593,656,536,892,586,715,745,738,859,666],
    [412,690,595,656,537,893,595,704,750,734,860,662],
    [414,696,599,656,540,895,600,706,754,727,858,666],
    [410,697,598,650,544,892,595,703,754,725,855,666],
    [403,692,597,644,543,888,587,691,753,725,856,656],
    [402,688,598,639,547,882,585,684,755,720,858,650],
    [404,690,598,626,555,880,587,686,755,716,861,655],
    [403,699,598,618,556,883,592,696,751,719,860,661],
    [402,712,600,618,554,884,591,704,749,721,857,663],
    [403,717,606,619,553,888,591,707,756,724,861,666],
    [405,717,607,621,551,893,597,708,762,727,864,669],
    [407,715,608,627,552,896,606,710,764,729,866,670],
    [410,708,611,634,553,899,610,713,765,729,870,671],
    [415,690,613,648,548,906,610,707,761,729,869,670],
    [424,669,609,684,521,913,613,689,758,732,867,670],
    [432,645,609,710,503,920,618,672,760,731,865,673],
    [437,606,619,694,521,921,619,651,756,716,857,669],
    [443,564,625,677,534,911,622,624,750,698,848,663],
    [452,529,622,681,538,903,629,599,753,684,849,662],
    [456,489,613,684,549,898,636,575,753,670,851,665],
    [450,433,597,668,554,891,636,545,741,652,842,669],
    [443,356,570,636,554,887,629,502,738,629,840,667],
    [444,293,542,609,551,885,627,472,749,616,853,660],
    [450,264,529,595,548,885,635,470,752,608,856,655],
    [458,264,528,597,546,888,644,478,751,599,852,651],
    [468,282,534,610,544,893,648,486,759,601,858,656],
    [470,290,541,612,544,892,646,489,764,606,863,660],
    [468,286,543,604,546,888,641,486,759,606,857,654],
    [468,288,543,605,546,888,638,486,753,606,851,650],
    [470,295,544,611,546,889,639,490,752,605,854,655],
    [471,300,545,613,549,892,642,494,754,604,861,657]
  ];
  const SAMPLES_PER_SECOND = 14.5;

  const video = document.getElementById("hero-video");
  const canvas = document.getElementById("hero-track");
  const ctx = canvas.getContext("2d");
  const toggle = document.getElementById("hero-toggle");
  const angleLabel = document.getElementById("hero-angle");
  const repsLabel = document.getElementById("hero-reps");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let pausedByUser = reduceMotion;
  let reps = 0;
  let wentDown = false;

  function jointsAt(time) {
    const position = Math.min(time * SAMPLES_PER_SECOND, TRACK.length - 1);
    const from = TRACK[Math.floor(position)];
    const to = TRACK[Math.ceil(position)];
    const mix = position % 1;
    const joints = [];
    for (let i = 0; i < from.length; i += 2) {
      joints.push({
        x: (from[i] + (to[i] - from[i]) * mix) / 1000 * canvas.width,
        y: (from[i + 1] + (to[i + 1] - from[i + 1]) * mix) / 1000 * canvas.height
      });
    }
    return joints;
  }

  function elbowAngle([shoulder, elbow, wrist]) {
    const a = Math.atan2(shoulder.y - elbow.y, shoulder.x - elbow.x);
    const b = Math.atan2(wrist.y - elbow.y, wrist.x - elbow.x);
    const degrees = Math.abs(a - b) * 180 / Math.PI;
    return Math.round(degrees > 180 ? 360 - degrees : degrees);
  }

  function line(points) {
    ctx.beginPath();
    points.forEach((point, i) => (i ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y)));
    ctx.stroke();
  }

  function draw() {
    const joints = jointsAt(video.currentTime);
    const [shoulder, elbow, wrist, hip, knee, ankle] = joints;
    const angle = elbowAngle(joints);

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.lineWidth = 5;
    ctx.strokeStyle = "#fff";
    line([shoulder, hip, knee, ankle]);
    ctx.lineWidth = 9;
    ctx.strokeStyle = "#ff4b1f";
    line([shoulder, elbow, wrist]);
    joints.forEach((joint, i) => {
      ctx.beginPath();
      ctx.arc(joint.x, joint.y, i < 3 ? 12 : 8, 0, Math.PI * 2);
      ctx.fillStyle = i < 3 ? "#ff4b1f" : "#fff";
      ctx.fill();
    });

    if (angle < 90) wentDown = true;
    if (wentDown && angle > 155) {
      wentDown = false;
      reps += 1;
      repsLabel.textContent = String(reps);
    }
    angleLabel.textContent = angle + "°";
  }

  function loop() {
    draw();
    if (!video.paused) requestAnimationFrame(loop);
  }

  function setLabel() {
    toggle.textContent = video.paused ? "Play video" : "Pause video";
  }

  function play() {
    video.play().catch(setLabel);
  }

  video.addEventListener("play", () => { setLabel(); loop(); });
  video.addEventListener("pause", setLabel);
  toggle.addEventListener("click", () => {
    pausedByUser = !video.paused;
    if (pausedByUser) video.pause();
    else play();
  });

  // Also fires when the intro is hidden behind the workout screen.
  new IntersectionObserver((entries) => {
    if (!entries[entries.length - 1].isIntersecting) video.pause();
    else if (!pausedByUser) play();
  }).observe(video);

  // Browsers cancel play() in background tabs, so try again once the tab is seen.
  document.addEventListener("visibilitychange", () => {
    const introVisible = video.offsetParent !== null;
    if (!document.hidden && introVisible && !pausedByUser) play();
  });

  draw();
})();
