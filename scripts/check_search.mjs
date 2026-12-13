import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const { terms } = JSON.parse(read('../dist/data/sozluk.json'));
const source = read('../dist/app.js');
const bootstrap = /  init\(\);\s*\}\)\(\);\s*$/;
assert.match(source, bootstrap, 'app.js bootstrap hook');
const instrumented = source.replace(bootstrap, '  return { state, indexTerms, prepareQuery, computeFilteredTerms, formatSearchResult, createCardElement, createListRowElement, bindEvents, renderTerms, updateEmptyState, pickDiscovery };\n})();');

function loadApp(storage) {
  const elements = new Map();
  const handlers = new Map();
  const document = {
    querySelectorAll: () => [],
    addEventListener(type, handler) { handlers.set(type, handler); },
    createElement(tag) {
      const classes = new Set();
      return {
        tag, dataset: {}, children: [], events: new Map(),
        classList: {
          contains: (name) => classes.has(name),
          toggle(name, active) { if (active) classes.add(name); else classes.delete(name); },
        },
        addEventListener(type, handler) { this.events.set(type, handler); },
        setAttribute(name, value) { this[name] = value; },
        removeAttribute(name) { delete this[name]; },
        querySelector: () => null,
        querySelectorAll: () => [],
        appendChild(child) { this.children.push(child); },
        replaceChildren() { this.children = []; },
        focus() { document.activeElement = this; },
      };
    },
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, document.createElement(id));
      return elements.get(id);
    },
  };
  document.createDocumentFragment = () => document.createElement('fragment');
  document.getElementById('discover-panel').hidden = true;
  const math = Object.create(Math);
  math.random = () => 0;
  const window = {
    matchMedia: () => ({ addEventListener() {} }),
    location: { search: '' },
    addEventListener() {},
    setTimeout(fn) { fn(); },
  };
  const app = vm.runInNewContext(instrumented, { document, window, sessionStorage: storage, Math: math });
  app.state.terms = app.indexTerms(terms);
  return { app, elements, document, handlers, math };
}

const lookup = (app, text, letter = null) =>
  app.computeFilteredTerms(app.prepareQuery(text.trim().normalize('NFC').replace(/\s+/g, ' ')), letter);

const store = new Map();
const storage = {
  getItem: (key) => store.get(key) ?? null,
  setItem: (key, value) => store.set(key, value),
  removeItem: (key) => store.delete(key),
};
const { app, elements, document, handlers, math } = loadApp(storage);
const slugs = (items) => Array.from(items, (item) => item.entry.slug);

for (const [query, slug] of Object.entries({
  'yazi-tipi': 'yazitipi-font', xyuksekligi: 'x-yuksekligi', 'satir-araligi': 'satirlama',
  'harf-araligi': 'harf-dosemesi', 'taban-cizgisi': 'taban-hatti-zemin',
  '-': 'tire', '‐': 'tire', '–': 'orta-tire', '—': 'uzun-tire', '˘': 'tac',
})) {
  assert.deepEqual(slugs(lookup(app, query)), [slug], query);
}
for (const query of ['cizgi', 'çizgi', 'çizgi']) {
  assert.deepEqual(slugs(lookup(app, query)), slugs(lookup(app, 'çizgi')), query);
}
for (const [query, normalized] of [['I', 'ı'], ['ı', 'ı'], ['İ', 'i'], ['i', 'i']]) {
  const [token] = app.prepareQuery(query).tokens;
  assert.equal(token.tr, normalized, query);
  assert.equal(token.folded, '', query);
}

app.bindEvents();
app.state.query = 'baseline';
app.state.letter = 'K';
const input = elements.get('search-input');
input.value = 'baseline';
app.renderTerms();
assert.deepEqual(slugs(lookup(app, 'baseline', 'K')), []);
assert.equal(elements.get('empty-state-desc').textContent,
  '"baseline" araması K harfinde sonuç vermedi. Tüm harflerde 2 sonuç bulundu.');
elements.get('empty-reset-btn').events.get('click')();
assert.equal(app.state.query, 'baseline');
assert.equal(app.state.letter, null);
assert.equal(document.activeElement, input);
assert.deepEqual(slugs(lookup(app, 'baseline')), ['ana-hat', 'taban-hatti-zemin']);
app.state.sort = 'za';
assert.deepEqual(slugs(lookup(app, 'baseline')), ['taban-hatti-zemin', 'ana-hat']);
app.state.sort = 'az';
input.value = 'sonuçsuzsorgu';
input.events.get('input')();
assert.equal(elements.get('empty-reset-btn').dataset.keepQuery, 'false');
assert.match(elements.get('empty-state-desc').textContent, /^Farklı bir yazım/);

const marked = (value) => Array.from(value.matchAll(/<mark class="search-hit">(.*?)<\/mark>/g), (m) => m[1]);
const report = [];
for (const query of ['İtalik', 'Bringhurst', 'kontrast', 'kâse', 'sans-serif', 'cap-height', 'smallcaps', 'inktrap']) {
  const prepared = app.prepareQuery(query);
  for (const item of lookup(app, query)) {
    const { title, english, excerpt } = app.formatSearchResult(item, prepared);
    const [summary, context = ''] = excerpt.split('<span class="search-match-context">');
    const visible = [...marked(title), ...marked(english), ...marked(summary)];
    assert(visible.length || marked(context).length, query + ' / ' + item.entry.term);
    for (const render of [app.createCardElement, app.createListRowElement]) {
      const output = render(item, prepared).innerHTML;
      assert(output.includes(excerpt) && output.includes(title) && output.includes(english));
    }
    if (query === 'Bringhurst') {
      assert.equal(item.match.field.source, 'footnote');
      assert.match(context, /Dipnot:/);
    }
    if (['sans-serif', 'cap-height', 'smallcaps', 'inktrap'].includes(query)) {
      assert(['title', 'english'].includes(item.match.field.source), query);
      assert(marked(title).length || marked(english).length, query);
      assert.equal(context, '');
    }
    report.push({ query, term: item.entry.term, source: item.match.field.source,
      visible, context: context ? context.replace(/<\/?(?!mark\b)[a-z][^>]*>/g, '') : '' });
  }
}
assert(report.some((row) => row.query === 'İtalik' && row.term === 'Eğik' && row.source === 'alias'));
assert(report.some((row) => row.query === 'kontrast' && row.source === 'note' && row.context.includes('Not:')));

app.state.terms = app.indexTerms([{
  ...terms[0], summaryText: 'güvenli', paragraphs: [], senses: [],
  examples: [{ text: 'Başvuru örneği.' }],
  notes: [{ text: '<script>parola</script> & metin' }], englishList: [], footnotes: [],
}]);
const escaped = app.formatSearchResult(lookup(app, 'parola')[0], app.prepareQuery('parola')).excerpt;
assert.match(escaped, /&lt;script&gt;<mark class="search-hit">parola<\/mark>&lt;\/script&gt; &amp;/);
const example = lookup(app, 'Başvuru')[0];
assert.equal(example.match.field.source, 'example');
assert.match(app.formatSearchResult(example, app.prepareQuery('Başvuru')).excerpt, /Örnek:.*<mark/);
app.state.terms = app.indexTerms(terms);

assert.equal(app.state.terms.length, terms.length);
const discover = elements.get('discover-term-btn');
const shuffle = elements.get('discover-shuffle');
const media = elements.get('discover-media-link');
const frame = elements.get('discover-frame');
const panel = elements.get('discover-panel');
const selected = () => elements.get('discover-title-link').dataset.termSlug;
math.random = () => (terms.findIndex((term) => term.images.length) + 0.5) / terms.length;
discover.events.get('click')();
assert.equal(document.activeElement, elements.get('discover-title'));
assert.equal(media.hidden, false);
assert.match(frame.children[0].src, /^\.\/assets\//);
const textOnly = terms.find((term) => !term.images.length);
const eligible = terms.filter((term) => term.slug !== selected());
math.random = () => (eligible.indexOf(textOnly) + 0.5) / eligible.length;
shuffle.focus();
shuffle.events.get('click')();
assert.equal(selected(), textOnly.slug);
assert.equal(media.hidden, true);
assert.equal(media.href, undefined);
assert.equal(frame.children.length, 0);
assert(elements.get('discover-panel-body').classList.contains('is-text-only'));
assert.equal(document.activeElement, shuffle);
handlers.get('keydown')({ key: 'Escape', preventDefault() {} });
assert.equal(panel.hidden, true);
assert.equal(document.activeElement, discover);

const historyKey = [...store.keys()].find((key) => key.endsWith('discover-history'));
let last = JSON.parse(store.get(historyKey));
for (let i = 0; i < 18; i++) {
  const slug = app.pickDiscovery().slug;
  assert(!last.includes(slug), 'no repeat within the last eight results');
  last = JSON.parse(store.get(historyKey));
  assert(last.length <= 8 && last.at(-1) === slug);
}
assert(!last.includes(loadApp(storage).app.pickDiscovery().slug), 'history persists across reload');

const denied = () => { throw new Error('sessionStorage unavailable'); };
const offline = loadApp({ getItem: denied, setItem: denied }).app;
const memory = Array.from({ length: 8 }, () => offline.pickDiscovery().slug);
assert.equal(new Set(memory).size, 8);
assert(!memory.includes(offline.pickDiscovery().slug));
const small = loadApp(storage).app;
small.state.terms = small.state.terms.slice(0, 2);
small.state.discoverHistory = Array.from(small.state.terms, (entry) => entry.slug);
assert.equal(small.pickDiscovery().slug, small.state.terms[0].slug, 'exhausted pool avoids the last item');

if (process.argv.includes('--report')) console.log(JSON.stringify(report, null, 2));
console.log('SEARCH OK: sorgular, eşleşme kaynağı, sıralama, sıfır sonuç ve keşif akışı.');
