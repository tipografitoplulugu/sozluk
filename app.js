(function () {
  'use strict';

  var VIEW_STORAGE_KEY = 'ttt-sozluk-view';
  var THEME_STORAGE_KEY = 'ttt-theme';
  var NAV_STATE_KEY = 'ttt-sozluk-nav-state';
  var DISCOVER_HISTORY_KEY = 'ttt-sozluk-discover-history';

  var trCollator = new Intl.Collator('tr-TR', { sensitivity: 'base', numeric: true });
  var mobileToolbar = window.matchMedia('(max-width: 1100px)');
  var textSegmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('tr') : null;
  var asciiVariants = { c: 'cç', g: 'gğ', i: 'iı', o: 'oö', s: 'sş', u: 'uü' };

  var state = {
    meta: null,
    terms: [],
    bySlug: new Map(),
    query: '',
    letter: null,
    sort: 'az',
    view: 'list',
    discoverHistory: null,
  };
  var searchQuery = null;
  var renderedResults = { layout: '', query: '' };
  var renderedStatus = '';

  var els = {
    themeToggle: document.getElementById('theme-toggle'),
    brandHomeLinks: Array.from(document.querySelectorAll('.site-header__brand')),
    heroLead: document.getElementById('hero-lead'),
    heroStatTerms: document.getElementById('hero-stat-terms'),
    heroUpdatedAt: document.getElementById('hero-updated-at'),
    discoverBtn: document.getElementById('discover-term-btn'),
    discoverPanel: document.getElementById('discover-panel'),
    discoverBody: document.getElementById('discover-panel-body'),
    discoverShuffle: document.getElementById('discover-shuffle'),
    discoverClose: document.getElementById('discover-close'),
    discoverMediaLink: document.getElementById('discover-media-link'),
    discoverFrame: document.getElementById('discover-frame'),
    discoverTitle: document.getElementById('discover-title'),
    discoverTitleLink: document.getElementById('discover-title-link'),
    discoverEnglish: document.getElementById('discover-english'),
    discoverExcerpt: document.getElementById('discover-excerpt'),
    discoverCta: document.getElementById('discover-cta'),
    toolbarWrapper: document.getElementById('toolbar-wrapper'),
    searchInput: document.getElementById('search-input'),
    searchClear: document.getElementById('search-clear'),
    sortSelect: document.getElementById('sort-select'),
    viewButtons: Array.from(document.querySelectorAll('.view-btn[data-view]')),
    alphabetBar: document.getElementById('alphabet-bar'),
    resultsStatus: document.getElementById('results-status'),
    resetFiltersBtn: document.getElementById('reset-filters-btn'),
    dictionaryRoot: document.getElementById('dictionary-root'),
    emptyState: document.getElementById('empty-state'),
    emptyStateDesc: document.getElementById('empty-state-desc'),
    emptyResetBtn: document.getElementById('empty-reset-btn'),
    errorState: document.getElementById('error-state'),
    backToTopBtn: document.getElementById('back-to-top'),
    liveAnnouncer: document.getElementById('live-announcer'),
  };

  function normalizeTr(str) {
    return (str || '')
      .normalize('NFC')
      .toLocaleLowerCase('tr-TR')
      .replace(/\u0307/g, '')
      .replace(/â/g, 'a')
      .replace(/î/g, 'i')
      .replace(/û/g, 'u');
  }

  function normalizeEn(str) {
    return (str || '').normalize('NFC').toLocaleLowerCase('en-US').replace(/\u0307/g, '');
  }

  function foldAscii(text) {
    return text.replace(/[çğıöşü]/g, function (letter) {
      return 'cgiosu'.charAt('çğıöşü'.indexOf(letter));
    });
  }

  function compactPhrase(text) {
    return text.replace(/[\s\p{Pd}]+/gu, '');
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
    function resolveSlug(slug) {
      if (state.bySlug.has(slug)) return slug;
      var redirects = state.meta.slugRedirects || {};
      var target = redirects[slug];
      return state.bySlug.has(target) ? target : null;
    }

    var searchParams = new URLSearchParams(window.location.search);
    var querySlug = resolveSlug(searchParams.get('terim'));
    if (querySlug) return querySlug;

    var hash = window.location.hash || '';
    if (!hash || hash === '#') return null;
    try {
      var start = hash.indexOf('#terim=') === 0 ? '#terim='.length : 1;
      return resolveSlug(decodeURIComponent(hash.slice(start)));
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
      var params = new URLSearchParams(window.location.search);
      var theme = params.get('theme');
      var search = theme === 'dark' || theme === 'light' ? '?theme=' + theme : '';
      window.history.replaceState(null, '', window.location.pathname + search + window.location.hash);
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
      }
      if (typeof saved.letter === 'string' && saved.letter) {
        state.letter = saved.letter;
      }
      if (Array.from(els.sortSelect.options).some(function (option) { return option.value === saved.sort; })) {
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

    var url = new URL(window.location.href);
    if (url.searchParams.has('theme')) {
      url.searchParams.delete('theme');
      window.history.replaceState(window.history.state, '', url);
    }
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
  function searchField(source, text, options) {
    options = options || {};
    var normalize = options.english ? normalizeEn : normalizeTr;
    var value = normalize(text);
    var compact = compactPhrase(normalize(options.compactText || text));
    return {
      source: source,
      text: text,
      visible: Boolean(options.visible),
      english: Boolean(options.english),
      value: value,
      folded: foldAscii(value),
      compact: compact,
      compactAscii: foldAscii(compact),
    };
  }

  function indexTerms(terms) {
    return terms.map(function (entry) {
      var fields = [
        searchField('title', entry.term, {
          visible: true,
          compactText: entry.term.replace(/\s+\([^)]*\)$/, ''),
        }),
        searchField('summary', entry.summaryText, { visible: true }),
      ];
      entry.englishList.forEach(function (text) {
        fields.push(searchField('english', text, { visible: true, english: true }));
      });
      (entry.searchAliases || []).forEach(function (text) {
        fields.push(searchField('alias', text));
      });
      (entry.englishSearchAliases || []).forEach(function (text) {
        fields.push(searchField('alias', text, { english: true }));
      });
      entry.paragraphs.concat(entry.senses).forEach(function (part) {
        if (part.text !== entry.summaryText) fields.push(searchField('summary', part.text));
      });
      // When a name occurs in both a note and its citation, show the citation.
      (entry.footnotes || []).forEach(function (part) {
        fields.push(searchField('footnote', part.text));
      });
      entry.notes.forEach(function (part) {
        fields.push(searchField('note', part.text));
      });
      entry.examples.concat(entry.senses.flatMap(function (sense) { return sense.examples; })).forEach(function (part) {
        fields.push(searchField('example', part.text));
      });

      return Object.assign({}, entry, {
        _searchFields: fields,
        _editorialAliases: (entry.editorialAliases || []).map(normalizeTr).map(compactPhrase),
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
  function prepareQuery(text) {
    var tokens = text.split(' ').filter(Boolean).map(function (token) {
      var tr = normalizeTr(token);
      return {
        tr: tr,
        en: normalizeEn(token),
        // Keep the two Turkish I letters distinct when the query token is a single I.
        folded: /^[\x00-\x7f]+$/.test(token) && !/^[Ii]$/.test(token) ? foldAscii(tr) : '',
      };
    }).filter(function (token) {
      return token.tr || token.en;
    });

    function highlightSource(language) {
      return tokens.slice().sort(function (a, b) {
        return b[language].length - a[language].length;
      }).map(function (token) {
        var normalized = token[language];
        if (!token.folded) return escapeRegExp(normalized);
        return Array.from(token.folded, function (letter) {
          return asciiVariants[letter] ? '[' + asciiVariants[letter] + ']' : escapeRegExp(letter);
        }).join('');
      }).filter(Boolean).join('|');
    }

    var trSource = highlightSource('tr');
    var enSource = highlightSource('en');
    var trPattern = trSource ? new RegExp(trSource, 'gu') : null;
    var enPattern = trPattern;
    if (enSource !== trSource) enPattern = enSource ? new RegExp(enSource, 'gu') : null;
    var tr = tokens.map(function (token) { return token.tr; }).join(' ');
    var en = tokens.map(function (token) { return token.en; }).join(' ');
    var compactTr = compactPhrase(tr);
    var compactEn = compactPhrase(en);
    var asciiCompact = /^[\x00-\x7f]{2,}$/.test(compactPhrase(text));
    return {
      text: text,
      tr: tr,
      compactTr: compactTr,
      compactEn: compactEn,
      compactAsciiTr: asciiCompact ? foldAscii(compactTr) : '',
      compactAsciiEn: asciiCompact ? foldAscii(compactEn) : '',
      symbolTerm: text && state.terms.find(function (entry) {
        return entry.symbolAliases && entry.symbolAliases.includes(text);
      }),
      tokens: tokens,
      trPattern: trPattern,
      enPattern: enPattern,
    };
  }

  function matchesCompactField(field, query) {
    var compact = field.english ? query.compactEn : query.compactTr;
    var ascii = field.english ? query.compactAsciiEn : query.compactAsciiTr;
    return Boolean((compact && field.compact === compact) || (ascii && field.compactAscii === ascii));
  }

  function matchesQuery(entry, query) {
    if (query.symbolTerm) {
      return entry === query.symbolTerm
        ? { field: searchField('symbol', query.text), whole: true } : null;
    }
    if (!query.tokens.length) return { field: null, whole: false };

    var compact = entry._searchFields.find(function (field) {
      return ['title', 'english', 'alias'].includes(field.source) && matchesCompactField(field, query);
    });
    var tokenFields = query.tokens.map(function (token) {
      return entry._searchFields.find(function (field) {
        var value = field.english ? token.en : token.tr;
        return (value && field.value.includes(value)) ||
          (token.folded && field.folded.includes(token.folded));
      });
    });

    // Prefer original text that already explains the match on the result.
    if (compact && (compact.visible || !tokenFields.every(function (field) { return field && field.visible; }))) {
      return { field: compact, whole: true };
    }
    if (tokenFields.every(Boolean)) {
      return {
        field: tokenFields.find(function (field) { return !field.visible; }) || tokenFields[0],
        whole: false,
      };
    }
    return null;
  }

  function computeFilteredTerms(query, letter) {
    var items = [];
    state.terms.forEach(function (entry) {
      if (letter && entry.letter !== letter) return;
      var match = matchesQuery(entry, query);
      if (match) items.push({ entry: entry, match: match });
    });

    return items.sort(function (a, b) {
      return state.sort === 'za'
        ? trCollator.compare(b.entry.term, a.entry.term)
        : trCollator.compare(a.entry.term, b.entry.term);
    });
  }

  function findDirectMatch(query) {
    if (query.symbolTerm || !query.compactTr) return query.symbolTerm || null;

    var best = null;
    var bestPriority = 0;
    state.terms.forEach(function (entry) {
      var priority = 0;
      var title = entry._searchFields[0];
      if (title.value === query.tr || matchesCompactField(title, query)) {
        priority = 3;
      } else if (entry._searchFields.some(function (field) {
        return field.source === 'english' && matchesCompactField(field, query);
      })) {
        priority = 2;
      } else if (entry._editorialAliases.includes(query.compactTr) ||
                 entry._editorialAliases.some(function (alias) {
                   return foldAscii(alias) === query.compactAsciiTr;
                 })) {
        priority = 1;
      }
      if (!priority || priority < bestPriority) return;
      if (priority === bestPriority) {
        var order = trCollator.compare(entry.term, best.term);
        if (order > 0 || (!order && entry.slug >= best.slug)) return;
      }
      best = entry;
      bestPriority = priority;
    });
    return best;
  }

  function updateStatusBar(count, directMatch) {
    var hasActiveControl = Boolean(state.query.trim() || state.letter);
    els.resetFiltersBtn.hidden = !hasActiveControl;

    var parts = [];
    if (state.query.trim()) {
      parts.push('"' + state.query.trim() + '" araması');
    }
    if (state.letter) {
      parts.push(state.letter + ' harfi');
    }

    var label = parts.length ? parts.join(' · ').toLocaleUpperCase('tr-TR') + ' İÇİN' : 'TOPLAM';
    var status = escapeHtml(label) + ' <strong>' + count + '</strong> TERİM LİSTELENİYOR';
    if (directMatch) {
      status += ' · <a class="results-shortcut" href="' + escapeHtml(buildTermHref(directMatch.slug)) +
        '">' + escapeHtml(directMatch.term) + ' maddesine git →</a>';
    }
    if (renderedStatus !== status) {
      els.resultsStatus.innerHTML = status;
      renderedStatus = status;
    }
  }

  function updateEmptyState(count, query) {
    els.emptyState.hidden = count !== 0;
    if (count) return;

    var allCount = state.letter && query.text ? computeFilteredTerms(query, null).length : 0;
    var description = allCount
      ? '"' + state.query.trim() + '" araması ' + state.letter +
        ' harfinde sonuç vermedi. Tüm harflerde ' + allCount + ' sonuç bulundu.'
      : 'Farklı bir yazım deneyebilir veya etkin filtreleri temizleyebilirsiniz.';
    if (els.emptyStateDesc.textContent !== description) els.emptyStateDesc.textContent = description;
    els.emptyResetBtn.textContent = allCount ? 'Tüm harflerde ara' : 'Aramayı ve filtreleri temizle';
    els.emptyResetBtn.dataset.keepQuery = allCount ? 'true' : 'false';
  }

  function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  /* Match normalized text while escaping and marking the original characters. */
  function highlightRanges(text, query, isEnglish) {
    var pattern = isEnglish ? query.enPattern : query.trPattern;
    if (!pattern) return [];

    var normalize = isEnglish ? normalizeEn : normalizeTr;
    var normalized = normalize(text);
    var matches = Array.from(normalized.matchAll(pattern));
    if (!matches.length) return [];

    var offsets = null;
    if (normalized.length !== text.length || text !== text.normalize('NFC')) {
      offsets = [];
      var segments = textSegmenter ? textSegmenter.segment(text) : text.matchAll(/\P{M}\p{M}*|\p{M}+/gu);
      for (var segment of segments) {
        var original = segment.segment || segment[0];
        var end = segment.index + original.length;
        var length = normalize(original).length;
        for (var i = 0; i < length; i += 1) {
          offsets.push({ start: segment.index, end: end });
        }
      }
      if (offsets.length !== normalized.length) return [];
    }

    var ranges = [];
    matches.forEach(function (match) {
      var start = offsets ? offsets[match.index].start : match.index;
      var matchEnd = match.index + match[0].length;
      var end = offsets ? offsets[matchEnd - 1].end : matchEnd;
      var last = ranges[ranges.length - 1];
      if (last && start < last.end) {
        last.end = Math.max(last.end, end);
      } else {
        ranges.push({ start: start, end: end });
      }
    });
    return ranges;
  }

  function markRanges(text, ranges) {
    var result = '';
    var lastIndex = 0;
    ranges.forEach(function (range) {
      result += escapeHtml(text.slice(lastIndex, range.start)) +
        '<mark class="search-hit">' + escapeHtml(text.slice(range.start, range.end)) + '</mark>';
      lastIndex = range.end;
    });
    return result + escapeHtml(text.slice(lastIndex));
  }

  function renderMatchText(text, query, isEnglish, wholeText) {
    var start = wholeText ? text.indexOf(wholeText) : -1;
    var ranges = start === -1
      ? highlightRanges(text, query, isEnglish)
      : [{ start: start, end: start + wholeText.length }];
    return markRanges(text, ranges);
  }

  function renderSnippet(text, ranges) {
    var first = ranges[0];
    var start = 0;
    if (first && first.start > 36) {
      var wordStart = text.lastIndexOf(' ', first.start - 20) + 1;
      start = wordStart >= first.start - 36 ? wordStart : first.start;
    }
    var limit = Math.max(start + 104, first ? first.end + 12 : 0);
    var end = text.length > limit ? text.lastIndexOf(' ', limit) : text.length;
    if (end <= start || (first && end < first.end)) end = Math.min(limit, text.length);

    var cropped = ranges.filter(function (range) {
      return range.start >= start && range.end <= end;
    }).map(function (range) {
      return { start: range.start - start, end: range.end - start };
    });
    return (start ? '…' : '') + markRanges(text.slice(start, end), cropped) + (end < text.length ? '…' : '');
  }

  function formatSearchResult(item, query) {
    var entry = item.entry;
    var field = item.match.field;
    var whole = item.match.whole && field && field.text;
    var title = renderMatchText(entry.term, query, false, field && field.source === 'title' ? whole : '');
    var english = renderMatchText(entry.englishRaw, query, true, field && field.source === 'english' ? whole : '');
    var summaryRanges = highlightRanges(entry.summaryText, query, false);
    var excerpt = summaryRanges.length ? renderSnippet(entry.summaryText, summaryRanges) : escapeHtml(entry.summaryText);

    if (field && !field.visible && (field.source !== 'symbol' || !summaryRanges.length)) {
      var labels = {
        alias: 'Eşleşen karşılık',
        summary: 'Tanım',
        note: 'Not',
        example: 'Örnek',
        footnote: 'Dipnot',
        symbol: 'Eşleşen işaret',
      };
      var context = whole ? markRanges(field.text, [{ start: 0, end: field.text.length }])
        : renderSnippet(field.text, highlightRanges(field.text, query, field.english));
      excerpt = '<span class="search-excerpt-text">' + excerpt + '</span>' +
        '<span class="search-match-context"><span class="search-match-label">' + labels[field.source] + ':</span> ' +
        (field.english ? '<span lang="en">' + context + '</span>' : context) + '</span>';
    }
    return { title: title, english: english, excerpt: excerpt };
  }

  function createCardElement(item, query) {
    var entry = item.entry;
    var card = document.createElement('article');
    card.className = 'term-card';
    card.dataset.slug = entry.slug;

    var href = buildTermHref(entry.slug);
    var formatted = formatSearchResult(item, query);

    card.innerHTML =
      '<div class="term-card-top">' +
      '  <div class="term-card-header">' +
      '    <h3 class="term-card-title">' +
      '      <a class="term-card-link" href="' + escapeHtml(href) + '" data-term-slug="' + escapeHtml(entry.slug) + '">' + formatted.title + '</a>' +
      '    </h3>' +
      '    <button class="term-card-copy-btn" type="button" data-copy-slug="' + escapeHtml(entry.slug) + '" aria-label="' + escapeHtml(entry.term) + ' bağlantısını kopyala" title="Bağlantıyı kopyala">' +
      '      <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '        <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path>' +
      '        <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path>' +
      '      </svg>' +
      '    </button>' +
      '  </div>' +
      '  <p class="term-english-line" lang="en">' + formatted.english + '</p>' +
      '  <p class="term-card-excerpt">' + formatted.excerpt + '</p>' +
      '</div>' +
      '<div class="term-card-footer">' +
      '  <span class="term-card-cta" aria-hidden="true">Detay →</span>' +
      '</div>';

    return card;
  }

  function createListRowElement(item, query) {
    var entry = item.entry;
    var row = document.createElement('article');
    row.className = 'term-list-row';
    row.dataset.slug = entry.slug;

    var href = buildTermHref(entry.slug);
    var formatted = formatSearchResult(item, query);

    row.innerHTML =
      '<div class="term-list-main">' +
      '  <h3 class="term-list-title">' +
      '    <a class="term-list-link" href="' + escapeHtml(href) + '" data-term-slug="' + escapeHtml(entry.slug) + '">' + formatted.title + '</a>' +
      '  </h3>' +
      '  <p class="term-list-english" lang="en">' + formatted.english + '</p>' +
      '</div>' +
      '<p class="term-list-excerpt">' + formatted.excerpt + '</p>' +
      '<div class="term-list-meta">' +
      '  <span class="term-list-arrow" aria-hidden="true">→</span>' +
      '</div>';

    return row;
  }

  function renderTerms() {
    var text = state.query.trim().normalize('NFC').replace(/\s+/g, ' ');
    if (!searchQuery || searchQuery.text !== text) searchQuery = prepareQuery(text);

    var items = computeFilteredTerms(searchQuery, state.letter);
    updateStatusBar(items.length, findDirectMatch(searchQuery));
    updateEmptyState(items.length, searchQuery);

    var shouldGroupByLetter = !text;
    var layout = JSON.stringify([state.view, shouldGroupByLetter, items.map(function (item) {
      return item.entry.slug;
    })]);
    if (renderedResults.layout === layout) {
      if (renderedResults.query !== text) {
        refreshHighlights(items, searchQuery);
        renderedResults.query = text;
      }
      return;
    }
    renderedResults = { layout: layout, query: text };
    els.dictionaryRoot.innerHTML = '';
    if (!items.length) return;

    var frag = document.createDocumentFragment();

    if (shouldGroupByLetter) {
      var groups = [];
      var groupMap = new Map();

      items.forEach(function (item) {
        var entry = item.entry;
        if (!groupMap.has(entry.letter)) {
          var group = { letter: entry.letter, items: [] };
          groupMap.set(entry.letter, group);
          groups.push(group);
        }
        groupMap.get(entry.letter).items.push(item);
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

        group.items.forEach(function (item) {
          container.appendChild(
            state.view === 'card'
              ? createCardElement(item, searchQuery)
              : createListRowElement(item, searchQuery)
          );
        });

        section.appendChild(container);
        frag.appendChild(section);
      });
    } else {
      var heading = document.createElement('h2');
      heading.className = 'sr-only';
      heading.textContent = 'Sözlük terimleri';
      frag.appendChild(heading);

      var flatContainer = document.createElement('div');
      flatContainer.className = state.view === 'card' ? 'dictionary-grid' : 'dictionary-list';

      items.forEach(function (item) {
        flatContainer.appendChild(
          state.view === 'card'
            ? createCardElement(item, searchQuery)
            : createListRowElement(item, searchQuery)
        );
      });

      frag.appendChild(flatContainer);
    }

    els.dictionaryRoot.appendChild(frag);
  }

  function refreshHighlights(items, query) {
    els.dictionaryRoot.querySelectorAll('article').forEach(function (article, index) {
      var formatted = formatSearchResult(items[index], query);
      var fields = [
        [article.querySelector('h3 a'), formatted.title],
        [article.querySelector('[lang="en"]'), formatted.english],
        [article.querySelector('.term-list-excerpt, .term-card-excerpt'), formatted.excerpt],
      ];
      fields.forEach(function (field) {
        if (field[0].innerHTML !== field[1]) field[0].innerHTML = field[1];
      });
    });
  }

  /* Discover Term Panel */
  function pickDiscovery() {
    if (!state.terms.length) return null;
    if (!state.discoverHistory) {
      try {
        var saved = JSON.parse(sessionStorage.getItem(DISCOVER_HISTORY_KEY));
        state.discoverHistory = Array.isArray(saved)
          ? saved.filter(function (slug) { return typeof slug === 'string'; }).slice(-8)
          : [];
      } catch (error) {
        state.discoverHistory = [];
      }
    }

    var history = state.discoverHistory;
    var pool = state.terms.filter(function (entry) { return !history.includes(entry.slug); });
    if (!pool.length) {
      var last = history[history.length - 1];
      history = state.terms.length > 1 ? [last] : [];
      pool = state.terms.filter(function (entry) { return !history.includes(entry.slug); });
    }
    var chosen = pool[Math.floor(Math.random() * pool.length)];
    state.discoverHistory = history.concat(chosen.slug).slice(-8);
    try {
      sessionStorage.setItem(DISCOVER_HISTORY_KEY, JSON.stringify(state.discoverHistory));
    } catch (error) {
      // The in-memory history still applies when storage is unavailable.
    }
    return chosen;
  }

  function openDiscoverPanel() {
    if (!els.discoverPanel) return;
    var chosen = pickDiscovery();
    if (!chosen) return;
    var opening = els.discoverPanel.hidden;
    var image = chosen.images && chosen.images[0];
    var href = buildTermHref(chosen.slug);

    els.discoverMediaLink.hidden = !image;
    els.discoverBody.classList.toggle('is-text-only', !image);
    els.discoverFrame.replaceChildren();
    if (image) {
      var img = document.createElement('img');
      img.src = './' + image.src;
      img.alt = image.alt || chosen.term;
      img.width = image.width;
      img.height = image.height;
      img.draggable = false;
      img.decoding = 'async';
      els.discoverMediaLink.href = href;
      els.discoverMediaLink.dataset.termSlug = chosen.slug;
      els.discoverFrame.appendChild(img);
    } else {
      els.discoverMediaLink.removeAttribute('href');
      delete els.discoverMediaLink.dataset.termSlug;
    }
    els.discoverTitleLink.href = href;
    els.discoverTitleLink.dataset.termSlug = chosen.slug;
    els.discoverCta.href = href;
    els.discoverCta.dataset.termSlug = chosen.slug;

    els.discoverTitleLink.textContent = chosen.term;
    els.discoverEnglish.textContent = chosen.englishRaw || '';
    els.discoverExcerpt.textContent = chosen.summaryText || '';

    els.discoverPanel.hidden = false;
    if (els.discoverBtn) {
      els.discoverBtn.setAttribute('aria-expanded', 'true');
    }
    if (opening) els.discoverTitle.focus();
    else announce(chosen.term + ' terimi keşif alanında gösteriliyor.');
  }

  function closeDiscoverPanel(restoreFocus) {
    if (!els.discoverPanel || els.discoverPanel.hidden) return;
    els.discoverPanel.hidden = true;
    if (els.discoverBtn) {
      els.discoverBtn.setAttribute('aria-expanded', 'false');
      if (restoreFocus) els.discoverBtn.focus();
    }
  }

  /* Filter reset */
  function resetFilters(keepQuery) {
    state.letter = null;
    if (!keepQuery) {
      state.query = '';
      els.searchInput.value = '';
      els.searchClear.hidden = true;
    }

    clearNavState();
    clearUrlQueryParams();
    closeDiscoverPanel();
    syncAlphabetBarSelection();
    renderTerms();
    els.searchInput.focus();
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
      if (hasQuery) {
        closeDiscoverPanel();
      }
      renderTerms();
    });

    els.searchInput.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && els.searchInput.value && els.discoverPanel.hidden) {
        e.preventDefault();
        els.searchInput.value = '';
        state.query = '';
        els.searchClear.hidden = true;
        renderTerms();
      }
    });

    els.searchClear.addEventListener('click', function () {
      els.searchInput.value = '';
      state.query = '';
      els.searchClear.hidden = true;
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

    els.resetFiltersBtn.addEventListener('click', function () {
      resetFilters(false);
    });
    els.emptyResetBtn.addEventListener('click', function () {
      resetFilters(els.emptyResetBtn.dataset.keepQuery === 'true');
    });
    els.resultsStatus.addEventListener('click', function (event) {
      if (event.target.closest('.results-shortcut')) saveNavState();
    });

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

    document.addEventListener('keydown', function (e) {
      if (e.defaultPrevented || e.isComposing) return;
      if (e.key === 'Escape' && !els.discoverPanel.hidden) {
        e.preventDefault();
        closeDiscoverPanel(true);
        return;
      }
      if (e.key.toLowerCase() !== 'k' || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
      e.preventDefault();
      els.searchInput.focus();
      els.searchInput.select();
    });

    // Sticky toolbar & Back-to-top visibility
    window.addEventListener(
      'scroll',
      function () {
        var y = window.scrollY || window.pageYOffset;
        if (els.toolbarWrapper && !mobileToolbar.matches) {
          var rect = els.toolbarWrapper.getBoundingClientRect();
          els.toolbarWrapper.classList.toggle('is-stuck', rect.top <= 1 && y > 120);
        }
        if (els.backToTopBtn) {
          els.backToTopBtn.hidden = y < 480;
        }
      },
      { passive: true }
    );
    mobileToolbar.addEventListener('change', function (event) {
      if (event.matches && els.toolbarWrapper) els.toolbarWrapper.classList.remove('is-stuck');
    });

    els.backToTopBtn.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    if (els.discoverBtn) {
      els.discoverBtn.addEventListener('click', openDiscoverPanel);
    }

    if (els.discoverShuffle) {
      els.discoverShuffle.addEventListener('click', openDiscoverPanel);
    }

    if (els.discoverClose) {
      els.discoverClose.addEventListener('click', function () {
        closeDiscoverPanel(true);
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
