// Pure game rules: no DOM, no timers. `rng` is injectable for tests.
export const SIZE = 8;
export const COLORS = 7;
// A combo survives this many placements in a row without a clear.
export const COMBO_GRACE = 3;
export const PERFECT_BONUS = 300;

const LINE_POINTS = [0, 20, 80, 220, 440, 720, 1050];

const FAMILIES = [
  [3, ['11', '1/1']],
  [4, ['111', '1/1/1']],
  [4, ['1111', '1/1/1/1']],
  [3, ['11111', '1/1/1/1/1']],
  [4, ['11/11']],
  [4, ['111/111', '11/11/11']],
  [2, ['111/111/111']],
  [3, ['10/11', '01/11', '11/10', '11/01']],
  [5, ['100/111', '001/111', '111/100', '111/001', '10/10/11', '01/01/11', '11/10/10', '11/01/01']],
  [3, ['100/100/111', '001/001/111', '111/100/100', '111/001/001']],
  [3, ['010/111', '111/010', '10/11/10', '01/11/01']],
  [3, ['110/011', '011/110', '10/11/01', '01/11/10']],
  [2, ['10/01', '01/10']],
  [1.5, ['100/010/001', '001/010/100']],
];

export const SHAPES = FAMILIES.flatMap(([weight, defs]) =>
  defs.map((def) => {
    const rows = def.split('/');
    const cells = [];
    rows.forEach((row, r) => [...row].forEach((v, c) => v === '1' && cells.push([r, c])));
    return { cells, w: rows[0].length, h: rows.length, weight: weight / defs.length };
  }),
);

export const emptyBoard = () => new Array(SIZE * SIZE).fill(0);

export function canPlace(board, shape, row, col) {
  return shape.cells.every(([r, c]) => {
    const y = row + r;
    const x = col + c;
    return y >= 0 && x >= 0 && y < SIZE && x < SIZE && !board[y * SIZE + x];
  });
}

export function placements(board, shape) {
  const out = [];
  for (let r = 0; r <= SIZE - shape.h; r++)
    for (let c = 0; c <= SIZE - shape.w; c++) if (canPlace(board, shape, r, c)) out.push([r, c]);
  return out;
}

export const fitsAnywhere = (board, shape) => placements(board, shape).length > 0;

export function fullLines(board) {
  const rows = [];
  const cols = [];
  for (let i = 0; i < SIZE; i++) {
    let row = true;
    let col = true;
    for (let j = 0; j < SIZE; j++) {
      if (!board[i * SIZE + j]) row = false;
      if (!board[j * SIZE + i]) col = false;
    }
    if (row) rows.push(i);
    if (col) cols.push(i);
  }
  return { rows, cols, count: rows.length + cols.length };
}

export function lineCells({ rows, cols }) {
  const set = new Set();
  for (let i = 0; i < SIZE; i++) {
    rows.forEach((r) => set.add(r * SIZE + i));
    cols.forEach((c) => set.add(i * SIZE + c));
  }
  return [...set];
}

/** Drops a shape and clears lines. Returns the new board; the input is untouched. */
export function drop(board, shape, row, col, color) {
  const next = board.slice();
  shape.cells.forEach(([r, c]) => (next[(row + r) * SIZE + col + c] = color));
  const lines = fullLines(next);
  const cleared = lineCells(lines).map((i) => ({ i, color: next[i] }));
  cleared.forEach(({ i }) => (next[i] = 0));
  return { board: next, lines: lines.count, cleared };
}

export const linePoints = (lines, combo) =>
  LINE_POINTS[Math.min(lines, LINE_POINTS.length - 1)] * Math.max(1, combo);

function weighted(list, rng) {
  let n = rng() * list.reduce((sum, s) => sum + s.weight, 0);
  for (const s of list) if ((n -= s.weight) <= 0) return s;
  return list[list.length - 1];
}

function bestDrop(board, shape, spots, rng) {
  let best = null;
  for (const [r, c] of spots) {
    const result = drop(board, shape, r, c, 1);
    const value = result.lines + rng() * 0.5;
    if (!best || value > best.value) best = { ...result, value };
  }
  return best;
}

/**
 * Deals three pieces that can all be placed in at least one order (as long as
 * something still fits). Line-clearing pieces get rarer as the score grows.
 */
export function deal(board, score, rng = Math.random) {
  const help = Math.max(0.2, 0.65 - score / 20000);
  let sim = board;
  const hand = [];
  for (let n = 0; n < 3; n++) {
    const options = SHAPES.map((shape) => ({ shape, weight: shape.weight, spots: placements(sim, shape) }))
      .filter((o) => o.spots.length);
    if (!options.length) {
      hand.push(weighted(SHAPES, rng));
      continue;
    }
    let pool = options;
    if (rng() < help) {
      const clearing = options.filter((o) => o.spots.some(([r, c]) => drop(sim, o.shape, r, c, 1).lines));
      if (clearing.length) pool = clearing;
    }
    const pick = weighted(pool, rng);
    hand.push(pick.shape);
    sim = bestDrop(sim, pick.shape, pick.spots, rng).board;
  }
  for (let i = 2; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [hand[i], hand[j]] = [hand[j], hand[i]];
  }
  return hand.map((shape) => SHAPES.indexOf(shape));
}

/** Opening board: mostly filled, like the original, but never with a complete line. */
export function openingBoard(color, rng = Math.random) {
  const board = emptyBoard().map(() => (rng() < 0.8 ? color : 0));
  for (let i = 0; i < SIZE; i++) {
    board[i * SIZE + Math.floor(rng() * SIZE)] = 0;
    board[Math.floor(rng() * SIZE) * SIZE + i] = 0;
  }
  return board;
}

export function newGame(color, rng = Math.random) {
  const board = openingBoard(color, rng);
  return { board, color, hand: deal(board, 0, rng), score: 0, combo: 0, idle: 0, bestLines: 0, perfect: false };
}

/** Plays hand[slot] at row/col, mutating `game`. Returns what happened, or null if illegal. */
export function play(game, slot, row, col, rng = Math.random) {
  const shape = SHAPES[game.hand[slot]];
  if (!shape || !canPlace(game.board, shape, row, col)) return null;
  const { board, lines, cleared } = drop(game.board, shape, row, col, game.color);
  let bonus = 0;
  let perfect = false;
  if (lines) {
    game.combo++;
    game.idle = 0;
    bonus = linePoints(lines, game.combo);
    perfect = board.every((v) => !v);
    if (perfect) bonus += PERFECT_BONUS;
  } else if (++game.idle > COMBO_GRACE) {
    game.combo = 0;
  }
  game.board = board;
  game.score += shape.cells.length + bonus;
  game.bestLines = Math.max(game.bestLines, lines);
  game.perfect ||= perfect;
  game.hand[slot] = null;
  const dealt = game.hand.every((s) => s === null);
  if (dealt) game.hand = deal(board, game.score, rng);
  return { shape, lines, cleared, bonus, perfect, dealt, combo: game.combo, over: isOver(game) };
}

export const isOver = (game) =>
  !game.hand.some((s) => s !== null && fitsAnywhere(game.board, SHAPES[s]));
