const test = require('node:test');
const assert = require('node:assert/strict');
const { analyse, toCsv, pairsToCsv } = require('../core.js');

const HEAD = 'Query,Page,Clicks,Impressions,Position\n';
const run = (rows, more = {}) => analyse({ text: HEAD + rows.join('\n'), ...more });

test('two visible pages for one search compete, the one with more clicks leads', () => {
  const { clashes } = run(['a,/x,5,500,4', 'a,/y,9,400,6']);
  assert.equal(clashes.length, 1);
  assert.deepEqual(clashes[0].pages.map((p) => p.page), ['/y', '/x']);
  assert.equal(clashes[0].strong, true);
});

test('a page under 10% of the impressions is ignored', () => assert.equal(run(['a,/x,50,1000,2', 'a,/y,0,50,30']).clashes.length, 0));

test('jump links count as the same page', () => {
  assert.equal(run(['a,/x,5,500,4', 'a,/x#faq,5,500,4']).clashes.length, 0);
});

test('a clear leader is a mild case', () => assert.equal(run(['a,/x,50,800,2', 'a,/y,2,200,9']).clashes[0].strong, false));

test('position is weighted by impressions', () => {
  const { clashes } = run(['a,/x,5,300,2', 'a,/x#b,5,100,6', 'a,/y,1,400,9']);
  assert.equal(clashes[0].pages[0].position, 3);
});

test('advises a merge only when most searches of the other page are shared', () => {
  const shared = ['a,/x,9,500,4', 'a,/y,5,500,4', 'b,/x,9,500,4', 'b,/y,5,500,4'];
  assert.equal(run(shared).pairs[0].advice, 'merge');
  const own = ['c,/y,1,100,3', 'd,/y,1,100,3', 'e,/y,1,100,3'];
  const pair = run([...shared, ...own]).pairs[0];
  assert.equal(pair.advice, 'separate');
  assert.deepEqual([pair.keep, pair.other], ['/x', '/y']);
});

test('the same two pages make one pair, whichever leads', () => {
  const { pairs } = run(['a,/x,9,500,4', 'a,/y,5,500,4', 'b,/x,1,500,4', 'b,/y,30,500,4']);
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0].keep, '/y');
});

test('leaves out brand words and small searches', () => {
  const rows = ['brand a,/x,5,500,4', 'brand a,/y,5,500,4', 'b,/x,1,20,4', 'b,/y,1,20,4'];
  assert.equal(run(rows, { ignore: 'Brand', min: 100 }).clashes.length, 0);
});

test('asks for the page column', () => assert.deepEqual(analyse({ text: 'Query,Clicks,Impressions\na,1,2' }).missing, ['page']));

test('exports one line per page and per pair', () => {
  const { clashes, pairs } = run(['a,/x,5,500,4', 'a,/y,3,500,6']);
  assert.equal(toCsv(clashes).split('\n')[2], 'a,/y,competing,50%,500,3,6.0');
  assert.equal(pairsToCsv(pairs).split('\n')[1], '/x,/y,separate,1,a');
});
