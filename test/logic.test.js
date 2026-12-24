import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';

function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const find = (w, h, n) => L.SHAPES.findIndex((s) => s.w === w && s.h === h && s.cells.length === n);
const DOMINO = find(2, 1, 2);
const state = (board, over = {}) => ({
  board, color: 1, hand: [DOMINO, DOMINO, DOMINO], score: 0, combo: 0, idle: 0, blasted: 0, bestLines: 0, perfect: false, ...over,
});

test('rejects overlaps and out of bounds', () => {
  const g = state(L.emptyBoard());
  g.board[0] = 1;
  assert.equal(L.play(g, 0, 0, 0), null);
  assert.equal(L.play(g, 0, 0, 7), null);
  assert.equal(L.play(g, 0, -1, 0), null);
  assert.equal(g.score, 0);
});

test('clears a row and a column together', () => {
  const b = L.emptyBoard();
  for (let i = 0; i < 6; i++) b[i] = 1; // row 0, missing 6 and 7
  for (let i = 1; i < 8; i++) b[i * 8 + 7] = 1; // col 7, missing row 0
  b[3 * 8 + 3] = 1;
  const g = state(b);
  const res = L.play(g, 0, 0, 6);
  assert.equal(res.lines, 2);
  assert.equal(res.steps[0].cleared.length, 15);
  assert.equal(g.score, 2 + 80); // matches the reference video
  assert.equal(g.board.filter(Boolean).length, 1);
  assert.equal(g.board[7 * 8 + 3], 1); // the leftover block fell to the floor
});

test('a fall can complete another line and chain', () => {
  const b = L.emptyBoard();
  for (let c = 0; c < 6; c++) b[7 * 8 + c] = 1; // row 7, missing 6 and 7
  for (let c = 0; c < 6; c++) b[5 * 8 + c] = 1; // row 5 floats over a gap...
  b[4 * 8 + 6] = b[3 * 8 + 7] = 1; // ...and these two complete it once everything falls
  const g = state(b);
  const res = L.play(g, 0, 7, 6);
  assert.deepEqual(res.steps.map((s) => s.count), [1, 1]);
  assert.equal(res.bonus, 20 + 20 * 2 + L.PERFECT_BONUS);
  assert.equal(res.perfect, true);
});

test('detects a perfect clear', () => {
  const b = L.emptyBoard();
  for (let i = 0; i < 6; i++) b[i] = 1;
  assert.equal(L.play(state(b), 0, 0, 6).perfect, true);
});

test('combo survives three idle moves, not four', () => {
  const g = state(L.emptyBoard(), { combo: 1 });
  for (let i = 0; i < 3; i++) {
    g.hand = [DOMINO, DOMINO, DOMINO];
    L.play(g, 0, i, 0);
  }
  assert.equal(g.combo, 1);
  g.hand = [DOMINO, DOMINO, DOMINO];
  L.play(g, 0, 3, 0);
  assert.equal(g.combo, 0);
});

test('game over when nothing in hand fits', () => {
  const g = state(new Array(64).fill(1));
  assert.equal(L.isOver(g), true);
  g.board[10] = g.board[11] = 0;
  assert.equal(L.isOver(g), false);
});

test('opening boards have no full line and a playable hand; deals are solvable', () => {
  const solvable = (board, hand) =>
    !hand.length || hand.some((s, i) => L.placements(board, L.SHAPES[s]).some(([r, c]) =>
      solvable(L.drop(board, L.SHAPES[s], r, c, 1).board, hand.filter((_, j) => j !== i))));
  for (let seed = 0; seed < 100; seed++) {
    const g = L.newGame(seeded(seed));
    assert.equal(L.fullLines(g.board).count, 0);
    assert.ok(solvable(g.board, g.hand), `seed ${seed}`);
  }
});

test('random games end without breaking invariants', () => {
  for (let seed = 0; seed < 50; seed++) {
    const rng = seeded(seed);
    const g = L.newGame(rng);
    let moves = 0;
    while (!L.isOver(g) && moves < 2000) {
      const opts = g.hand.flatMap((s, slot) =>
        s === null ? [] : L.placements(g.board, L.SHAPES[s]).map((p) => [slot, ...p]));
      const before = g.score;
      assert.ok(L.play(g, ...opts[Math.floor(rng() * opts.length)], rng));
      assert.ok(g.score > before);
      assert.equal(L.fullLines(g.board).count, 0);
      moves++;
    }
    assert.ok(moves < 2000);
  }
});

test('levels up every LINES_PER_LEVEL lines', () => {
  const b = L.emptyBoard();
  for (let i = 0; i < 6; i++) b[56 + i] = 1;
  const g = state(b, { blasted: L.LINES_PER_LEVEL - 1 });
  assert.equal(L.levelOf(g), 1);
  assert.equal(L.play(g, 0, 7, 6).levelUp, true);
  assert.equal(L.levelOf(g), 2);
});
