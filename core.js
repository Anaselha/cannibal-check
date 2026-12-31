(function (root) {
  'use strict';

  // --- reading exports -------------------------------------------------------
  const plain = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\u2019/g, "'").replace(/\s+/g, ' ').trim();

  function parseCsv(text, sep, limit = Infinity) {
    const rows = [];
    let row = [];
    let cell = '';
    let quoted = false;
    for (let i = 0; i < text.length && rows.length < limit; i++) {
      const c = text[i];
      if (quoted) {
        if (c !== '"') cell += c;
        else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else if (c === '"' && !cell) quoted = true;
      else if (c === sep) { row.push(cell); cell = ''; }
      else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else if (c !== '\r') cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }

  // Reads 1,234.5 and 1 234,5 alike. "1,234" is taken as a thousand, "0,123" and "3,4" as decimals.
  function toNumber(value) {
    let s = String(value ?? '').replace(/[^\d.,-]/g, '').replace(/^[.,]+|[.,]+$/g, '');
    const comma = s.lastIndexOf(',');
    const dot = s.lastIndexOf('.');
    if (comma >= 0 && dot >= 0) s = comma > dot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    else if (comma >= 0) s = /^-?[1-9]\d{0,2}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
    else if (s.split('.').length > 2) s = s.replace(/\./g, '');
    return Number(s) || 0;
  }

  // Finds the header row by name, so extra columns, report titles and any separator are fine.
  function readTable(text, columns, required) {
    let best = { map: {}, size: 0 };
    for (const sep of ['\t', ',', ';']) {
      parseCsv(text, sep, 12).forEach((cells, at) => {
        const header = cells.map(plain);
        const map = {};
        for (const [key, names] of Object.entries(columns)) {
          const i = header.findIndex((name) => names.includes(name));
          if (i >= 0) map[key] = i;
        }
        const size = Object.keys(map).length;
        if (size > best.size) best = { map, size, sep, at };
      });
    }
    const missing = required.filter((key) => !(key in best.map));
    if (missing.length) return { rows: [], missing, map: best.map };
    const rows = parseCsv(text, best.sep).slice(best.at + 1)
      .filter((cells) => cells.some((c) => c.trim()) && !/^total ?:/.test(plain(cells[0])))
      .map((cells) => Object.fromEntries(Object.entries(best.map).map(([key, i]) => [key, (cells[i] || '').trim()])));
    return { rows, missing, map: best.map };
  }

  // A cell that starts like a formula gets a quote mark, so a spreadsheet shows it instead of running it.
  function csvLine(cells) {
    return cells.map((v) => {
      const s = typeof v === 'string' && /^[=+@-]/.test(v) ? "'" + v : String(v ?? '');
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    }).join(',');
  }
  // ---------------------------------------------------------------------------

  const COLUMNS = {
    query: ['query', 'queries', 'top queries', 'requete', 'requetes', 'requetes les plus frequentes', 'search term', 'keyword'],
    page: ['page', 'pages', 'top pages', 'landing page', 'url', 'address', 'pages les plus populaires'],
    clicks: ['clicks', 'clics', 'url clicks'],
    impressions: ['impressions', 'impr.'],
    position: ['position', 'average position', 'avg. position', 'position moyenne'],
  };
  const VISIBLE = 0.1; // a page with less than 10% of the impressions is noise

  // Search Console lists jump links (#section) as pages of their own. They are the same page.
  const pageOf = (url) => url.split('#')[0];

  function analyse({ text, ignore = '', min = 0 }) {
    const { rows, missing } = readTable(text, COLUMNS, ['query', 'page', 'clicks', 'impressions']);
    const words = ignore.split(',').map(plain).filter(Boolean);
    const queries = new Map();
    const searchesOf = new Map();
    for (const r of rows) {
      const query = r.query.toLowerCase();
      if (!query || !r.page || words.some((w) => plain(query).includes(w))) continue;
      const page = pageOf(r.page);
      if (!queries.has(query)) queries.set(query, new Map());
      const pages = queries.get(query);
      const p = pages.get(page) || { page, clicks: 0, impressions: 0, weight: 0 };
      const impressions = toNumber(r.impressions);
      p.clicks += toNumber(r.clicks);
      p.impressions += impressions;
      p.weight += toNumber(r.position) * impressions;
      pages.set(page, p);
      if (!searchesOf.has(page)) searchesOf.set(page, new Set());
      searchesOf.get(page).add(query);
    }

    const clashes = [];
    for (const [query, map] of queries) {
      const all = [...map.values()];
      const impressions = all.reduce((n, p) => n + p.impressions, 0);
      if (!impressions || impressions < min) continue;
      const pages = all.map((p) => ({ page: p.page, clicks: p.clicks, impressions: p.impressions, position: p.impressions ? p.weight / p.impressions : 0, share: p.impressions / impressions }))
        .filter((p) => p.share >= VISIBLE).sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions);
      if (pages.length < 2) continue;
      const split = Math.max(...pages.slice(1).map((p) => p.share));
      clashes.push({ query, impressions, clicks: all.reduce((n, p) => n + p.clicks, 0), pages, strong: split >= 0.3 });
    }
    clashes.sort((a, b) => b.strong - a.strong || b.impressions - a.impressions);
    return { clashes, pairs: pairUp(clashes, searchesOf), missing, total: rows.length, queries: queries.size };
  }

  // The same two pages often clash on many searches. That is one decision, not many.
  function pairUp(clashes, searchesOf) {
    const pairs = new Map();
    for (const c of clashes) {
      for (const rival of c.pages.slice(1)) {
        const names = [c.pages[0].page, rival.page].sort();
        const key = names.join('\n');
        const pair = pairs.get(key) || { names, searches: [], impressions: 0, clicks: { [names[0]]: 0, [names[1]]: 0 } };
        pair.searches.push(c.query);
        pair.impressions += c.impressions;
        for (const p of c.pages) if (p.page in pair.clicks) pair.clicks[p.page] += p.clicks;
        pairs.set(key, pair);
      }
    }
    return [...pairs.values()].map(({ names, searches, impressions, clicks }) => {
      const [keep, other] = clicks[names[1]] > clicks[names[0]] ? [names[1], names[0]] : names;
      const overlap = searches.length / searchesOf.get(other).size;
      return { keep, other, searches, impressions, overlap, advice: searches.length > 1 && overlap >= 0.5 ? 'merge' : 'separate' };
    }).sort((a, b) => b.searches.length - a.searches.length || b.impressions - a.impressions);
  }

  function toCsv(clashes) {
    return [csvLine(['search', 'page', 'role', 'share of impressions', 'impressions', 'clicks', 'position']),
      ...clashes.flatMap((c) => c.pages.map((p, i) => csvLine([c.query, p.page, i ? 'competing' : 'leading', Math.round(p.share * 100) + '%', p.impressions, p.clicks, p.position ? p.position.toFixed(1) : ''])))].join('\n');
  }

  function pairsToCsv(pairs) {
    return [csvLine(['page with more clicks', 'other page', 'advice', 'shared searches', 'searches']),
      ...pairs.map((p) => csvLine([p.keep, p.other, p.advice, p.searches.length, p.searches.join(' | ')]))].join('\n');
  }

  const api = { analyse, toCsv, pairsToCsv, pageOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Core = api;
})(typeof self !== 'undefined' ? self : this);
