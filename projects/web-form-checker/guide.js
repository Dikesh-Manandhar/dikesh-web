window.FormwiseGuide = (function () {
  "use strict";

  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const guideButton = document.getElementById("guide-art");
  const demoVideo = document.getElementById("demo-video");
  const guideVideo = guideButton.querySelector("video");
  const demonstration = player(demoVideo, document.getElementById("demo-toggle"), document.getElementById("demo-error"));
  const guide = player(guideVideo, guideButton, document.getElementById("guide-error"));

  // Pausing a workout stops tracking, not the demonstrations. Each player has its own controls.
  function player(video, button, errorMessage) {
    let paused = motion.matches;
    let visible = false;
    let enabled = false;
    let label;
    video.muted = true;

    function updateLabel() {
      const action = !errorMessage.hidden ? "Retry" : video.paused ? "Play" : "Pause";
      if (button === guideButton) {
        button.classList.toggle("is-playing", !video.paused);
        button.setAttribute("aria-label", `${action} ${label} guide`);
      } else {
        button.textContent = `${action} video`;
      }
    }

    function update() {
      if (!enabled || !visible || paused || !errorMessage.hidden) {
        video.pause();
      } else if (video.paused) {
        video.play().catch((error) => {
          if (error.name === "AbortError") return;
          if (error.name === "NotAllowedError") paused = true;
          else {
            console.warn("Exercise video unavailable", error);
            errorMessage.hidden = false;
          }
          updateLabel();
        });
      }
      if (enabled) updateLabel();
    }

    button.onclick = () => {
      paused = !video.paused;
      errorMessage.hidden = true;
      if (video.error) video.load();
      update();
    };
    video.onerror = () => {
      if (!enabled) return;
      errorMessage.hidden = false;
      updateLabel();
    };
    video.onplaying = () => {
      errorMessage.hidden = true;
      updateLabel();
    };
    video.onpause = updateLabel;
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) update();
    });
    motion.addEventListener("change", () => { paused = motion.matches; update(); });
    new IntersectionObserver((entries) => {
      visible = entries[entries.length - 1].isIntersecting;
      update();
    }).observe(video);

    return {
      show(stem, name) {
        label = name.toLowerCase();
        enabled = true;
        const src = `assets/${stem}.mp4`;
        if (video.getAttribute("src") !== src) {
          errorMessage.hidden = true;
          video.poster = stem === "hero-pushup" ? "assets/hero-poster.webp" : `assets/${stem}.webp`;
          video.src = src;
        }
        update();
      },
      hide() {
        enabled = false;
        errorMessage.hidden = true;
        video.pause();
      }
    };
  }

  function show(key, name, liveCamera) {
    const landscape = ["pushups", "planks", "bridges"].includes(key);
    guideVideo.width = landscape ? 640 : 480;
    guideVideo.height = landscape ? 400 : 480;
    guide.show(`guide-${key}`, name);
    if (liveCamera) {
      demonstration.hide();
    } else {
      const real = ["squats", "lunges", "pullups", "jacks"].includes(key);
      const stem = key === "pushups" ? "hero-pushup" : `${real ? "demo" : "guide"}-${key}`;
      demoVideo.setAttribute("aria-label", `${name} demonstration`);
      demonstration.show(stem, name);
    }
  }

  function hide() {
    guide.hide();
    demonstration.hide();
  }

  return { show, hide };
})();
