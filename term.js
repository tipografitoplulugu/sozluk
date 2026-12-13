(function () {
  'use strict';

  var THEME_STORAGE_KEY = 'ttt-theme';
  var NAV_STATE_KEY = 'ttt-sozluk-nav-state';

  var themeToggle = document.getElementById('theme-toggle');
  var apaCopyBtn = document.getElementById('apa-copy-btn');
  var apaCopyLabel = document.getElementById('apa-copy-label');
  var apaCitationEl = document.getElementById('apa-citation-text');
  var liveAnnouncer = document.getElementById('live-announcer');
  var brandHomeLinks = document.querySelectorAll('.site-header__brand');
  var prevLink = document.querySelector('.term-page-prev');
  var nextLink = document.querySelector('.term-page-next');
  var figureFrames = document.querySelectorAll('.term-figure-frame');

  function syncThemeUi() {
    if (!themeToggle) return;
    var isDark = document.documentElement.dataset.theme === 'dark';
    themeToggle.setAttribute('aria-pressed', isDark ? 'true' : 'false');
    themeToggle.setAttribute('aria-label', isDark ? 'Açık temaya geç' : 'Koyu temaya geç');
    var themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', isDark ? '#121212' : '#F7F8F5');
    }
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

    var url = new URL(window.location.href);
    if (url.searchParams.has('theme')) {
      url.searchParams.delete('theme');
      window.history.replaceState(window.history.state, '', url);
    }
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
      var copied = false;
      try {
        copied = document.execCommand('copy') === true;
      } catch (e) {
        copied = false;
      }
      document.body.removeChild(ta);
      resolve(copied);
    });
  }

  function copyCitation(plainText, htmlText) {
    if (
      navigator.clipboard &&
      typeof navigator.clipboard.write === 'function' &&
      typeof window.ClipboardItem === 'function'
    ) {
      try {
        var item = new window.ClipboardItem({
          'text/plain': new Blob([plainText], { type: 'text/plain' }),
          'text/html': new Blob([htmlText], { type: 'text/html' }),
        });
        return navigator.clipboard.write([item]).then(
          function () {
            return true;
          },
          function () {
            if (typeof navigator.clipboard.writeText === 'function') {
              return navigator.clipboard.writeText(plainText).then(
                function () {
                  return true;
                },
                function () {
                  return fallbackCopy(plainText);
                }
              );
            }
            return fallbackCopy(plainText);
          }
        );
      } catch (e) {}
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(plainText).then(
        function () {
          return true;
        },
        function () {
          return fallbackCopy(plainText);
        }
      );
    }
    return fallbackCopy(plainText);
  }

  syncThemeUi();

  if (themeToggle) {
    themeToggle.addEventListener('click', toggleTheme);
  }

  if (apaCopyBtn && apaCopyLabel && apaCitationEl) {
    apaCopyBtn.addEventListener('click', function () {
      var plain = apaCitationEl.dataset.citationPlain || apaCitationEl.textContent.trim();
      var html = '<span>' + apaCitationEl.innerHTML.trim() + '</span>';
      copyCitation(plain, html).then(function (ok) {
        if (!ok) return;
        apaCopyBtn.classList.add('is-copied');
        apaCopyLabel.textContent = 'Kopyalandı';
        announce('APA 7 alıntısı panoya kopyalandı.');
        window.setTimeout(function () {
          apaCopyBtn.classList.remove('is-copied');
          apaCopyLabel.textContent = 'Kopyala';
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

  figureFrames.forEach(function (frame) {
    ['contextmenu', 'dragstart', 'selectstart'].forEach(function (evtName) {
      frame.addEventListener(evtName, function (e) {
        e.preventDefault();
      });
    });
  });

  document.addEventListener('keydown', function (e) {
    if (e.repeat || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    var active = document.activeElement;
    if (active) {
      var tag = active.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || active.isContentEditable) return;
    }

    if (e.key === 'ArrowLeft' && prevLink && prevLink.href) {
      e.preventDefault();
      window.location.href = prevLink.href;
    } else if (e.key === 'ArrowRight' && nextLink && nextLink.href) {
      e.preventDefault();
      window.location.href = nextLink.href;
    }
  });
})();
