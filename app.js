(function () {
  'use strict';

  var VIEW_STORAGE_KEY = 'ttt-sozluk-view';
  var THEME_STORAGE_KEY = 'ttt-sozluk-theme';

  var trCollator = new Intl.Collator('tr-TR', { sensitivity: 'base', numeric: true });
  var enCollator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });

  var state = {
    meta: null,
    terms: [],
    bySlug: new Map(),
    query: '',
    filter: 'all',
    letter: null,
    sort: 'az',
    view: 'card',
    filteredTerms: [],
    activeSlug: null,
    lastTriggerEl: null,
  };

  var els = {
    themeToggle: document.getElementById('theme-toggle'),
    heroLead: document.getElementById('hero-lead'),
    heroAboutToggle: document.getElementById('hero-about-toggle'),
    heroAboutPanel: document.getElementById('hero-about-panel'),
    heroUpdatedAt: document.getElementById('hero-updated-at'),
    toolbarWrapper: document.getElementById('toolbar-wrapper'),
    searchWrap: document.querySelector('.toolbar-search'),
    searchInput: document.getElementById('search-input'),
    searchClear: document.getElementById('search-clear'),
    filterButtons: Array.from(document.querySelectorAll('.seg-btn[data-filter]')),
    countAll: document.getElementById('count-all'),
    countNotes: document.getElementById('count-notes'),
    countMulti: document.getElementById('count-multi'),
    sortSelect: document.getElementById('sort-select'),
    viewButtons: Array.from(document.querySelectorAll('.view-btn[data-view]')),
    alphabetBar: document.getElementById('alphabet-bar'),
    resultsStatus: document.getElementById('results-status'),
    resetFiltersBtn: document.getElementById('reset-filters-btn'),
    dictionaryRoot: document.getElementById('dictionary-root'),
    emptyState: document.getElementById('empty-state'),
    emptyResetBtn: document.getElementById('empty-reset-btn'),
    errorState: document.getElementById('error-state'),
    dialog: document.getElementById('term-dialog'),
    dialogEyebrow: document.getElementById('dialog-term-eyebrow'),
    dialogTitle: document.getElementById('dialog-term-title'),
    dialogEnglish: document.getElementById('dialog-term-english'),
    dialogBody: document.getElementById('dialog-term-body'),
    dialogCloseBtn: document.getElementById('dialog-close-btn'),
    dialogCopyBtn: document.getElementById('dialog-copy-btn'),
    dialogCopyLabel: document.getElementById('dialog-copy-label'),
    dialogPrevBtn: document.getElementById('dialog-prev-btn'),
    dialogNextBtn: document.getElementById('dialog-next-btn'),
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
      return navigator.clipboard.writeText(text).catch(function () {
        return fallbackCopy(text);
      });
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
      try {
        document.execCommand('copy');
      } catch (e) {}
      document.body.removeChild(ta);
      resolve();
    });
  }

  function buildTermShareUrl(slug) {
    return window.location.origin + window.location.pathname + '#terim=' + encodeURIComponent(slug);
  }

  function extractSlugFromLocation() {
    var searchParams = new URLSearchParams(window.location.search);
    var querySlug = searchParams.get('terim');
    if (querySlug && state.bySlug.has(querySlug)) {
      var cleanUrl = window.location.pathname + '#terim=' + encodeURIComponent(querySlug);
      window.history.replaceState(null, '', cleanUrl);
      return querySlug;
    }

    var hash = window.location.hash || '';
    if (!hash || hash === '#') return null;
    if (hash.indexOf('#terim=') === 0) {
      var slug = decodeURIComponent(hash.slice('#terim='.length));
      return state.bySlug.has(slug) ? slug : null;
    }
    var raw = decodeURIComponent(hash.slice(1));
    return state.bySlug.has(raw) ? raw : null;
  }

  function setHashForTerm(slug) {
    var targetHash = '#terim=' + encodeURIComponent(slug);
    if (window.location.hash !== targetHash) {
      window.history.pushState(null, '', targetHash);
    }
  }

  function clearTermHash() {
    if (window.location.hash && window.location.hash.indexOf('#terim=') === 0) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }

  /* Theme management */
  function syncThemeUi() {
    var isDark = document.documentElement.dataset.theme === 'dark';
    els.themeToggle.setAttribute('aria-pressed', isDark ? 'true' : 'false');
    els.themeToggle.setAttribute('aria-label', isDark ? 'Açık temaya geç' : 'Koyu temaya geç');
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
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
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
      if (active && btn.scrollIntoView) {
        btn.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
      }
    });
  }

  /* Filtering & Sorting */
  function computeFilteredTerms() {
    var rawQuery = state.query.trim();
    var tokensTr = rawQuery ? normalizeTr(rawQuery).split(/\s+/).filter(Boolean) : [];
    var tokensEn = rawQuery ? normalizeEn(rawQuery).split(/\s+/).filter(Boolean) : [];

    var filtered = state.terms.filter(function (entry) {
      if (state.filter === 'notes' && !entry.hasNote) return false;
      if (state.filter === 'multi' && !entry.hasMultipleSenses) return false;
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
    var hasActiveControl = Boolean(state.query.trim() || state.filter !== 'all' || state.letter);
    els.resetFiltersBtn.hidden = !hasActiveControl;

    var parts = [];
    if (state.query.trim()) {
      parts.push('"' + escapeHtml(state.query.trim()) + '" araması');
    }
    if (state.letter) {
      parts.push(escapeHtml(state.letter) + ' harfi');
    }
    if (state.filter === 'notes') {
      parts.push('detay notlu');
    } else if (state.filter === 'multi') {
      parts.push('çoklu anlamlı');
    }

    if (parts.length === 0) {
      els.resultsStatus.innerHTML = 'TOPLAM <strong>' + count + '</strong> TERİM LİSTELENİYOR';
    } else {
      els.resultsStatus.innerHTML =
        parts.join(' · ').toUpperCase() + ' İÇİN <strong>' + count + '</strong> TERİM LİSTELENİYOR';
    }
  }

  /* Highlight matched tokens safely on plain text */
  function highlightPlainText(text, query) {
    var clean = query.trim();
    if (!clean) return escapeHtml(text);

    var tokens = clean.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return escapeHtml(text);

    var escapedTokens = tokens.map(function (t) {
      return t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    });
    var regex = new RegExp('(' + escapedTokens.join('|') + ')', 'gi');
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

  function buildBadgesHtml(entry) {
    var html = '';
    if (entry.hasMultipleSenses) {
      html += '<span class="term-badge term-badge-accent">' + entry.senses.length + ' anlam</span>';
    }
    if (entry.hasNote) {
      html += '<span class="term-badge">☞ Not</span>';
    }
    if (entry.hasExamples) {
      html += '<span class="term-badge">Örnek</span>';
    }
    return html;
  }

  function createCardElement(entry, query) {
    var card = document.createElement('article');
    card.className = 'term-card';
    card.dataset.slug = entry.slug;

    var titleHtml = highlightPlainText(entry.term, query);
    var engHtml = highlightPlainText(entry.englishRaw, query);
    var excerptHtml = highlightPlainText(entry.summaryText, query);
    var badgesHtml = buildBadgesHtml(entry);

    card.innerHTML =
      '<div class="term-card-top">' +
      '  <div class="term-card-header">' +
      '    <h3 class="term-card-title">' +
      '      <a class="term-card-link" href="#terim=' + encodeURIComponent(entry.slug) + '" data-term-slug="' + escapeHtml(entry.slug) + '">' + titleHtml + '</a>' +
      '    </h3>' +
      '    <button class="term-card-copy-btn" type="button" data-copy-slug="' + escapeHtml(entry.slug) + '" aria-label="' + escapeHtml(entry.term) + ' bağlantısını kopyala" title="Bağlantıyı kopyala">' +
      '      <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '        <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path>' +
      '        <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path>' +
      '      </svg>' +
      '    </button>' +
      '  </div>' +
      '  <p class="term-english-line"><span class="term-english-tag">İng.</span>' + engHtml + '</p>' +
      '  <p class="term-card-excerpt">' + excerptHtml + '</p>' +
      '</div>' +
      '<div class="term-card-footer">' +
      '  <div class="term-badges">' + badgesHtml + '</div>' +
      '  <span class="term-card-cta" aria-hidden="true">Detay →</span>' +
      '</div>';

    return card;
  }

  function createListRowElement(entry, query) {
    var row = document.createElement('article');
    row.className = 'term-list-row';
    row.dataset.slug = entry.slug;

    var titleHtml = highlightPlainText(entry.term, query);
    var engHtml = highlightPlainText(entry.englishRaw, query);
    var excerptHtml = highlightPlainText(entry.summaryText, query);
    var badgesHtml = buildBadgesHtml(entry);

    row.innerHTML =
      '<div class="term-list-main">' +
      '  <h3 class="term-list-title">' +
      '    <a class="term-list-link" href="#terim=' + encodeURIComponent(entry.slug) + '" data-term-slug="' + escapeHtml(entry.slug) + '">' + titleHtml + '</a>' +
      '  </h3>' +
      '  <p class="term-list-english">İng. ' + engHtml + '</p>' +
      '</div>' +
      '<p class="term-list-excerpt">' + excerptHtml + '</p>' +
      '<div class="term-list-meta">' +
      (badgesHtml ? '<div class="term-badges">' + badgesHtml + '</div>' : '') +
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
          '<h2 class="letter-section-heading">' + escapeHtml(group.letter) + '</h2>' +
          '<span class="letter-section-count">' + group.items.length + ' TERİM</span>';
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

  /* Term Detail Dialog */
  function renderDialogContent(entry) {
    els.dialogEyebrow.textContent = 'TERİM · ' + entry.letter;
    els.dialogTitle.textContent = entry.term;

    var hasTopEnglish = entry.englishRaw && !(entry.senses.length > 0 && entry.senses.some(function (s) { return s.englishRaw; }));
    if (hasTopEnglish) {
      els.dialogEnglish.innerHTML = '<strong>İng.</strong> <em>' + escapeHtml(entry.englishRaw) + '</em>';
      els.dialogEnglish.hidden = false;
    } else {
      els.dialogEnglish.hidden = true;
      els.dialogEnglish.textContent = '';
    }

    var bodyParts = [];

    entry.paragraphs.forEach(function (p) {
      bodyParts.push('<p>' + p.html + '</p>');
    });

    if (entry.senses.length > 0) {
      bodyParts.push('<ol class="term-senses">');
      entry.senses.forEach(function (sense) {
        bodyParts.push('<li class="term-sense-item">');
        bodyParts.push('<div>' + sense.html + '</div>');
        if (sense.examples.length > 0 || sense.englishRaw) {
          bodyParts.push('<div class="term-sense-meta">');
          sense.examples.forEach(function (ex) {
            bodyParts.push('<p class="term-sense-example"><strong>Örnek:</strong> ' + ex.html + '</p>');
          });
          if (sense.englishRaw) {
            bodyParts.push('<p class="term-sense-english"><strong>İng.</strong> <em>' + escapeHtml(sense.englishRaw) + '</em></p>');
          }
          bodyParts.push('</div>');
        }
        bodyParts.push('</li>');
      });
      bodyParts.push('</ol>');
    }

    if (entry.examples.length > 0) {
      bodyParts.push('<div class="term-examples-box">');
      bodyParts.push('<p class="term-box-label">Örnek</p>');
      if (entry.examples.length === 1) {
        bodyParts.push('<p style="margin:0">' + entry.examples[0].html + '</p>');
      } else {
        bodyParts.push('<ul class="term-examples-list">');
        entry.examples.forEach(function (ex) {
          bodyParts.push('<li>' + ex.html + '</li>');
        });
        bodyParts.push('</ul>');
      }
      bodyParts.push('</div>');
    }

    entry.notes.forEach(function (note) {
      bodyParts.push('<aside class="term-note-box" aria-label="Açıklama notu">');
      if (note.hasPointer) {
        bodyParts.push('<span class="term-note-pointer" aria-hidden="true">☞</span>');
      }
      bodyParts.push('<div class="term-note-content"><p>' + note.html + '</p></div>');
      bodyParts.push('</aside>');
    });

    if (entry.related && entry.related.length > 0) {
      bodyParts.push('<section class="term-related-section" aria-label="İlgili terimler">');
      bodyParts.push('<p class="term-box-label">İlgili terimler</p>');
      bodyParts.push('<div class="term-related-chips">');
      entry.related.forEach(function (rel) {
        bodyParts.push(
          '<a class="term-related-chip" href="#terim=' + encodeURIComponent(rel.slug) + '" data-term-slug="' + escapeHtml(rel.slug) + '">' +
          escapeHtml(rel.term) +
          ' <span aria-hidden="true">→</span></a>'
        );
      });
      bodyParts.push('</div>');
      bodyParts.push('</section>');
    }

    els.dialogBody.innerHTML = bodyParts.join('');
    els.dialogBody.scrollTop = 0;

    // Reset copy feedback
    els.dialogCopyBtn.classList.remove('is-copied');
    els.dialogCopyLabel.textContent = 'Bağlantıyı kopyala';

    // Update prev / next buttons
    var navPool = state.filteredTerms.some(function (t) { return t.slug === entry.slug; })
      ? state.filteredTerms
      : state.terms;
    var idx = navPool.findIndex(function (t) { return t.slug === entry.slug; });

    var prevEntry = idx > 0 ? navPool[idx - 1] : null;
    var nextEntry = idx !== -1 && idx < navPool.length - 1 ? navPool[idx + 1] : null;

    els.dialogPrevBtn.disabled = !prevEntry;
    els.dialogPrevBtn.dataset.slug = prevEntry ? prevEntry.slug : '';
    els.dialogPrevBtn.title = prevEntry ? prevEntry.term : '';

    els.dialogNextBtn.disabled = !nextEntry;
    els.dialogNextBtn.dataset.slug = nextEntry ? nextEntry.slug : '';
    els.dialogNextBtn.title = nextEntry ? nextEntry.term : '';
  }

  function openTermBySlug(slug, options) {
    var entry = state.bySlug.get(slug);
    if (!entry) return;

    var opts = options || {};
    if (opts.triggerEl) {
      state.lastTriggerEl = opts.triggerEl;
    }

    state.activeSlug = slug;
    renderDialogContent(entry);

    if (opts.pushHash !== false) {
      setHashForTerm(slug);
    }

    if (!els.dialog.open) {
      if (typeof els.dialog.showModal === 'function') {
        els.dialog.showModal();
      } else {
        els.dialog.setAttribute('open', '');
      }
    }
  }

  function closeDialog(options) {
    var opts = options || {};
    state.activeSlug = null;
    if (els.dialog.open) {
      els.dialog.close();
    } else {
      els.dialog.removeAttribute('open');
    }
    if (opts.clearHash !== false) {
      clearTermHash();
    }
    if (state.lastTriggerEl && typeof state.lastTriggerEl.focus === 'function') {
      state.lastTriggerEl.focus({ preventScroll: true });
      state.lastTriggerEl = null;
    }
  }

  /* Filter reset */
  function resetAllControls() {
    state.query = '';
    state.filter = 'all';
    state.letter = null;
    els.searchInput.value = '';
    els.searchClear.hidden = true;
    els.searchWrap.classList.remove('has-query');

    els.filterButtons.forEach(function (btn) {
      var active = btn.dataset.filter === 'all';
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });

    syncAlphabetBarSelection();
    renderTerms();
  }

  /* Event bindings */
  function bindEvents() {
    els.themeToggle.addEventListener('click', toggleTheme);

    if (els.heroAboutToggle) {
      els.heroAboutToggle.addEventListener('click', function () {
        var expanded = els.heroAboutToggle.getAttribute('aria-expanded') === 'true';
        els.heroAboutToggle.setAttribute('aria-expanded', expanded ? 'false' : 'true');
        els.heroAboutPanel.hidden = expanded;
      });
    }

    els.searchInput.addEventListener('input', function () {
      state.query = els.searchInput.value;
      var hasQuery = state.query.length > 0;
      els.searchClear.hidden = !hasQuery;
      els.searchWrap.classList.toggle('has-query', hasQuery);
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

    els.filterButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var nextFilter = btn.dataset.filter;
        if (!nextFilter || nextFilter === state.filter) return;
        state.filter = nextFilter;
        els.filterButtons.forEach(function (b) {
          var active = b.dataset.filter === nextFilter;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        renderTerms();
      });
    });

    els.sortSelect.addEventListener('change', function () {
      state.sort = els.sortSelect.value;
      renderTerms();
    });

    els.viewButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        setView(btn.dataset.view);
      });
    });

    els.alphabetBar.addEventListener('click', function (e) {
      var btn = e.target.closest('.alpha-btn');
      if (!btn || btn.disabled) return;
      var chosen = btn.dataset.letter || null;
      state.letter = state.letter === chosen ? null : chosen;
      syncAlphabetBarSelection();
      renderTerms();
    });

    els.resetFiltersBtn.addEventListener('click', resetAllControls);
    els.emptyResetBtn.addEventListener('click', resetAllControls);

    // Delegate clicks on cards, list rows, and inline copy buttons
    els.dictionaryRoot.addEventListener('click', function (e) {
      var copyBtn = e.target.closest('.term-card-copy-btn');
      if (copyBtn) {
        e.preventDefault();
        e.stopPropagation();
        var copySlug = copyBtn.dataset.copySlug;
        if (!copySlug) return;
        copyText(buildTermShareUrl(copySlug)).then(function () {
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
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        openTermBySlug(link.dataset.termSlug, { pushHash: true, triggerEl: link });
      }
    });

    // Dialog internal links & controls
    els.dialogBody.addEventListener('click', function (e) {
      var link = e.target.closest('[data-term-slug]');
      if (!link) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      openTermBySlug(link.dataset.termSlug, { pushHash: true });
    });

    els.dialogCloseBtn.addEventListener('click', function () {
      closeDialog({ clearHash: true });
    });

    els.dialog.addEventListener('click', function (e) {
      if (e.target === els.dialog) {
        closeDialog({ clearHash: true });
      }
    });

    els.dialog.addEventListener('cancel', function (e) {
      e.preventDefault();
      closeDialog({ clearHash: true });
    });

    els.dialogCopyBtn.addEventListener('click', function () {
      if (!state.activeSlug) return;
      copyText(buildTermShareUrl(state.activeSlug)).then(function () {
        els.dialogCopyBtn.classList.add('is-copied');
        els.dialogCopyLabel.textContent = 'Kopyalandı';
        announce('Terim bağlantısı panoya kopyalandı.');
        window.setTimeout(function () {
          els.dialogCopyBtn.classList.remove('is-copied');
          els.dialogCopyLabel.textContent = 'Bağlantıyı kopyala';
        }, 2000);
      });
    });

    els.dialogPrevBtn.addEventListener('click', function () {
      var slug = els.dialogPrevBtn.dataset.slug;
      if (slug) openTermBySlug(slug, { pushHash: true });
    });

    els.dialogNextBtn.addEventListener('click', function () {
      var slug = els.dialogNextBtn.dataset.slug;
      if (slug) openTermBySlug(slug, { pushHash: true });
    });

    // Hash navigation (Back/Forward browser buttons or pasted deep link)
    window.addEventListener('hashchange', function () {
      var slug = extractSlugFromLocation();
      if (slug) {
        openTermBySlug(slug, { pushHash: false });
      } else if (els.dialog.open) {
        closeDialog({ clearHash: false });
      }
    });

    // Global keyboard shortcut '/' to focus search
    document.addEventListener('keydown', function (e) {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      if (els.dialog.open) return;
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

        if (state.meta.lead) {
          els.heroLead.textContent = state.meta.lead;
        }
        if (state.meta.description) {
          els.heroAboutPanel.textContent = state.meta.description;
        } else {
          els.heroAboutToggle.hidden = true;
        }
        if (state.meta.lastUpdated) {
          els.heroUpdatedAt.textContent = 'Son güncelleme: ' + state.meta.lastUpdated;
        }

        els.countAll.textContent = String(state.meta.termCount || state.terms.length);
        els.countNotes.textContent = String(state.meta.noteCount || 0);
        els.countMulti.textContent = String(state.meta.multiSenseCount || 0);

        renderAlphabetBar();
        renderTerms();

        var initialSlug = extractSlugFromLocation();
        if (initialSlug) {
          openTermBySlug(initialSlug, { pushHash: false });
        }
      })
      .catch(function (err) {
        console.error('Sözlük verisi yüklenemedi:', err);
        els.errorState.hidden = false;
      });
  }

  init();
})();
