---
---

// Language detection functions (global)
{% include js/_lang-detect.js %}

(() => {
  const onReady = () => {
{% include js/_global.js %}
{% include js/_navigation.js %}
{% include js/_sidebar.js %}
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', onReady);
  } else {
    onReady();
  }
})();
