(function () {
  'use strict';

  var THEME_STORAGE_KEY = 'ttt-sozluk-theme';
  var NAV_STATE_KEY = 'ttt-sozluk-nav-state';

  var themeToggle = document.getElementById('theme-toggle');
  var copyBtn = document.getElementById('term-copy-btn');
  var copyLabel = document.getElementById('term-copy-label');
  var liveAnnouncer = document.getElementById('live-announcer');
  var brandHomeLinks = document.querySelectorAll('.brand-logo-link, .brand-name');

  function syncThemeUi() {
    if (!themeToggle) return;
    var isDark = document.documentElement.dataset.theme === 'dark';
    themeToggle.setAttribute('aria-pressed', isDark ? 'true' : 'false');
    themeToggle.setAttribute('aria-label', isDark ? 'Açık temaya geç' : 'Koyu temaya geç');
  }

  function toggleTheme() {
    var isDark = document.documentElement.dataset.theme === 'dark';
    var next = isDark ? 'light' : 'dark';
    if (next === 'dark') {
      document.documentElement.dataset.theme = 'dark';
    } else {
      delete document.documentElement.dataset.theme;
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch (e) {}
    syncThemeUi();
  }

  function announce(message) {
    if (!liveAnnouncer) return;
    liveAnnouncer.textContent = '';
    window.setTimeout(function () {
      liveAnnouncer.textContent = message;
    }, 20);
  }

  function fallbackCopy(text) {
    return new Promise(function (resolve) {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } catch (e) {}
      document.body.removeChild(ta);
      resolve();
    });
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(function () {
        return fallbackCopy(text);
      });
    }
    return fallbackCopy(text);
  }

  syncThemeUi();

  if (themeToggle) {
    themeToggle.addEventListener('click', toggleTheme);
  }

  if (copyBtn && copyLabel) {
    copyBtn.addEventListener('click', function () {
      var shareUrl = window.location.origin + window.location.pathname;
      copyText(shareUrl).then(function () {
        copyBtn.classList.add('is-copied');
        copyLabel.textContent = 'Kopyalandı';
        announce('Terim bağlantısı panoya kopyalandı.');
        window.setTimeout(function () {
          copyBtn.classList.remove('is-copied');
          copyLabel.textContent = 'Bağlantıyı kopyala';
        }, 2000);
      });
    });
  }

  brandHomeLinks.forEach(function (link) {
    link.addEventListener('click', function () {
      try {
        sessionStorage.removeItem(NAV_STATE_KEY);
      } catch (e) {}
    });
  });
})();
