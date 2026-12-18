{
  if (document.documentElement.dataset.autoLang) {
    const langCode = getPreferredLangCode();
    console.log('auto-lang:', langCode);
    document.querySelectorAll('body .auto-lang.' + langCode).forEach((el) => {
      el.classList.remove('auto-lang');
    });
  }

  /* To apply Bootstrap table styles to tables created using Markdown in Jekyll */
  document.querySelectorAll('article table').forEach((table) => {
    table.classList.add('table', 'table-striped', 'table-bordered');
    if (table.parentElement && !table.parentElement.classList.contains('table-responsive')) {
      const wrapper = document.createElement('div');
      wrapper.className = 'table-responsive';
      table.parentNode.insertBefore(wrapper, table);
      wrapper.appendChild(table);
    }
  });

  // Theme logic
  const getStoredTheme = () => localStorage.getItem('theme');
  const setStoredTheme = (theme) => localStorage.setItem('theme', theme);
  const getPreferredTheme = () => {
    const storedTheme = getStoredTheme();
    if (storedTheme) {
      return storedTheme;
    }
    return 'auto';
  };
  const setTheme = (theme) => {
    const newTheme = theme === 'auto'
      ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
      : theme;
    document.documentElement.setAttribute('data-bs-theme', newTheme);
  };
  const showActiveTheme = (theme) => {
    const themeTogglers = document.querySelectorAll('.theme-toggler');
    if (!themeTogglers.length) {
      return;
    }
    themeTogglers.forEach((themeToggler) => {
      themeToggler.querySelectorAll('.dropdown-item.active').forEach((el) => {
        el.classList.remove('active');
      });
      themeToggler.querySelectorAll('.dropdown-item .bi-check2').forEach((el) => {
        el.classList.add('d-none');
      });
      const activeItem = themeToggler.querySelector('[data-bs-theme-value="' + theme + '"]');
      if (!activeItem) {
        return;
      }
      activeItem.classList.add('active');
      const checkIcon = activeItem.querySelector('.bi-check2');
      if (checkIcon) {
        checkIcon.classList.remove('d-none');
      }
      const firstIcon = activeItem.querySelector('.bi');
      const iconMatch = firstIcon ? firstIcon.className.match(/bi-[^\s]+/) : null;
      const activeIcon = themeToggler.querySelector('.theme-icon-active');
      if (iconMatch && activeIcon) {
        activeIcon.className = 'bi theme-icon-active ' + iconMatch[0];
      }
    });
  };
  showActiveTheme(getPreferredTheme());
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    const storedTheme = getStoredTheme();
    if (storedTheme === 'auto' || !storedTheme) {
      setTheme('auto');
    }
  });
  document.querySelectorAll('.theme-toggler [data-bs-theme-value]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const theme = btn.dataset.bsThemeValue;
      setStoredTheme(theme);
      setTheme(theme);
      showActiveTheme(theme);
    });
  });

  // Language click handler on footer
  document.querySelectorAll('.lang-switcher a[lang]').forEach((link) => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const langCode = link.getAttribute('lang');
      if (langCode) {
        setPreferredLangCodeToLocalStorage(langCode);
      }
      const href = link.getAttribute('href');
      if (href) {
        window.location.href = href;
      }
    });
  });

  /* google search */
  {% capture google_search_site %}{{ site.official_url }}{% endcapture %}
  document.querySelectorAll('form[name="google_quick_search"]').forEach((form) => {
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      window.open('https://www.google.com/search?q=' + encodeURIComponent(form.keyword.value) + '+site:{{ google_search_site | cgi_escape }}');
    });
  });

  // External links
  document.querySelectorAll('a[href]').forEach((anchor) => {
    const href = anchor.getAttribute('href');
    if (href
        && !href.startsWith('javascript:')
        && !href.startsWith('mailto:')
        && (anchor.protocol === 'http:' || anchor.protocol === 'https:')
        && anchor.hostname !== location.hostname) {
      anchor.classList.add('external');
    }
  });
  document.querySelectorAll('.external').forEach((el) => {
    el.setAttribute('target', '_blank');
  });

  // Image zoom (lightbox) logic
  document.querySelectorAll('img.zoomable').forEach((img) => {
    img.addEventListener('click', () => {
      const overlay = document.createElement('div');
      overlay.id = 'image-zoom-overlay';
      Object.assign(overlay.style, {
        position: 'fixed',
        top: '0',
        left: '0',
        width: '100%',
        height: '100%',
        backgroundColor: 'rgba(0,0,0,0.9)',
        zIndex: '9999',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: 'zoom-out',
        opacity: '0',
        transition: 'opacity 200ms ease'
      });

      const zoomedImg = document.createElement('img');
      zoomedImg.src = img.getAttribute('src') || '';
      if (img.hasAttribute('alt')) {
        zoomedImg.alt = img.getAttribute('alt');
      }
      Object.assign(zoomedImg.style, {
        maxWidth: '95%',
        maxHeight: '95%',
        boxShadow: '0 0 20px rgba(0,0,0,0.5)',
        userSelect: 'none'
      });

      overlay.appendChild(zoomedImg);
      document.body.appendChild(overlay);
      requestAnimationFrame(() => {
        overlay.style.opacity = '1';
      });

      let isClosing = false;
      const closeOverlay = () => {
        if (isClosing) {
          return;
        }
        isClosing = true;
        document.removeEventListener('keydown', onKeyDown);
        overlay.style.opacity = '0';
        let removed = false;
        const removeOverlay = () => {
          if (!removed) {
            removed = true;
            overlay.remove();
          }
        };
        overlay.addEventListener('transitionend', removeOverlay, { once: true });
        setTimeout(removeOverlay, 250);
      };

      const onKeyDown = (e) => {
        if (e.key === 'Escape') {
          closeOverlay();
        }
      };

      overlay.addEventListener('click', closeOverlay);
      document.addEventListener('keydown', onKeyDown);
    });
  });

  // Masthead background image (replaces jquery.backstretch)
  const masthead = document.getElementById('masthead');
  if (masthead && masthead.dataset.bgImage) {
    const fade = parseInt(masthead.dataset.bgFade || '900', 10);
    if (masthead.dataset.bgColor) {
      masthead.style.backgroundColor = masthead.dataset.bgColor;
    }

    const bgWrap = document.createElement('div');
    bgWrap.className = 'masthead-bg';
    bgWrap.setAttribute('aria-hidden', 'true');
    Object.assign(bgWrap.style, {
      position: 'absolute',
      inset: '0',
      zIndex: '0',
      overflow: 'hidden',
      pointerEvents: 'none'
    });
    masthead.prepend(bgWrap);

    const bgImg = document.createElement('img');
    bgImg.alt = '';
    Object.assign(bgImg.style, {
      position: 'absolute',
      inset: '0',
      width: '100%',
      height: '100%',
      objectFit: 'cover',
      objectPosition: 'center',
      opacity: '0',
      transition: 'opacity ' + fade + 'ms ease',
      pointerEvents: 'none'
    });

    let revealed = false;
    const reveal = () => {
      if (revealed) {
        return;
      }
      revealed = true;
      bgWrap.appendChild(bgImg);
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          bgImg.style.opacity = '1';
        });
      });
    };
    bgImg.addEventListener('load', reveal, { once: true });
    bgImg.src = masthead.dataset.bgImage;
    if (bgImg.complete && bgImg.naturalWidth > 0) {
      reveal();
    }
  }
}
