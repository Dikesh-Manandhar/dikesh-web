(function() {
  "use strict";

  /**
   * Header toggle
   */
  const headerToggleBtn = document.querySelector('.header-toggle');

  function headerToggle() {
    document.querySelector('#header').classList.toggle('header-show');
    headerToggleBtn.classList.toggle('bi-list');
    headerToggleBtn.classList.toggle('bi-x');
  }
  headerToggleBtn.addEventListener('click', headerToggle);

  /**
   * Hide mobile nav on same-page/hash links
   */
  document.querySelectorAll('#navmenu a').forEach(navmenu => {
    navmenu.addEventListener('click', () => {
      if (document.querySelector('.header-show')) {
        headerToggle();
      }
    });

  });

  /**
   * Toggle mobile nav dropdowns
   */
  document.querySelectorAll('.navmenu .toggle-dropdown').forEach(navmenu => {
    navmenu.addEventListener('click', function(e) {
      e.preventDefault();
      this.parentNode.classList.toggle('active');
      this.parentNode.nextElementSibling.classList.toggle('dropdown-active');
      e.stopImmediatePropagation();
    });
  });

  /**
   * Preloader
   */
  const preloader = document.querySelector('#preloader');
  if (preloader) {
    window.addEventListener('load', () => {
      preloader.remove();
    });
  }

  /**
   * Scroll top button
   */
  let scrollTop = document.querySelector('.scroll-top');

  function toggleScrollTop() {
    if (scrollTop) {
      window.scrollY > 100 ? scrollTop.classList.add('active') : scrollTop.classList.remove('active');
    }
  }
  scrollTop.addEventListener('click', (e) => {
    e.preventDefault();
    window.scrollTo({
      top: 0,
      behavior: 'smooth'
    });
  });

  window.addEventListener('load', toggleScrollTop);
  document.addEventListener('scroll', toggleScrollTop);

  /**
   * Animation on scroll function and init
   */
  function aosInit() {
    AOS.init({
      duration: 600,
      easing: 'ease-in-out',
      once: true,
      mirror: false
    });
  }
  window.addEventListener('load', aosInit);

  /**
   * Init typed.js
   */
  const selectTyped = document.querySelector('.typed');
  if (selectTyped) {
    let typed_strings = selectTyped.getAttribute('data-typed-items');
    typed_strings = typed_strings.split(',');
    new Typed('.typed', {
      strings: typed_strings,
      loop: true,
      typeSpeed: 100,
      backSpeed: 50,
      backDelay: 2000
    });
  }

  /**
   * Initiate Pure Counter
   */
  new PureCounter();

  /**
   * Skills sphere: skill tiles on a globe that spins, can be dragged,
   * and turns to face whichever category is chosen
   */
  const skillsSphere = document.querySelector('[data-skills-sphere]');
  if (skillsSphere) {
    const view = skillsSphere.querySelector('.skills-sphere-view');
    const stage = skillsSphere.querySelector('[data-skill-stage]');
    const scene = skillsSphere.querySelector('[data-skill-scene]');
    const groups = Array.from(scene.querySelectorAll('[data-category]'));
    const tiles = Array.from(scene.querySelectorAll('li'));
    const categoryButtons = Array.from(skillsSphere.querySelectorAll('[data-skill-category]'));
    const controls = skillsSphere.querySelector('[data-skill-controls]');
    const spinButton = skillsSphere.querySelector('[data-skill-spin]');
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const ROW_LATITUDES = [57, 38, 19, 0, -19, -38, -57];
    const MAX_TILE_WIDTH = 0.6; // as a share of the radius
    const SPIN_SPEED = 6; // degrees per second
    const REST_TILT = -3;
    const MAX_TILT = 35;
    const TURN_TIME = 900;
    const toRadians = Math.PI / 180;

    let radius = 250;
    let yaw = 0;
    let tilt = REST_TILT;
    let velocity = 0;
    let turn = null;
    let drag = null;
    let wantsSpin = !reduceMotion;
    let spinning = wantsSpin;
    let hovering = false;
    let visible = false;
    let frameRequest = null;
    let lastFrame = 0;

    // Rows nearer the poles are shorter, so they get fewer tiles.
    function tilesPerRow(total) {
      const lengths = ROW_LATITUDES.map((latitude) => Math.cos(latitude * toRadians));
      const fullLength = lengths.reduce((sum, length) => sum + length, 0);
      const shares = lengths.map((length) => total * length / fullLength);
      const counts = shares.map(Math.floor);
      const rowsByRemainder = shares.map((share, row) => row).sort((a, b) => shares[b] % 1 - shares[a] % 1);
      let placed = counts.reduce((sum, count) => sum + count, 0);
      for (let i = 0; placed < total; i++, placed++) {
        counts[rowsByRemainder[i % counts.length]] += 1;
      }
      return counts;
    }

    const counts = tilesPerRow(tiles.length);
    const slots = [];
    counts.forEach((count, row) => {
      for (let i = 0; i < count; i++) {
        // Alternate rows are offset so the tiles interlock like bricks.
        slots.push({ latitude: ROW_LATITUDES[row], longitude: (i + row % 2 / 2) * 360 / count });
      }
    });
    // Tiles are in category order in the page, so this gives each category its own side of the sphere.
    slots.sort((a, b) => a.longitude - b.longitude);

    const tightestSpacing = Math.min(...counts.map((count, row) => (
      count ? 2 * Math.PI * Math.cos(ROW_LATITUDES[row] * toRadians) / count : Infinity
    )));
    scene.style.setProperty('--tile-width', Math.min(MAX_TILE_WIDTH, tightestSpacing * 0.88).toFixed(3));

    const categoryLongitude = {};
    groups.forEach((group) => {
      let x = 0;
      let z = 0;
      group.querySelectorAll('li').forEach((tile) => {
        const { latitude, longitude } = slots[tiles.indexOf(tile)];
        tile.style.transform = `rotateY(${longitude}deg) rotateX(${latitude}deg) translateZ(var(--r))`;
        x += Math.sin(longitude * toRadians);
        z += Math.cos(longitude * toRadians);
      });
      // The average direction of a category's tiles is the side of the sphere to face.
      categoryLongitude[group.dataset.category] = Math.atan2(x, z) / toRadians;
    });

    categoryButtons.forEach((button) => {
      const group = groups.find((item) => item.dataset.category === button.dataset.skillCategory);
      button.querySelector('[data-skill-count]').textContent = (group || scene).querySelectorAll('li').length;
      // Angled tiles are hard to read, so each category also lists its skills as text.
      const names = button.querySelector('[data-skill-names]');
      if (names) {
        names.textContent = Array.from(group.querySelectorAll('.skill-tile'), (tile) => tile.textContent).join(', ');
      }
    });

    function resize() {
      radius = Math.max(170, Math.min(view.clientWidth * 0.58, 310));
      stage.style.setProperty('--r', `${radius}px`);
    }

    function render() {
      // Pushing the sphere back by its radius keeps the nearest tile at its true size, so its text stays sharp.
      scene.style.transform = `translateZ(calc(var(--r) * -1)) rotateX(${tilt.toFixed(2)}deg) rotateY(${yaw.toFixed(2)}deg)`;
    }

    function isMoving() {
      return visible && (turn || drag || Math.abs(velocity) > 2 || (spinning && !hovering));
    }

    function frame(now) {
      const elapsed = Math.min((now - lastFrame) / 1000, 0.05);
      lastFrame = now;

      if (turn) {
        const progress = Math.min(Math.max((now - turn.start) / TURN_TIME, 0), 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        yaw = turn.fromYaw + turn.byYaw * eased;
        tilt = turn.fromTilt + turn.byTilt * eased;
        if (progress === 1) turn = null;
      } else if (!drag) {
        if (Math.abs(velocity) > 2) {
          yaw += velocity * elapsed;
          velocity *= Math.pow(0.04, elapsed); // coast to a stop after a flick
        } else if (spinning && !hovering) {
          yaw += SPIN_SPEED * elapsed;
        }
      }

      render();
      frameRequest = isMoving() ? window.requestAnimationFrame(frame) : null;
    }

    function wake() {
      if (frameRequest === null && isMoving()) {
        lastFrame = performance.now();
        frameRequest = window.requestAnimationFrame(frame);
      }
    }

    function setSpinning(on) {
      spinning = on;
      spinButton.textContent = on ? 'Pause rotation' : 'Start rotation';
      wake();
    }

    function turnTo(targetYaw) {
      const byYaw = ((targetYaw - yaw) % 360 + 540) % 360 - 180; // the shorter way round
      velocity = 0;
      if (reduceMotion) {
        yaw += byYaw;
        tilt = REST_TILT;
        render();
        return;
      }
      turn = { start: performance.now(), fromYaw: yaw, byYaw, fromTilt: tilt, byTilt: REST_TILT - tilt };
      wake();
    }

    function selectCategory(category) {
      categoryButtons.forEach((button) => {
        const isActive = button.dataset.skillCategory === category;
        button.classList.toggle('is-active', isActive);
        button.setAttribute('aria-pressed', String(isActive));
      });
      groups.forEach((group) => group.classList.toggle('is-active', group.dataset.category === category));
      scene.classList.toggle('has-active', category !== 'all');

      if (category === 'all') {
        setSpinning(wantsSpin);
      } else {
        setSpinning(false);
        turnTo(-categoryLongitude[category]);
      }
    }

    categoryButtons.forEach((button) => {
      button.addEventListener('click', () => selectCategory(button.dataset.skillCategory));
    });

    spinButton.addEventListener('click', () => {
      wantsSpin = !spinning;
      setSpinning(wantsSpin);
    });

    stage.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      drag = { x: event.clientX, y: event.clientY, time: event.timeStamp };
      turn = null;
      velocity = 0;
      stage.setPointerCapture(event.pointerId);
      stage.classList.add('is-dragging');
      wake();
    });

    stage.addEventListener('pointermove', (event) => {
      if (!drag) return;
      const degreesPerPixel = 1 / (radius * toRadians); // the surface follows the pointer
      const turned = (event.clientX - drag.x) * degreesPerPixel;
      const seconds = Math.max((event.timeStamp - drag.time) / 1000, 0.001);
      yaw += turned;
      tilt = Math.max(-MAX_TILT, Math.min(tilt - (event.clientY - drag.y) * degreesPerPixel, MAX_TILT));
      velocity = Math.max(-720, Math.min(0.6 * velocity + 0.4 * turned / seconds, 720));
      drag = { x: event.clientX, y: event.clientY, time: event.timeStamp };
    });

    function endDrag(event) {
      if (!drag) return;
      const heldStill = event.timeStamp - drag.time > 80;
      if (heldStill || reduceMotion) velocity = 0;
      drag = null;
      stage.classList.remove('is-dragging');
      wake();
    }
    stage.addEventListener('pointerup', endDrag);
    stage.addEventListener('pointercancel', endDrag);

    // Hold still under the mouse so the tiles can be read.
    stage.addEventListener('pointerenter', (event) => {
      if (event.pointerType === 'mouse') hovering = true;
    });
    stage.addEventListener('pointerleave', () => {
      hovering = false;
      wake();
    });

    new ResizeObserver(resize).observe(view);
    new IntersectionObserver((entries) => {
      visible = entries[entries.length - 1].isIntersecting;
      wake();
    }).observe(stage);

    resize();
    render();
    stage.classList.add('is-ready');
    controls.hidden = false;
    skillsSphere.querySelector('[data-skill-menu]').hidden = false;
    scene.setAttribute('aria-hidden', 'true'); // the menu now carries the same names for screen readers
    setSpinning(spinning);
  }

  /**
   * Initiate glightbox
   */
  const glightbox = GLightbox({
    selector: '.glightbox'
  });

  /**
   * Init isotope layout and filters
   */
  document.querySelectorAll('.isotope-layout').forEach(function(isotopeItem) {
    let layout = isotopeItem.getAttribute('data-layout') ?? 'masonry';
    let filter = isotopeItem.getAttribute('data-default-filter') ?? '*';
    let sort = isotopeItem.getAttribute('data-sort') ?? 'original-order';

    let initIsotope;
    imagesLoaded(isotopeItem.querySelector('.isotope-container'), function() {
      initIsotope = new Isotope(isotopeItem.querySelector('.isotope-container'), {
        itemSelector: '.isotope-item',
        layoutMode: layout,
        filter: filter,
        sortBy: sort
      });
      // Force layout recalculation to ensure proper page flow
      setTimeout(() => {
        initIsotope.layout();
      }, 100);
    });

    isotopeItem.querySelectorAll('.isotope-filters li').forEach(function(filters) {
      filters.addEventListener('click', function() {
        isotopeItem.querySelector('.isotope-filters .filter-active').classList.remove('filter-active');
        this.classList.add('filter-active');
        initIsotope.arrange({
          filter: this.getAttribute('data-filter')
        });
        if (typeof aosInit === 'function') {
          aosInit();
        }
      }, false);
    });

  });

  /**
   * Init swiper sliders
   */
  function initSwiper() {
    document.querySelectorAll(".init-swiper").forEach(function(swiperElement) {
      let config = JSON.parse(
        swiperElement.querySelector(".swiper-config").innerHTML.trim()
      );

      if (swiperElement.classList.contains("swiper-tab")) {
        initSwiperWithCustomPagination(swiperElement, config);
      } else {
        new Swiper(swiperElement, config);
      }
    });
  }

  window.addEventListener("load", initSwiper);

  /**   * Force layout refresh for in-app browsers after load.
   */
  window.addEventListener('load', () => {
    setTimeout(() => {
      document.querySelectorAll('.isotope-layout').forEach((isotopeItem) => {
        const container = isotopeItem.querySelector('.isotope-container');
        if (!container || typeof Isotope === 'undefined') return;
        let iso = Isotope.data(container);
        if (!iso) {
          const layout = isotopeItem.getAttribute('data-layout') ?? 'masonry';
          const filter = isotopeItem.getAttribute('data-default-filter') ?? '*';
          const sort = isotopeItem.getAttribute('data-sort') ?? 'original-order';
          iso = new Isotope(container, {
            itemSelector: '.isotope-item',
            layoutMode: layout,
            filter: filter,
            sortBy: sort
          });
        }
        iso.layout();
      });

      if (typeof AOS !== 'undefined') {
        if (typeof AOS.refreshHard === 'function') {
          AOS.refreshHard();
        } else if (typeof AOS.refresh === 'function') {
          AOS.refresh();
        }
      }
    }, 600);
  });

  /**   * Correct scrolling position upon page load for URLs containing hash links.
   */
  window.addEventListener('load', function(e) {
    if (window.location.hash) {
      if (document.querySelector(window.location.hash)) {
        setTimeout(() => {
          let section = document.querySelector(window.location.hash);
          let scrollMarginTop = getComputedStyle(section).scrollMarginTop;
          window.scrollTo({
            top: section.offsetTop - parseInt(scrollMarginTop),
            behavior: 'smooth'
          });
        }, 100);
      }
    }
  });

  /**
   * Navmenu Scrollspy
   */
  let navmenulinks = document.querySelectorAll('.navmenu a');

  function navmenuScrollspy() {
    navmenulinks.forEach(navmenulink => {
      if (!navmenulink.hash) return;
      let section = document.querySelector(navmenulink.hash);
      if (!section) return;
      let position = window.scrollY + 200;
      if (position >= section.offsetTop && position <= (section.offsetTop + section.offsetHeight)) {
        document.querySelectorAll('.navmenu a.active').forEach(link => link.classList.remove('active'));
        navmenulink.classList.add('active');
      } else {
        navmenulink.classList.remove('active');
      }
    })
  }
  window.addEventListener('load', navmenuScrollspy);
  document.addEventListener('scroll', navmenuScrollspy);

  // window.addEventListener('load', function() {
  //   // Certificates auto-filter rotation - DISABLED
  //   const certSection = document.querySelector('#certificates');
  //   if (!certSection) return;
  //   const filterButtons = certSection.querySelectorAll('.portfolio-filters li');
  //   const isoContainer = certSection.querySelector('.isotope-container');
  //   if (!filterButtons.length || !isoContainer || typeof Isotope === 'undefined') return;
  //   const iso = Isotope.data(isoContainer);
  //   const filters = [
  //     '.filter-featured',
  //     '.filter-code',
  //     '.filter-debate',
  //     '.filter-volunteering',
  //     '.filter-sports'
  //   ];
  //   let current = 0;
  //
  //   setInterval(() => {
  //     isoContainer.classList.add('isotope-fading');
  //     setTimeout(() => {
  //       filterButtons.forEach(btn => btn.classList.remove('filter-active'));
  //       filterButtons[current].classList.add('filter-active');
  //       iso.arrange({ filter: filters[current] });
  //       setTimeout(() => {
  //         isoContainer.classList.remove('isotope-fading');
  //       }, 500);
  //       current = (current + 1) % filters.length;
  //     }, 250);
  //   }, 4000);
  // });

})();