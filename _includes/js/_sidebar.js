{
  // Sidebar
  const sidebar = document.body.dataset.sidebar;
  if (sidebar) {
    let activeScrollRaf = null;
    const smoothScrollTo = (targetY, duration, onComplete) => {
      if (activeScrollRaf !== null) {
        cancelAnimationFrame(activeScrollRaf);
        activeScrollRaf = null;
      }
      const startY = window.scrollY || document.documentElement.scrollTop;
      const distance = targetY - startY;
      if (distance === 0 || duration <= 0) {
        window.scrollTo({ top: targetY, behavior: 'instant' });
        if (onComplete) {
          onComplete();
        }
        return;
      }
      let startTime = null;
      const step = (timestamp) => {
        if (startTime === null) {
          startTime = timestamp;
        }
        const elapsed = timestamp - startTime;
        const progress = Math.min(elapsed / duration, 1);
        const eased = 0.5 - Math.cos(progress * Math.PI) / 2;
        window.scrollTo({ top: startY + distance * eased, behavior: 'instant' });
        if (progress < 1) {
          activeScrollRaf = requestAnimationFrame(step);
        } else {
          activeScrollRaf = null;
          if (onComplete) {
            onComplete();
          }
        }
      };
      activeScrollRaf = requestAnimationFrame(step);
    };

    const tocList = document.querySelector('#toc ul');
    if (sidebar.startsWith('toc') && tocList) {
      document.querySelectorAll('#masthead h1, article h1, article h2, article h3').forEach((item, index) => {
        const localName = item.localName;
        let anchor;
        if (localName !== 'h1') {
          anchor = 'anchor-' + (index + 1);
          const anchorEl = document.createElement('a');
          anchorEl.className = 'toc-anchor ' + anchor;
          anchorEl.id = anchor;
          anchorEl.setAttribute('name', anchor);
          item.before(anchorEl);
        } else {
          anchor = 'top-of-page';
        }
        const rawText = item.textContent.trim();
        const match = rawText.match(/^((?:\d+(?:\.\d+)*\.?|\d+\)|\([0-9a-zA-Z가-힣]+\)|\[[0-9a-zA-Z가-힣]+\]|[A-Za-z]\.))\s+(.*)$/);
        const link = document.createElement('a');
        link.setAttribute('anchor', anchor);
        link.setAttribute('href', '#' + anchor);
        if (match) {
          const numSpan = document.createElement('span');
          numSpan.className = 'toc-num';
          numSpan.textContent = match[1];
          const textSpan = document.createElement('span');
          textSpan.className = 'toc-text';
          textSpan.textContent = match[2];
          link.appendChild(numSpan);
          link.appendChild(textSpan);
        } else {
          if (localName === 'h2') {
            const bullet = document.createElement('span');
            bullet.className = 'toc-bullet';
            bullet.textContent = '–';
            link.appendChild(bullet);
          } else if (localName === 'h3') {
            const bullet = document.createElement('span');
            bullet.className = 'toc-bullet';
            bullet.textContent = '·';
            link.appendChild(bullet);
          }
          const textSpan = document.createElement('span');
          textSpan.className = 'toc-text';
          textSpan.textContent = rawText;
          link.appendChild(textSpan);
        }
        const li = document.createElement('li');
        li.className = 'toc-' + localName;
        li.appendChild(link);
        tocList.appendChild(li);
      });
    }

    // TOC click handler
    if (tocList) {
      tocList.querySelectorAll('a').forEach((link) => {
        link.addEventListener('click', (e) => {
          const anchor = link.getAttribute('anchor');
          if (!anchor) {
            return;
          }
          let target;
          if (anchor === 'top-of-page') {
            target = document.getElementById('masthead') || document.body;
          } else {
            const escaped = CSS.escape(anchor);
            target = document.querySelector('a#' + escaped)
              || document.querySelector('.' + escaped)
              || document.getElementById(anchor);
          }
          if (!target) {
            return;
          }
          e.preventDefault();
          const isTop = (anchor === 'top-of-page');
          const nav = document.getElementById('navigation');
          window._navLocked = true;
          if (nav) {
            if (isTop) {
              nav.classList.add('no-transition');
              nav.classList.remove('nav-up', 'scrolled');
            } else {
              nav.classList.add('nav-up');
            }
          }

          let heading = target.matches('h1, h2, h3, h4, h5, h6') ? target : null;
          if (!heading) {
            let sibling = target.nextElementSibling;
            while (sibling) {
              if (sibling.matches('h1, h2, h3, h4, h5, h6')) {
                heading = sibling;
                break;
              }
              sibling = sibling.nextElementSibling;
            }
          }
          const offsetEl = heading || target;
          const scrollTop = window.scrollY || document.documentElement.scrollTop;
          const headingTop = offsetEl.getBoundingClientRect().top + scrollTop;
          const targetOffset = isTop ? 0 : Math.max(0, Math.round(headingTop) - 30);

          if (history.pushState) {
            history.pushState(null, null, '#' + anchor);
          }

          smoothScrollTo(targetOffset, 300, () => {
            if (isTop) {
              if (nav) {
                nav.classList.remove('no-transition', 'nav-up', 'scrolled');
              }
              window._navLocked = false;
            }
          });
        });
      });
    }

    document.addEventListener('click', (e) => {
      const link = e.target.closest("#up-to-top a[href='#top-of-page']");
      if (!link) {
        return;
      }
      e.preventDefault();
      const nav = document.getElementById('navigation');
      window._navLocked = true;
      if (nav) {
        nav.classList.add('no-transition');
        nav.classList.remove('nav-up', 'scrolled');
      }
      smoothScrollTo(0, 300, () => {
        if (nav) {
          nav.classList.remove('no-transition', 'nav-up', 'scrolled');
        }
        window._navLocked = false;
      });
    });
  }
}
