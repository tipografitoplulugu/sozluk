(function () {
  'use strict';

  var VIEW_STORAGE_KEY = 'ttt-sozluk-view';
  var THEME_STORAGE_KEY = 'ttt-sozluk-theme';
  var NAV_STATE_KEY = 'ttt-sozluk-nav-state';

  var trCollator = new Intl.Collator('tr-TR', { sensitivity: 'base', numeric: true });
  var enCollator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });

  var state = {
    meta: null,
    terms: [],
    bySlug: new Map(),
    query: '',
    letter: null,
    sort: 'az',
    view: 'list',
    filteredTerms: [],
    illustratedTerms: [],
    spotlightSlug: null,
  };

  var els = {
    themeToggle: document.getElementById('theme-toggle'),
    brandHomeLinks: Array.from(document.querySelectorAll('.brand-logo-link, .brand-name')),
    heroLead: document.getElementById('hero-lead'),
    heroStatTerms: document.getElementById('hero-stat-terms'),
    heroUpdatedAt: document.getElementById('hero-updated-at'),
    discoverBtn: document.getElementById('discover-term-btn'),
    discoverPanel: document.getElementById('discover-panel'),
    discoverShuffle: document.getElementById('discover-shuffle'),
    discoverClose: document.getElementById('discover-close'),
    discoverMediaLink: document.getElementById('discover-media-link'),
    discoverFrame: document.getElementById('discover-frame'),
    discoverImg: document.getElementById('discover-img'),
    discoverTitleLink: document.getElementById('discover-title-link'),
    discoverEnglish: document.getElementById('discover-english'),
    discoverExcerpt: document.getElementById('discover-excerpt'),
    discoverCta: document.getElementById('discover-cta'),
    toolbarWrapper: document.getElementById('toolbar-wrapper'),
    searchWrap: document.querySelector('.toolbar-search'),
    searchInput: document.getElementById('search-input'),
    searchClear: document.getElementById('search-clear'),
    sortSelect: document.getElementById('sort-select'),
    viewButtons: Array.from(document.querySelectorAll('.view-btn[data-view]')),
    alphabetBar: document.getElementById('alphabet-bar'),
    resultsStatus: document.getElementById('results-status'),
    resetFiltersBtn: document.getElementById('reset-filters-btn'),
    dictionaryRoot: document.getElementById('dictionary-root'),
    emptyState: document.getElementById('empty-state'),
    emptyResetBtn: document.getElementById('empty-reset-btn'),
    errorState: document.getElementById('error-state'),
    backToTopBtn: document.getElementById('back-to-top'),
    liveAnnouncer: document.getElementById('live-announcer'),
  };

  function normalizeTr(str) {
    return (str || '')
      .toLocaleLowerCase('tr-TR')
      .replace(/\u0307/g, '')
      .replace(/â/g, 'a')
      .replace(/î/g, 'i')
      .replace(/û/g, 'u');
  }

  function normalizeEn(str) {
    return (str || '').toLocaleLowerCase('en-US');
  }

  function escapeHtml(str) {
    return (str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function announce(message) {
    if (!els.liveAnnouncer) return;
    els.liveAnnouncer.textContent = '';
    window.setTimeout(function () {
      els.liveAnnouncer.textContent = message;
    }, 20);
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(
        function () {
          return true;
        },
        function () {
          return fallbackCopy(text);
        }
      );
    }
    return fallbackCopy(text);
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

  function buildTermHref(slug) {
    return './terim/' + encodeURIComponent(slug) + '/';
  }

  function buildTermShareUrl(slug) {
    return new URL(buildTermHref(slug), window.location.href).href;
  }

  function extractLegacySlug() {
    var searchParams = new URLSearchParams(window.location.search);
    var querySlug = searchParams.get('terim');
    if (querySlug && state.bySlug.has(querySlug)) {
      return querySlug;
    }

    var hash = window.location.hash || '';
    if (!hash || hash === '#') return null;
    try {
      if (hash.indexOf('#terim=') === 0) {
        var slug = decodeURIComponent(hash.slice('#terim='.length));
        return state.bySlug.has(slug) ? slug : null;
      }
      var raw = decodeURIComponent(hash.slice(1));
      return state.bySlug.has(raw) ? raw : null;
    } catch (e) {
      return null;
    }
  }

  function saveNavState() {
    try {
      sessionStorage.setItem(
        NAV_STATE_KEY,
        JSON.stringify({
          query: state.query,
          letter: state.letter,
          sort: state.sort,
          scrollY: window.scrollY || window.pageYOffset || 0,
        })
      );
    } catch (e) {}
  }

  function clearNavState() {
    try {
      sessionStorage.removeItem(NAV_STATE_KEY);
    } catch (e) {}
  }

  function clearUrlQueryParams() {
    if (window.location.search && window.history && window.history.replaceState) {
      window.history.replaceState(null, '', window.location.pathname + window.location.hash);
    }
  }

  function restoreNavState() {
    var params = new URLSearchParams(window.location.search);
    var harfParam = params.get('harf');
    if (harfParam) {
      var upper = harfParam.trim().toLocaleUpperCase('tr-TR');
      if (state.meta && Array.isArray(state.meta.alphabet) && state.meta.alphabet.indexOf(upper) !== -1) {
        state.letter = upper;
      }
      clearNavState();
      if (window.history && window.history.replaceState) {
        params.delete('harf');
        var nextSearch = params.toString();
        window.history.replaceState(
          null,
          '',
          window.location.pathname + (nextSearch ? '?' + nextSearch : '') + window.location.hash
        );
      }
      return null;
    }

    try {
      var raw = sessionStorage.getItem(NAV_STATE_KEY);
      if (!raw) return null;
      clearNavState();
      var saved = JSON.parse(raw);
      if (typeof saved.query === 'string' && saved.query) {
        state.query = saved.query;
        els.searchInput.value = saved.query;
        els.searchClear.hidden = false;
        els.searchWrap.classList.add('has-query');
      }
      if (typeof saved.letter === 'string' && saved.letter) {
        state.letter = saved.letter;
      }
      if (saved.sort === 'az' || saved.sort === 'za' || saved.sort === 'en-az') {
        state.sort = saved.sort;
        els.sortSelect.value = saved.sort;
      }
      return typeof saved.scrollY === 'number' ? saved.scrollY : null;
    } catch (e) {
      return null;
    }
  }

  /* Theme management */
  function syncThemeUi() {
    var isDark = document.documentElement.dataset.theme === 'dark';
    els.themeToggle.setAttribute('aria-pressed', isDark ? 'true' : 'false');
    els.themeToggle.setAttribute('aria-label', isDark ? 'Açık temaya geç' : 'Koyu temaya geç');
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
    syncThemeUi();
  }

  /* View persistence */
  function restoreViewPreference() {
    try {
      var saved = localStorage.getItem(VIEW_STORAGE_KEY);
      if (saved === 'card' || saved === 'list') {
        state.view = saved;
      }
    } catch (e) {}
    syncViewButtons();
  }

  function syncViewButtons() {
    els.viewButtons.forEach(function (btn) {
      var active = btn.dataset.view === state.view;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-checked', active ? 'true' : 'false');
      btn.tabIndex = active ? 0 : -1;
    });
  }

  function setView(nextView) {
    if (nextView !== 'card' && nextView !== 'list') return;
    if (state.view === nextView) return;
    state.view = nextView;
    try {
      localStorage.setItem(VIEW_STORAGE_KEY, nextView);
    } catch (e) {}
    syncViewButtons();
    renderTerms();
  }

  /* Prepare searchable index */
  function indexTerms(terms) {
    return terms.map(function (entry) {
      var parts = [entry.term, entry.summaryText];
      entry.paragraphs.forEach(function (p) {
        parts.push(p.text);
      });
      entry.senses.forEach(function (s) {
        parts.push(s.text);
        s.examples.forEach(function (ex) {
          parts.push(ex.text);
        });
      });
      entry.examples.forEach(function (ex) {
        parts.push(ex.text);
      });
      entry.notes.forEach(function (n) {
        parts.push(n.text);
      });
      (entry.footnotes || []).forEach(function (fn) {
        parts.push(fn.text);
      });

      return Object.assign({}, entry, {
        _termTr: normalizeTr(entry.term),
        _bodyTr: normalizeTr(parts.join(' ')),
        _englishEn: normalizeEn(entry.englishRaw + ' ' + entry.englishList.join(' ')),
        _englishTr: normalizeTr(entry.englishRaw),
      });
    });
  }

  /* Alphabet Bar */
  function renderAlphabetBar() {
    if (!state.meta) return;
    var alphabet = state.meta.alphabet || [];
    var counts = state.meta.letterCounts || {};
    var frag = document.createDocumentFragment();

    var allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.className = 'alpha-btn alpha-btn-all' + (state.letter === null ? ' is-active' : '');
    allBtn.textContent = 'Tümü';
    allBtn.dataset.letter = '';
    allBtn.setAttribute('aria-pressed', state.letter === null ? 'true' : 'false');
    allBtn.setAttribute('aria-label', 'Tüm harfleri göster');
    frag.appendChild(allBtn);

    alphabet.forEach(function (letter) {
      var count = counts[letter] || 0;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'alpha-btn' + (state.letter === letter ? ' is-active' : '');
      btn.textContent = letter;
      btn.dataset.letter = letter;
      if (count === 0) {
        btn.disabled = true;
        btn.setAttribute('aria-disabled', 'true');
        btn.title = letter + ' harfi ile başlayan terim bulunmuyor';
      } else {
        btn.setAttribute('aria-pressed', state.letter === letter ? 'true' : 'false');
        btn.setAttribute('aria-label', letter + ' harfi (' + count + ' terim)');
        btn.title = letter + ' harfi (' + count + ' terim)';
      }
      frag.appendChild(btn);
    });

    els.alphabetBar.innerHTML = '';
    els.alphabetBar.appendChild(frag);
    scrollActiveAlphaBtnIntoBar('instant');
  }

  function scrollActiveAlphaBtnIntoBar(behavior) {
    if (!els.alphabetBar) return;
    var bar = els.alphabetBar;
    if (bar.scrollWidth <= bar.clientWidth) return;
    var activeBtn = bar.querySelector('.alpha-btn.is-active');
    if (!activeBtn) return;
    var barRect = bar.getBoundingClientRect();
    var btnRect = activeBtn.getBoundingClientRect();
    var btnCenterInBar = btnRect.left - barRect.left + bar.scrollLeft + btnRect.width / 2;
    var targetLeft = btnCenterInBar - bar.clientWidth / 2;
    var maxLeft = bar.scrollWidth - bar.clientWidth;
    var clampedLeft = Math.max(0, Math.min(maxLeft, targetLeft));
    if (typeof bar.scrollTo === 'function') {
      bar.scrollTo({ left: clampedLeft, behavior: behavior || 'instant' });
    } else {
      bar.scrollLeft = clampedLeft;
    }
  }

  function syncAlphabetBarSelection() {
    var buttons = els.alphabetBar.querySelectorAll('.alpha-btn');
    buttons.forEach(function (btn) {
      var btnLetter = btn.dataset.letter || null;
      var active = btnLetter === state.letter;
      btn.classList.toggle('is-active', active);
      if (!btn.disabled) {
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      }
    });
    scrollActiveAlphaBtnIntoBar('smooth');
  }

  /* Filtering & Sorting */
  function computeFilteredTerms() {
    var rawQuery = state.query.trim();
    var tokensTr = rawQuery ? normalizeTr(rawQuery).split(/\s+/).filter(Boolean) : [];
    var tokensEn = rawQuery ? normalizeEn(rawQuery).split(/\s+/).filter(Boolean) : [];

    var filtered = state.terms.filter(function (entry) {
      if (state.letter && entry.letter !== state.letter) return false;

      if (tokensTr.length > 0) {
        for (var i = 0; i < tokensTr.length; i += 1) {
          var tTr = tokensTr[i];
          var tEn = tokensEn[i];
          var hit =
            entry._termTr.indexOf(tTr) !== -1 ||
            entry._bodyTr.indexOf(tTr) !== -1 ||
            entry._englishEn.indexOf(tEn) !== -1 ||
            entry._englishTr.indexOf(tTr) !== -1;
          if (!hit) return false;
        }
      }
      return true;
    });

    filtered.sort(function (a, b) {
      if (state.sort === 'za') {
        return trCollator.compare(b.term, a.term);
      }
      if (state.sort === 'en-az') {
        return enCollator.compare(a.englishRaw, b.englishRaw) || trCollator.compare(a.term, b.term);
      }
      return trCollator.compare(a.term, b.term);
    });

    state.filteredTerms = filtered;
  }

  function updateStatusBar() {
    var count = state.filteredTerms.length;
    var hasActiveControl = Boolean(state.query.trim() || state.letter);
    els.resetFiltersBtn.hidden = !hasActiveControl;

    var parts = [];
    if (state.query.trim()) {
      parts.push('"' + escapeHtml(state.query.trim()) + '" araması');
    }
    if (state.letter) {
      parts.push(escapeHtml(state.letter) + ' harfi');
    }

    if (parts.length === 0) {
      els.resultsStatus.innerHTML = 'TOPLAM <strong>' + count + '</strong> TERİM LİSTELENİYOR';
    } else {
      els.resultsStatus.innerHTML =
        parts.join(' · ').toLocaleUpperCase('tr-TR') + ' İÇİN <strong>' + count + '</strong> TERİM LİSTELENİYOR';
    }
  }

  function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function tokenToTrRegexPattern(token) {
    var normalized = normalizeTr(token);
    var pattern = '';
    for (var i = 0; i < normalized.length; i += 1) {
      var ch = normalized.charAt(i);
      if (ch === 'a') {
        pattern += '[aAâÂ]';
      } else if (ch === 'i') {
        pattern += '[iİîÎ]';
      } else if (ch === 'ı') {
        pattern += '[ıI]';
      } else if (ch === 'u') {
        pattern += '[uUûÛ]';
      } else {
        var upper = ch.toLocaleUpperCase('tr-TR');
        if (upper !== ch) {
          pattern += '[' + escapeRegExp(ch) + escapeRegExp(upper) + ']';
        } else {
          pattern += escapeRegExp(ch);
        }
      }
    }
    return pattern;
  }

  /* Highlight matched tokens safely on plain text */
  function highlightPlainText(text, query, isEnglish) {
    var clean = query.trim();
    if (!clean) return escapeHtml(text);

    var tokens = clean.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return escapeHtml(text);

    tokens.sort(function (a, b) {
      return b.length - a.length;
    });

    var patterns = tokens
      .map(function (t) {
        return isEnglish ? escapeRegExp(t) : tokenToTrRegexPattern(t);
      })
      .filter(Boolean);
    if (patterns.length === 0) return escapeHtml(text);

    var regex = new RegExp('(' + patterns.join('|') + ')', isEnglish ? 'gi' : 'g');
    var result = '';
    var lastIndex = 0;
    var match;

    while ((match = regex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        result += escapeHtml(text.slice(lastIndex, match.index));
      }
      result += '<mark class="search-hit">' + escapeHtml(match[0]) + '</mark>';
      lastIndex = regex.lastIndex;
      if (match.index === regex.lastIndex) regex.lastIndex += 1;
    }
    result += escapeHtml(text.slice(lastIndex));
    return result;
  }

  function createCardElement(entry, query) {
    var card = document.createElement('article');
    card.className = 'term-card';
    card.dataset.slug = entry.slug;

    var href = buildTermHref(entry.slug);
    var titleHtml = highlightPlainText(entry.term, query);
    var engHtml = highlightPlainText(entry.englishRaw, query, true);
    var excerptHtml = highlightPlainText(entry.summaryText, query);

    card.innerHTML =
      '<div class="term-card-top">' +
      '  <div class="term-card-header">' +
      '    <h3 class="term-card-title">' +
      '      <a class="term-card-link" href="' + escapeHtml(href) + '" data-term-slug="' + escapeHtml(entry.slug) + '">' + titleHtml + '</a>' +
      '    </h3>' +
      '    <button class="term-card-copy-btn" type="button" data-copy-slug="' + escapeHtml(entry.slug) + '" aria-label="' + escapeHtml(entry.term) + ' bağlantısını kopyala" title="Bağlantıyı kopyala">' +
      '      <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '        <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path>' +
      '        <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path>' +
      '      </svg>' +
      '    </button>' +
      '  </div>' +
      '  <p class="term-english-line">' + engHtml + '</p>' +
      '  <p class="term-card-excerpt">' + excerptHtml + '</p>' +
      '</div>' +
      '<div class="term-card-footer">' +
      '  <span class="term-card-cta" aria-hidden="true">Detay →</span>' +
      '</div>';

    return card;
  }

  function createListRowElement(entry, query) {
    var row = document.createElement('article');
    row.className = 'term-list-row';
    row.dataset.slug = entry.slug;

    var href = buildTermHref(entry.slug);
    var titleHtml = highlightPlainText(entry.term, query);
    var engHtml = highlightPlainText(entry.englishRaw, query, true);
    var excerptHtml = highlightPlainText(entry.summaryText, query);

    row.innerHTML =
      '<div class="term-list-main">' +
      '  <h3 class="term-list-title">' +
      '    <a class="term-list-link" href="' + escapeHtml(href) + '" data-term-slug="' + escapeHtml(entry.slug) + '">' + titleHtml + '</a>' +
      '  </h3>' +
      '  <p class="term-list-english">' + engHtml + '</p>' +
      '</div>' +
      '<p class="term-list-excerpt">' + excerptHtml + '</p>' +
      '<div class="term-list-meta">' +
      '  <span class="term-list-arrow" aria-hidden="true">→</span>' +
      '</div>';

    return row;
  }

  function renderTerms() {
    computeFilteredTerms();
    updateStatusBar();

    var items = state.filteredTerms;
    els.dictionaryRoot.innerHTML = '';

    if (items.length === 0) {
      els.emptyState.hidden = false;
      return;
    }
    els.emptyState.hidden = true;

    var shouldGroupByLetter = state.sort !== 'en-az' && !state.query.trim();
    var frag = document.createDocumentFragment();

    if (shouldGroupByLetter) {
      var groups = [];
      var groupMap = new Map();

      items.forEach(function (entry) {
        if (!groupMap.has(entry.letter)) {
          var group = { letter: entry.letter, items: [] };
          groupMap.set(entry.letter, group);
          groups.push(group);
        }
        groupMap.get(entry.letter).items.push(entry);
      });

      groups.forEach(function (group) {
        var section = document.createElement('section');
        section.className = 'letter-section';
        section.id = 'harf-' + group.letter;

        var header = document.createElement('div');
        header.className = 'letter-section-header';
        header.innerHTML =
          '<h2 class="letter-section-heading">' + escapeHtml(group.letter) + '</h2>';
        section.appendChild(header);

        var container = document.createElement('div');
        container.className = state.view === 'card' ? 'dictionary-grid' : 'dictionary-list';

        group.items.forEach(function (entry) {
          container.appendChild(
            state.view === 'card'
              ? createCardElement(entry, state.query)
              : createListRowElement(entry, state.query)
          );
        });

        section.appendChild(container);
        frag.appendChild(section);
      });
    } else {
      var flatContainer = document.createElement('div');
      flatContainer.className = state.view === 'card' ? 'dictionary-grid' : 'dictionary-list';

      items.forEach(function (entry) {
        flatContainer.appendChild(
          state.view === 'card'
            ? createCardElement(entry, state.query)
            : createListRowElement(entry, state.query)
        );
      });

      frag.appendChild(flatContainer);
    }

    els.dictionaryRoot.appendChild(frag);
  }

  /* Discover Term Panel */
  function openDiscoverPanel(avoidSlug) {
    if (!els.discoverPanel || !state.illustratedTerms.length) return;
    var pool = state.illustratedTerms;
    if (avoidSlug && pool.length > 1) {
      pool = pool.filter(function (item) {
        return item.slug !== avoidSlug;
      });
    }
    var chosen = pool[Math.floor(Math.random() * pool.length)];
    if (!chosen || !chosen.images || !chosen.images.length) return;
    var img = chosen.images[0];
    var href = buildTermHref(chosen.slug);

    state.spotlightSlug = chosen.slug;
    els.discoverMediaLink.href = href;
    els.discoverMediaLink.dataset.termSlug = chosen.slug;
    els.discoverTitleLink.href = href;
    els.discoverTitleLink.dataset.termSlug = chosen.slug;
    els.discoverCta.href = href;
    els.discoverCta.dataset.termSlug = chosen.slug;

    els.discoverImg.src = './' + img.src;
    els.discoverImg.alt = img.alt || chosen.term;
    els.discoverTitleLink.textContent = chosen.term;
    els.discoverEnglish.textContent = chosen.englishRaw || '';
    els.discoverExcerpt.textContent = chosen.summaryText || '';

    els.discoverPanel.hidden = false;
    if (els.discoverBtn) {
      els.discoverBtn.setAttribute('aria-expanded', 'true');
    }
    announce(chosen.term + ' terimi keşif alanında gösteriliyor.');
  }

  function closeDiscoverPanel() {
    if (!els.discoverPanel || els.discoverPanel.hidden) return;
    els.discoverPanel.hidden = true;
    if (els.discoverBtn) {
      els.discoverBtn.setAttribute('aria-expanded', 'false');
    }
  }

  /* Filter reset */
  function resetAllControls() {
    state.query = '';
    state.letter = null;
    els.searchInput.value = '';
    els.searchClear.hidden = true;
    els.searchWrap.classList.remove('has-query');

    clearNavState();
    clearUrlQueryParams();
    closeDiscoverPanel();
    syncAlphabetBarSelection();
    renderTerms();
  }

  /* Event bindings */
  function bindEvents() {
    els.themeToggle.addEventListener('click', toggleTheme);

    els.brandHomeLinks.forEach(function (link) {
      link.addEventListener('click', clearNavState);
    });

    els.searchInput.addEventListener('input', function () {
      state.query = els.searchInput.value;
      var hasQuery = state.query.length > 0;
      els.searchClear.hidden = !hasQuery;
      els.searchWrap.classList.toggle('has-query', hasQuery);
      if (hasQuery) {
        closeDiscoverPanel();
      }
      renderTerms();
    });

    els.searchInput.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && els.searchInput.value) {
        e.preventDefault();
        els.searchInput.value = '';
        state.query = '';
        els.searchClear.hidden = true;
        els.searchWrap.classList.remove('has-query');
        renderTerms();
      }
    });

    els.searchClear.addEventListener('click', function () {
      els.searchInput.value = '';
      state.query = '';
      els.searchClear.hidden = true;
      els.searchWrap.classList.remove('has-query');
      els.searchInput.focus();
      renderTerms();
    });

    els.sortSelect.addEventListener('change', function () {
      state.sort = els.sortSelect.value;
      renderTerms();
    });

    els.viewButtons.forEach(function (btn, idx) {
      btn.addEventListener('click', function () {
        setView(btn.dataset.view);
      });
      btn.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
          e.preventDefault();
          var dir = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
          var nextIdx = (idx + dir + els.viewButtons.length) % els.viewButtons.length;
          var nextBtn = els.viewButtons[nextIdx];
          setView(nextBtn.dataset.view);
          nextBtn.focus();
        }
      });
    });

    els.alphabetBar.addEventListener('click', function (e) {
      var btn = e.target.closest('.alpha-btn');
      if (!btn || btn.disabled) return;
      var chosen = btn.dataset.letter || null;
      state.letter = state.letter === chosen ? null : chosen;
      clearUrlQueryParams();
      syncAlphabetBarSelection();
      renderTerms();
    });

    els.resetFiltersBtn.addEventListener('click', resetAllControls);
    els.emptyResetBtn.addEventListener('click', resetAllControls);

    // Delegate inline copy button & save navigation state before leaving to term page
    els.dictionaryRoot.addEventListener('click', function (e) {
      var copyBtn = e.target.closest('.term-card-copy-btn');
      if (copyBtn) {
        e.preventDefault();
        e.stopPropagation();
        var copySlug = copyBtn.dataset.copySlug;
        if (!copySlug) return;
        copyText(buildTermShareUrl(copySlug)).then(function (ok) {
          if (!ok) return;
          copyBtn.classList.add('is-copied');
          announce('Terim bağlantısı panoya kopyalandı.');
          window.setTimeout(function () {
            copyBtn.classList.remove('is-copied');
          }, 1600);
        });
        return;
      }

      var link = e.target.closest('[data-term-slug]');
      if (link) {
        saveNavState();
      }
    });

    // Global keyboard shortcut '/' to focus search
    document.addEventListener('keydown', function (e) {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      var activeTag = document.activeElement ? document.activeElement.tagName : '';
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;
      e.preventDefault();
      els.searchInput.focus();
      els.searchInput.select();
    });

    // Sticky toolbar & Back-to-top visibility
    window.addEventListener(
      'scroll',
      function () {
        var y = window.scrollY || window.pageYOffset;
        if (els.toolbarWrapper) {
          var rect = els.toolbarWrapper.getBoundingClientRect();
          els.toolbarWrapper.classList.toggle('is-stuck', rect.top <= 1 && y > 120);
        }
        if (els.backToTopBtn) {
          els.backToTopBtn.hidden = y < 480;
        }
      },
      { passive: true }
    );

    els.backToTopBtn.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    if (els.discoverBtn) {
      els.discoverBtn.addEventListener('click', function () {
        openDiscoverPanel(state.spotlightSlug);
      });
    }

    if (els.discoverShuffle) {
      els.discoverShuffle.addEventListener('click', function () {
        openDiscoverPanel(state.spotlightSlug);
      });
    }

    if (els.discoverClose) {
      els.discoverClose.addEventListener('click', function () {
        closeDiscoverPanel();
        if (els.discoverBtn) els.discoverBtn.focus();
      });
    }

    [els.discoverMediaLink, els.discoverTitleLink, els.discoverCta].forEach(function (link) {
      if (link) link.addEventListener('click', saveNavState);
    });

    if (els.discoverFrame) {
      ['contextmenu', 'dragstart', 'selectstart'].forEach(function (evtName) {
        els.discoverFrame.addEventListener(evtName, function (e) {
          e.preventDefault();
        });
      });
    }

    window.addEventListener('pageshow', function (event) {
      if (event.persisted) {
        clearNavState();
      }
    });
  }

  /* Bootstrap */
  function init() {
    syncThemeUi();
    restoreViewPreference();
    bindEvents();

    fetch('./data/sozluk.json')
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        state.meta = data.meta || {};
        state.terms = indexTerms(data.terms || []);
        state.bySlug = new Map();
        state.terms.forEach(function (entry) {
          state.bySlug.set(entry.slug, entry);
        });

        var legacySlug = extractLegacySlug();
        if (legacySlug) {
          window.location.replace(buildTermHref(legacySlug));
          return;
        }

        if (state.meta.lead) {
          els.heroLead.textContent = state.meta.lead;
        }
        if (els.heroStatTerms && typeof state.meta.termCount === 'number') {
          els.heroStatTerms.innerHTML = '<strong>' + state.meta.termCount + '</strong> TERİM';
        }
        if (state.meta.lastUpdated) {
          els.heroUpdatedAt.textContent = 'SON GÜNCELLEME: ' + state.meta.lastUpdated.toLocaleUpperCase('tr-TR');
        }

        state.illustratedTerms = state.terms.filter(function (t) {
          return Array.isArray(t.images) && t.images.length > 0;
        });

        var savedScrollY = restoreNavState();
        renderAlphabetBar();
        renderTerms();

        if (typeof savedScrollY === 'number' && savedScrollY > 0) {
          window.requestAnimationFrame(function () {
            window.scrollTo({ top: savedScrollY, left: 0, behavior: 'instant' });
          });
        }
      })
      .catch(function (err) {
        console.error('Sözlük verisi yüklenemedi:', err);
        els.errorState.hidden = false;
      });
  }

  init();
})();
