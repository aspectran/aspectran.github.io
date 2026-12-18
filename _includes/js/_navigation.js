{
  // Navigation, etc.
  const nav = document.getElementById('navigation');
  if (nav) {
    const tolerance = 10;
    const getScrollTop = () => window.scrollY || document.documentElement.scrollTop;
    let lastScrollTop = getScrollTop();
    let ticking = false;
    let isNavUp = nav.classList.contains('nav-up');

    // Unlock navigation and sync reference point on user interaction
    const onUserInteraction = () => {
      if (window._navLocked) {
        window._navLocked = false;
      }
      lastScrollTop = getScrollTop();
    };
    window.addEventListener('wheel', onUserInteraction, { passive: true });
    window.addEventListener('touchstart', onUserInteraction, { passive: true });
    window.addEventListener('pointerdown', onUserInteraction, { passive: true });
    window.addEventListener('keydown', onUserInteraction);

    const handleScroll = () => {
      ticking = false;
      const scrollTop = getScrollTop();

      if (window._navLocked) {
        lastScrollTop = scrollTop;
        if (scrollTop <= 0) {
          if (isNavUp || nav.classList.contains('scrolled')) {
            nav.classList.add('no-transition');
            nav.classList.remove('nav-up', 'scrolled');
            setTimeout(() => {
              nav.classList.remove('no-transition');
            }, 50);
            isNavUp = false;
          }
        } else if (!isNavUp) {
          nav.classList.add('nav-up');
          isNavUp = true;
        }
        return;
      }

      if (nav.querySelector('.navbar-collapse.show, .navbar-collapse.collapsing')) {
        lastScrollTop = scrollTop;
        if (isNavUp) {
          nav.classList.remove('nav-up');
          isNavUp = false;
        }
        return;
      }

      const docHeight = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
      const winHeight = window.innerHeight;

      // Prevent rubber-banding / bounce at top & bottom on mobile
      if (scrollTop < 0 || scrollTop + winHeight > docHeight) {
        return;
      }

      if (scrollTop <= 0) {
        if (isNavUp || nav.classList.contains('scrolled')) {
          nav.classList.add('no-transition');
          nav.classList.remove('nav-up', 'scrolled');
          setTimeout(() => {
            nav.classList.remove('no-transition');
          }, 50);
          isNavUp = false;
        }
        lastScrollTop = scrollTop;
        return;
      }

      if (!nav.classList.contains('scrolled')) {
        nav.classList.add('scrolled');
      }

      const diff = lastScrollTop - scrollTop;

      if (Math.abs(diff) >= tolerance) {
        if (diff < 0 && scrollTop > 60) {
          // Scroll down: hide navigation
          if (!isNavUp) {
            nav.classList.add('nav-up');
            isNavUp = true;
          }
        } else if (diff > 0) {
          // Scroll up: show navigation
          if (isNavUp) {
            nav.classList.remove('nav-up');
            isNavUp = false;
          }
        }
        lastScrollTop = scrollTop;
      }
    };

    window.addEventListener('scroll', () => {
      if (!ticking) {
        window.requestAnimationFrame(handleScroll);
        ticking = true;
      }
    }, { passive: true });

    nav.querySelectorAll('ul.submenu > li > a').forEach((link) => {
      const navigate = () => {
        const href = link.getAttribute('href');
        if (href) {
          window.location = href;
        }
      };
      link.addEventListener('click', navigate);
      link.addEventListener('touchend', navigate);
    });
  }
}
