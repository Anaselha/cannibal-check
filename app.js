const EXAMPLE = {
  text: `Query,Page,Clicks,Impressions,Position
running shoes for beginners,https://example.com/blog/first-running-shoes,84,2100,4.2
running shoes for beginners,https://example.com/shoes/beginner,61,1900,5.1
best beginner running shoes,https://example.com/blog/first-running-shoes,47,1500,5.0
best beginner running shoes,https://example.com/shoes/beginner,18,1100,7.6
how to choose running shoes,https://example.com/blog/first-running-shoes,95,2600,3.1
how to choose running shoes,https://example.com/blog/shoe-size-guide,12,900,8.4
running shoe size,https://example.com/blog/shoe-size-guide,140,3100,2.3
running shoe width,https://example.com/blog/shoe-size-guide,66,1400,2.9
trail running shoes,https://example.com/shoes/trail,120,2800,3.4
trail running shoes,https://example.com/shoes/trail#reviews,9,300,3.6
trail running shoes,https://example.com/blog/trail-or-road,11,410,9.8
trail or road shoes,https://example.com/blog/trail-or-road,58,1200,2.2
waterproof trail shoes,https://example.com/shoes/trail,33,1000,5.5
waterproof trail shoes,https://example.com/shoes/waterproof,31,950,5.7
waterproof running shoes,https://example.com/shoes/waterproof,72,1700,3.8
running socks,https://example.com/socks,40,800,3.0`,
  ignore: '', min: '100',
};
const BLANK = { text: '', ignore: '', min: '100' };

let state = storage.load() || structuredClone(EXAMPLE);
let found = { clashes: [], pairs: [] };
let view = 'pairs';

const short = (url) => { try { const u = new URL(url); return u.pathname + u.search; } catch { return url; } };

function update() {
  found = Core.analyse({ text: state.text, ignore: state.ignore, min: Number(state.min) || 0 });
  const wrong = state.text.trim() && found.missing.length > 0;
  $('data').setAttribute('aria-invalid', String(Boolean(wrong)));
  $('error').replaceChildren(...(wrong ? [message('error', `No column found for: ${found.missing.join(', ')}. The export needs the search and the page on the same line.`)] : []));
  render();
  storage.save(state);
}

const ADVICE = {
  merge: (p) => `Most searches of the second page also show the first one. If they answer the same need, merge them and redirect ${short(p.other)} to ${short(p.keep)}.`,
  separate: (p) => (p.searches.length > 1 || p.overlap < 1 ? `${short(p.other)} also has searches of its own. Keep both, give each a clear topic, and add a link from it to ${short(p.keep)}.` : `Only one search is shared. Link ${short(p.other)} to ${short(p.keep)}, then check again in a few weeks.`),
};

const pairView = () => found.pairs.map((p) => h('article', { class: 'clash pair' },
  h('div', {}, h('h3', {}, plural(p.searches.length, 'shared search', 'shared searches')),
    h('p', {}, h('strong', { title: p.keep }, short(p.keep)), h('span', { class: 'tag' }, 'More clicks')),
    h('p', { title: p.other }, short(p.other))),
  h('div', {}, h('p', {}, ADVICE[p.advice](p)),
    h('p', { class: 'note' }, p.searches.slice(0, 6).join(', ') + (p.searches.length > 6 ? ` and ${p.searches.length - 6} more` : '')))));

const searchView = () => found.clashes.map((c) => h('article', { class: 'clash' },
  h('div', { class: 'labels' }, h('h3', {}, c.query), h('p', { class: c.strong ? 'warn' : 'note' }, c.strong ? 'Split between pages' : 'One page leads clearly')),
  c.pages.map((p, i) => h('div', { class: i ? 'rival' : 'rival lead' }, h('p', { title: p.page }, i ? short(p.page) : h('strong', {}, short(p.page))),
    h('div', { class: 'track' }, h('i', { style: `width:${p.share * 100}%` })),
    h('p', { class: 'note num' }, `${Math.round(p.share * 100)}% seen, ${plural(p.clicks, 'click')}${p.position ? `, position ${p.position.toFixed(1)}` : ''}`)))));

function render() {
  if (!found.clashes.length) {
    $('result').replaceChildren(!found.total ? empty('Add your searches', 'You need the search and the page on the same line. The normal Search Console export does not have that: use Looker Studio, a Sheets add-on or the API.')
      : empty('No pages compete', `${plural(found.queries, 'search', 'searches')} checked. Each one has a single visible page.`));
    return;
  }
  const strong = found.clashes.filter((c) => c.strong).length;
  $('result').replaceChildren(
    h('div', { class: 'head' }, h('div', {}, h('h2', {}, `${plural(found.clashes.length, 'search has', 'searches have')} competing pages`),
      h('p', { class: 'note' }, `Out of ${fmt(found.queries)}. ${strong} really split between pages.`)),
    segmented([['pairs', 'By page'], ['searches', 'By search']], view, (v) => { view = v; render(); }, 'View')),
    ...(view === 'pairs' ? pairView() : searchView()));
}

function set(next) {
  state = next;
  $('data').value = state.text;
  $('ignore').value = state.ignore;
  $('min').value = state.min;
  update();
}

for (const [id, key] of [['data', 'text'], ['ignore', 'ignore'], ['min', 'min']]) $(id).addEventListener('input', () => { state[key] = $(id).value; update(); });
setupFile($('open'), $('data'), () => { state.text = $('data').value; update(); });
setupReset({ get: () => state, set, example: EXAMPLE, blank: BLANK });
setupExport(() => ({ formats: [
  { label: 'By page', file: 'competing-pages.csv', type: 'text/csv', text: found.pairs.length ? Core.pairsToCsv(found.pairs) : '' },
  { label: 'By search', file: 'competing-searches.csv', type: 'text/csv', text: found.clashes.length ? Core.toCsv(found.clashes) : '' },
] }));
set(state);
