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
   * Interactive skills network
   */
  const skillsNetwork = document.querySelector('[data-skills-network]');
  if (skillsNetwork) {
    const visual = skillsNetwork.querySelector('[data-skill-visual]');
    const svg = skillsNetwork.querySelector('.skill-network-lines');
    const hubLabel = skillsNetwork.querySelector('[data-skill-hub-label]');
    const categoryButtons = skillsNetwork.querySelectorAll('[data-skill-category]');
    const skillNodes = skillsNetwork.querySelectorAll('[data-skill-node]');
    const svgNamespace = 'http://www.w3.org/2000/svg';

    function drawSkillConnections() {
      const visualRect = visual.getBoundingClientRect();
      const hub = skillsNetwork.querySelector('.skill-network-hub');
      if (!visualRect.width || !hub) return;

      const hubRect = hub.getBoundingClientRect();
      svg.setAttribute('viewBox', `0 0 ${visualRect.width} ${visualRect.height}`);
      svg.replaceChildren();

      skillNodes.forEach((node) => {
        if (node.closest('li').hidden) return;

        const nodeRect = node.getBoundingClientRect();
        const connection = document.createElementNS(svgNamespace, 'line');
        connection.setAttribute('x1', String(hubRect.left + hubRect.width / 2 - visualRect.left));
        connection.setAttribute('y1', String(hubRect.top + hubRect.height / 2 - visualRect.top));
        connection.setAttribute('x2', String(nodeRect.left + nodeRect.width / 2 - visualRect.left));
        connection.setAttribute('y2', String(nodeRect.top + nodeRect.height / 2 - visualRect.top));
        connection.setAttribute('class', 'skill-network-edge');
        connection.dataset.skillName = node.dataset.skillName;
        if (node.getAttribute('aria-pressed') === 'true') {
          connection.classList.add('is-selected');
        }
        svg.append(connection);
      });
    }

    function scheduleConnectionUpdate() {
      window.requestAnimationFrame(drawSkillConnections);
    }

    categoryButtons.forEach((button) => {
      button.addEventListener('click', () => {
        const category = button.dataset.skillCategory;
        categoryButtons.forEach((categoryButton) => {
          const isActive = categoryButton === button;
          categoryButton.classList.toggle('is-active', isActive);
          categoryButton.setAttribute('aria-pressed', String(isActive));
        });

        skillNodes.forEach((node) => {
          const isVisible = node.dataset.category === category;
          node.closest('li').hidden = !isVisible;
          node.setAttribute('aria-pressed', 'false');
        });

        hubLabel.textContent = button.textContent.trim();
        scheduleConnectionUpdate();
      });
    });

    skillNodes.forEach((node) => {
      node.addEventListener('click', () => {
        const isSelected = node.getAttribute('aria-pressed') === 'true';
        skillNodes.forEach((skillNode) => {
          skillNode.setAttribute('aria-pressed', String(skillNode === node && !isSelected));
        });
        scheduleConnectionUpdate();
      });
    });

    if ('ResizeObserver' in window) {
      new ResizeObserver(scheduleConnectionUpdate).observe(visual);
    } else {
      window.addEventListener('resize', scheduleConnectionUpdate);
    }

    scheduleConnectionUpdate();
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