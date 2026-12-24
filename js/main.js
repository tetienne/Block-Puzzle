import { SIZE, SHAPES, LINES_PER_LEVEL, newGame, levelOf, play, canPlace, fitsAnywhere, isOver, drop, emptyBoard } from './logic.js';
import { sfx, setSound, setVoice, unlock } from './audio.js';
import { WORLDS, worldOf, worldSprite, makeSprite, bevel, paintScene, drawAmbience } from './worlds.js';
import * as FX from './effects.js';

const $ = (id) => document.getElementById(id);
const canvas = $('canvas');
const g2d = canvas.getContext('2d');
const backdrop = $('backdrop');
const bg2d = backdrop.getContext('2d');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Multicoloured tiles of the opening and game-over waves: face, light (top), side, dark (bottom)
const TILES = [
  ['#e3182f', '#ff7d86', '#c51028', '#8d0719'],
  ['#1f55f0', '#7fa6ff', '#1642c8', '#0b2684'],
  ['#2fb4f5', '#a5e4ff', '#1c94d3', '#0d6396'],
  ['#1fae3a', '#7fe58f', '#168c2c', '#0a5c1a'],
  ['#f2b71c', '#ffe68a', '#d1960d', '#8f6304'],
  ['#f2741c', '#ffb983', '#cf5a0c', '#8f3a04'],
  ['#8047e6', '#c3a1ff', '#6630c4', '#411a86'],
];

/* ---------- storage ---------- */
const store = {
  get(key, fallback) {
    try { return JSON.parse(localStorage.getItem('block-puzzle:' + key)) ?? fallback; } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem('block-puzzle:' + key, JSON.stringify(value)); } catch { /* private mode */ }
  },
};
function savedGame() {
  const s = store.get('game', null);
  const ok = s && Array.isArray(s.board) && s.board.length === SIZE * SIZE 
    && Array.isArray(s.hand) && s.hand.length === 3 && s.hand.every((h) => h === null || SHAPES[h])
    && Number.isFinite(s.score);
  if (ok) s.blasted ??= 0; // saves from before levels existed
  return ok && !isOver(s) ? s : null;
}

/* ---------- state ---------- */
let game;
let best = store.get('best', 0);
let startBest = best;
let settings = { sound: true, vibration: true, ...store.get('settings', {}) };
let mode = 'intro'; // intro | play | ending | end
let modeStart = 0;
let intro = [];
let drag = null;
let homing = null; // piece flying back to the tray
let landing = null; // cells just placed, for the squash
let seq = null; // blast > fall > blast... animation; game.board already holds the result
let warp = null; // circular wipe to the next world
let world = WORLDS[0];
let impacts = [];
let dealtAt = 0;
let shownScore = 0;
let scoreAnim = null;
let shake = { until: 0, power: 0 };
let punch = 0; // board zoom kick
let last = 0;
let endTimer;

const now = () => performance.now();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const vibrate = (p) => settings.vibration && navigator.userActivation?.hasBeenActive !== false && navigator.vibrate?.(p);
const fmt = (n) => n.toLocaleString('en-US');
const hueAt = (dx, dy) => world.hue[0] - ((dx - dy) / 14) * world.hue[1];

/* ---------- layout ---------- */
let L = {};
let tiles = [];
const looks = new Map(); // world -> { sprite, scene }, built on demand for the current size
function look(w) {
  if (!looks.has(w)) looks.set(w, { sprite: worldSprite(w, Math.ceil(L.cell * L.dpr)), scene: paintScene(w, L.W, L.H, L.dpr) });
  return looks.get(w);
}
function layout() {
  const { width: W, height: H } = canvas.getBoundingClientRect();
  if (!W || !H) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  for (const c of [canvas, backdrop]) {
    c.width = Math.round(W * dpr);
    c.height = Math.round(H * dpr);
  }
  const cell = Math.floor((W * 0.89) / SIZE);
  const size = cell * SIZE;
  L = { W, H, dpr, cell, size, x: (W - size) / 2, y: H * 0.25, small: cell * 0.5 };
  L.trayY = L.y + size + (H - L.y - size) * 0.42;
  $('praise').style.top = `${L.y + size * 0.42}px`;
  looks.clear();
  tiles = TILES.map((p) => makeSprite(Math.ceil(cell * dpr), (g, s) => bevel(g, s, p)));
}

/* ---------- drawing ---------- */
// During a warp each block changes look as the wipe reaches it.
function spriteAt(x, y) {
  return look(warp && Math.hypot(x - warp.x, y - warp.y) > warp.r ? warp.from : world).sprite;
}
function block(x, y, size, alpha = 1, sprite = spriteAt(x, y)) {
  g2d.globalAlpha = alpha;
  g2d.drawImage(sprite, x, y, size, size);
  g2d.globalAlpha = 1;
}
function veil(x, y, size, color) {
  g2d.fillStyle = color;
  g2d.fillRect(x, y, size, size);
}
function shapeAt(shape, x, y, size, alpha) {
  for (const [r, c] of shape.cells) block(x + c * size, y + r * size, size, alpha);
}
const slotX = (i) => L.W * [0.2, 0.5, 0.8][i];
function trayPos(shape, i) {
  return { x: slotX(i) - (shape.w * L.small) / 2, y: L.trayY - (shape.h * L.small) / 2 };
}
const cellXY = (i) => [L.x + (i % SIZE) * L.cell, L.y + Math.floor(i / SIZE) * L.cell];

function drawBackdrop(t) {
  const { W, H, dpr } = L;
  bg2d.setTransform(dpr, 0, 0, dpr, 0, 0);
  bg2d.drawImage(look(warp ? warp.from : world).scene, 0, 0, W, H);
  if (warp) {
    bg2d.save();
    bg2d.beginPath();
    bg2d.arc(warp.x, warp.y, warp.r, 0, Math.PI * 2);
    bg2d.clip();
    bg2d.drawImage(look(world).scene, 0, 0, W, H);
    bg2d.restore();
  }
  drawAmbience(bg2d, world, W, H, calm ? 0 : t);
}

// Blocks around an impact dip and wobble like jelly.
function wobble(r, c, t) {
  let dy = 0;
  for (const p of impacts) {
    const d = Math.hypot(r - p.r, c - p.c);
    const s = (t - p.t) / 1000 - d * 0.022;
    if (s > 0) dy += (p.power * L.cell * Math.sin(s * 34) * Math.exp(-s * 11)) / (1 + d * 0.6);
  }
  return dy;
}

function render(t, dt) {
  const { cell, size, x: bx, y: by, dpr } = L;
  drawBackdrop(t);
  g2d.setTransform(dpr, 0, 0, dpr, 0, 0);
  g2d.clearRect(0, 0, L.W, L.H);
  g2d.save();
  if (!calm) {
    const left = clamp((shake.until - t) / 450, 0, 1);
    const k = left * left * shake.power * cell;
    const zoom = 1 + punch;
    punch *= Math.exp(-dt * 9);
    const cx = bx + size / 2;
    const cy = by + size / 2;
    g2d.translate(cx + (Math.random() - 0.5) * k, cy + (Math.random() - 0.5) * k);
    g2d.scale(zoom, zoom);
    g2d.translate(-cx, -cy);
  }

  if (game.combo > 1 && mode === 'play') {
    g2d.globalCompositeOperation = 'lighter';
    const heat = Math.min(game.combo, 8);
    for (let i = 3; i > 0; i--) {
      g2d.strokeStyle = `hsl(${(t / 12) % 360} 100% 60% / ${0.1 + heat * 0.03})`;
      g2d.lineWidth = i * (3 + heat) + Math.sin(t / 130) * 3;
      g2d.strokeRect(bx - 4, by - 4, size + 8, size + 8);
    }
    g2d.globalCompositeOperation = 'source-over';
  }
  g2d.fillStyle = '#0006';
  g2d.fillRect(bx - 4, by - 4, size + 8, size + 8);
  g2d.fillStyle = (warp ? warp.from : world).board;
  g2d.fillRect(bx, by, size, size);
  if (warp) {
    g2d.save();
    g2d.beginPath();
    g2d.rect(bx, by, size, size);
    g2d.clip();
    g2d.fillStyle = world.board;
    g2d.beginPath();
    g2d.arc(warp.x, warp.y, warp.r, 0, Math.PI * 2);
    g2d.fill();
    g2d.restore();
  }
  g2d.strokeStyle = world.grid;
  g2d.lineWidth = 1;
  g2d.beginPath();
  for (let i = 1; i < SIZE; i++) {
    g2d.moveTo(bx + i * cell, by); g2d.lineTo(bx + i * cell, by + size);
    g2d.moveTo(bx, by + i * cell); g2d.lineTo(bx + size, by + i * cell);
  }
  g2d.stroke();

  if (mode === 'intro') drawIntro(t - modeStart);
  else if (seq) drawSequence(t);
  else drawBoard(t);

  if (drag?.target && !seq) {
    const [r, c] = drag.target;
    shapeAt(drag.shape, bx + c * cell, by + r * cell, cell, 0.45);
  }
  if (mode === 'ending') drawEnding(t - modeStart);
  g2d.restore();

  if (mode !== 'intro') drawTray(t);
  if (homing) {
    const k = clamp((t - homing.start) / 160, 0, 1);
    const to = trayPos(homing.shape, homing.slot);
    const s = cell + (L.small - cell) * k;
    shapeAt(homing.shape, homing.x + (to.x - homing.x) * k, homing.y + (to.y - homing.y) * k, s);
    if (k === 1) homing = null;
  }
  FX.drawFx(g2d, dt, dpr, L.W, L.H);
  if (drag) drawDragged(t);
}

function drawBoard(t) {
  const { cell } = L;
  const sq = landing && t - landing.t < 200 ? (t - landing.t) / 200 : 1;
  for (let i = 0; i < SIZE * SIZE; i++) {
    if (!game.board[i]) continue;
    const r = Math.floor(i / SIZE);
    const c = i % SIZE;
    const [x, y0] = cellXY(i);
    const y = y0 + wobble(r, c, t);
    if (sq < 1 && landing.cells.has(i)) {
      const s = cell * (1 + 0.28 * (1 - sq) ** 2);
      block(x + (cell - s) / 2, y + (cell - s) / 2, s);
      veil(x, y, cell, `rgba(255,255,255,${0.6 * (1 - sq)})`);
      continue;
    }
    block(x, y, cell);
    if (drag?.target && drag.lines?.has(i))
      veil(x, y, cell, `hsl(${t / 4 + (r + c) * 22} 100% 65% / ${0.5 + 0.2 * Math.sin(t / 90)})`);
  }
}

function drawSequence(t) {
  const { cell } = L;
  const st = seq.steps[seq.n];
  if (t < st.fallAt) {
    const charge = clamp((t - st.t0) / (st.boom - st.t0 || 1), 0, 1);
    for (let i = 0; i < SIZE * SIZE; i++) {
      if (!st.before[i]) continue;
      const [x, y] = cellXY(i);
      if (!st.delay.has(i)) block(x, y + wobble(Math.floor(i / SIZE), i % SIZE, t), cell);
      else if (t < st.boom + st.delay.get(i)) {
        const s = cell * (1 + 0.1 * charge);
        const j = calm ? 0 : (Math.random() - 0.5) * cell * 0.1 * charge;
        block(x + (cell - s) / 2 + j, y + (cell - s) / 2 - j, s);
        veil(x, y, cell, `rgba(255,255,255,${0.8 * charge})`);
      }
    }
    return;
  }
  for (let i = 0; i < SIZE * SIZE; i++) {
    if (!st.after[i]) continue;
    const [x, y] = cellXY(i);
    const from = st.falls.get(i);
    let dy = 0;
    if (from !== undefined) {
      const rows = (i - from) / SIZE;
      const k = (t - st.fallAt) / fallTime(rows);
      dy = k < 1 ? -rows * cell * (1 - k * k) : -Math.abs(Math.sin((k - 1) * 5)) * cell * 0.14 * Math.exp(-(k - 1) * 5);
    }
    block(x, y + dy, cell);
  }
}

// Colour tiles wave in, then flip away to reveal the opening board.
function drawIntro(age) {
  const { cell } = L;
  for (let i = 0; i < SIZE * SIZE; i++) {
    const r = Math.floor(i / SIZE);
    const [x, y] = cellXY(i);
    const rise = clamp((age - (SIZE - 1 - r) * 45) / 140, 0, 1);
    const flip = clamp((age - 700 - r * 45) / 200, 0, 1);
    if (game.board[i] && flip > 0) block(x, y, cell);
    if (flip < 1 && rise > 0) {
      const s = cell * rise * (1 - flip);
      block(x + (cell - s) / 2, y + (cell - s) / 2, s, 1, tiles[intro[i]]);
    }
  }
}
function drawEnding(age) {
  const { cell } = L;
  for (let i = 0; i < SIZE * SIZE; i++) {
    if (game.board[i]) continue;
    const [x, y] = cellXY(i);
    const k = clamp((age - 500 - (SIZE - 1 - Math.floor(i / SIZE)) * 80) / 160, 0, 1);
    if (k) block(x + (cell * (1 - k)) / 2, y + (cell * (1 - k)) / 2, cell * k, 1, tiles[intro[i]]);
  }
}

function drawDragged(t) {
  const d = drag;
  const { cell } = L;
  const k = clamp((t - d.start) / 110, 0, 1);
  const s = L.small + (cell - L.small) * k * (calm ? 1 : 1 + 0.2 * Math.sin(Math.PI * k));
  const x = d.x + (d.shape.w * (cell - s)) / 2;
  const y = d.y + (d.shape.h * (cell - s)) / 2;
  g2d.fillStyle = '#0004';
  for (const [r, c] of d.shape.cells) g2d.fillRect(x + c * s + cell * 0.1, y + r * s + cell * 0.18, s, s);
  shapeAt(d.shape, x, y, s);
  // Sparks fly off the piece when dropping it here would blast something.
  if (d.target && d.lines?.size && !seq && !calm) {
    const [r, c] = d.shape.cells[Math.floor(Math.random() * d.shape.cells.length)];
    FX.sparkle(x + (c + Math.random()) * s, y + (r + Math.random()) * s, cell, t / 4);
  }
}

function drawTray(t) {
  // Panel that keeps the pieces readable over busy backdrops.
  g2d.fillStyle = '#0003';
  g2d.beginPath();
  g2d.roundRect(L.x - 4, L.trayY - L.cell * 1.75, L.size + 8, L.cell * 3.5, L.cell * 0.35);
  g2d.fill();
  const k = clamp((t - dealtAt) / 260, 0, 1);
  game.hand.forEach((id, i) => {
    if (id === null || drag?.slot === i || homing?.slot === i) return;
    const shape = SHAPES[id];
    const s = L.small * (calm ? 1 : k * (1 + 0.35 * Math.sin(Math.PI * k)));
    const age = clamp((t - dealtAt) / 700, 0, 1);
    if (age < 1 && t >= dealtAt) {
      const R = L.cell * 1.6;
      const grad = g2d.createRadialGradient(slotX(i), L.trayY, 0, slotX(i), L.trayY, R);
      grad.addColorStop(0, `rgba(255,255,255,${0.7 * (1 - age)})`);
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g2d.fillStyle = grad;
      g2d.fillRect(slotX(i) - R, L.trayY - R, 2 * R, 2 * R);
    }
    const float = calm ? 0 : Math.sin(t / 420 + i * 1.3) * L.cell * 0.05;
    shapeAt(shape, slotX(i) - (shape.w * s) / 2, L.trayY - (shape.h * s) / 2 + float, s, fitsAnywhere(game.board, shape) ? 1 : 0.4);
  });
}

/* ---------- blast sequence ---------- */
const CHARGE = 120;
const WAVE = 24; // ms per cell of distance from the epicentre
const fallTime = (rows) => 120 * Math.sqrt(rows) + 40;

function startSequence(res, row, col) {
  let t0 = now() + 90;
  const steps = res.steps.map((step, n) => {
    const mid = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : (SIZE - 1) / 2);
    const cr = n ? mid(step.rows) : row + (res.shape.h - 1) / 2;
    const cc = n ? mid(step.cols) : col + (res.shape.w - 1) / 2;
    const delay = new Map(step.cleared.map((i) => [i, calm ? 0 : Math.hypot(Math.floor(i / SIZE) - cr, (i % SIZE) - cc) * WAVE]));
    const boom = t0 + CHARGE;
    const fallAt = boom + Math.max(...delay.values()) + 130;
    const drops = [...step.falls].map(([to, from]) => (to - from) / SIZE);
    const landAt = fallAt + (drops.length ? fallTime(Math.max(...drops)) : 0);
    const out = { ...step, cr, cc, delay, t0, boom, fallAt, landAt, end: landAt + (drops.length ? 150 : 0), queue: [...step.cleared] };
    t0 = out.end;
    return out;
  });
  seq = { steps, n: 0, res };
}

function tickSequence(t) {
  const st = seq.steps[seq.n];
  if (t >= st.boom && !st.boomed) {
    st.boomed = true;
    detonate(st, seq.n, seq.res);
  }
  if (st.boomed && st.queue.length) {
    const power = st.count + seq.n + Math.min(game.combo, 6) * 0.5;
    st.queue = st.queue.filter((i) => {
      if (t < st.boom + st.delay.get(i)) return true;
      const [x, y] = cellXY(i);
      if (!calm) {
        const hue = hueAt((i % SIZE) - st.cc, Math.floor(i / SIZE) - st.cr);
        FX.explodeCell(x + L.cell / 2, y + L.cell / 2, L.cell, power, hue, look(world).sprite, world.glyph);
      }
      return false;
    });
  }
  if (t >= st.landAt && !st.landed) {
    st.landed = true;
    if (st.falls.size) {
      sfx.thud();
      vibrate(20);
      jolt(0.12);
      if (!calm) for (const i of st.falls.keys()) {
        const [x, y] = cellXY(i);
        FX.dust(x + L.cell / 2, y + L.cell, L.cell, 2, world.hue[0]);
      }
    }
  }
  if (t < st.end) return;
  if (++seq.n < seq.steps.length) return;
  const { res } = seq;
  seq = null;
  paintLevel();
  if (res.levelUp) enterLevel();
  if (res.over) finish();
  else if (drag) aim(drag);
}

const jolt = (power, ms = 450) => (shake = { until: now() + ms, power });

function detonate(st, n, res) {
  const { cell, size, x, y } = L;
  const power = st.count + n + Math.min(res.combo, 6) * 0.5;
  sfx.clear(st.count, res.combo + n);
  vibrate(Math.min(120, 30 + power * 14));
  praise(st, n, res);
  if (calm) return;
  jolt(0.12 + power * 0.07);
  punch = Math.min(0.08, 0.015 + power * 0.01);
  for (const r of st.rows) FX.beam(x + size / 2, y + (r + 0.5) * cell, L.W * 1.2, cell * 0.9, hueAt(0, r - st.cr));
  for (const c of st.cols) FX.beam(x + (c + 0.5) * cell, y + size / 2, cell * 0.9, size * 1.3, hueAt(c - st.cc, 0));
  const ex = x + (st.cc + 0.5) * cell;
  const ey = y + (st.cr + 0.5) * cell;
  FX.ring(ex, ey, cell * (3 + power), world.hue[0], 0.5);
  if (power >= 3) FX.ring(ex, ey, cell * (5 + power * 1.3), world.hue[0] + 60, 0.75);
  if (st.count > 1 || n) FX.flash(Math.min(0.35, 0.1 + power * 0.04));
  if (st.count > 2 || n > 1 || res.perfect) FX.confetti(L.W, L.H, 30 + power * 8);
}

/* ---------- praise ---------- */
const WORDS = ['', 'Good!', 'Great!', 'Excellent!', 'Epic Blast', 'Legendary'];
const rankWord = (lines, perfect) => (perfect ? 'Massive Clear' : WORDS[Math.min(lines, 5)]);

function shout(...lines) {
  $('praise').replaceChildren(...lines.map(([cls, text, number]) => {
    const el = document.createElement('div');
    el.className = cls;
    el.textContent = text;
    if (number) {
      const b = document.createElement('b');
      b.textContent = number;
      el.append(b);
    }
    return el;
  }));
}
function praise(st, n, res) {
  const lines = [['points', `+${st.points}`]];
  const lastStep = n === res.steps.length - 1;
  if (n) lines.push(['chain', `Chain x${n + 1}!`]);
  else if (res.combo > 1) lines.push(['combo', 'Combo ', res.combo]);
  const perfect = res.perfect && lastStep;
  if (st.count > 1 || perfect) lines.push([st.count > 4 || perfect ? 'word top' : 'word', rankWord(st.count, perfect)]);
  shout(...lines);
}

/* ---------- levels ---------- */
function applyWorld(w) {
  world = w;
  setVoice(w);
  document.documentElement.style.setProperty('--c1', w.c1);
  document.documentElement.style.setProperty('--c2', w.c2);
}
function paintLevel() {
  $('level-name').textContent = `Level ${levelOf(game)}`;
  $('level-bar').style.width = `${((game.blasted % LINES_PER_LEVEL) / LINES_PER_LEVEL) * 100}%`;
}
function enterLevel() {
  const from = world;
  applyWorld(worldOf(levelOf(game)));
  if (!calm) {
    warp = { from, start: now(), x: L.W / 2, y: L.y + L.size / 2, r: 0 };
    FX.ring(warp.x, warp.y, L.H * 0.7, world.hue[0], 0.9);
    FX.confetti(L.W, L.H, 70);
    jolt(0.25);
  }
  shout(['level', `Level ${levelOf(game)}`], ['world', world.name]);
  sfx.level();
  vibrate([30, 40, 30, 40, 60]);
}

/* ---------- score ---------- */
function paintScore(value) {
  shownScore = value;
  $('score').textContent = value;
  $('best-value').textContent = Math.max(startBest, value);
}
function scoreTo(value) {
  const gain = value - shownScore;
  scoreAnim = { from: shownScore, to: value, start: now(), dur: clamp(gain * 6, 150, 1300) };
}

/* ---------- flow ---------- */
const randomTiles = () => emptyBoard().map(() => Math.floor(Math.random() * TILES.length));
const save = () => store.set('game', game);

function start(resumed) {
  clearTimeout(endTimer);
  game = resumed || newGame();
  startBest = best;
  drag = homing = landing = seq = warp = scoreAnim = null;
  impacts = [];
  FX.clearFx();
  applyWorld(worldOf(levelOf(game)));
  $('praise').replaceChildren();
  $('end').hidden = true;
  $('gem').classList.toggle('on', game.combo > 1);
  paintScore(game.score);
  paintLevel();
  intro = randomTiles();
  modeStart = now();
  mode = resumed || calm ? 'play' : 'intro';
  dealtAt = modeStart;
  save();
}

function finish() {
  mode = 'ending';
  drag = null;
  modeStart = now();
  intro = randomTiles();
  store.set('game', null);
  sfx.over();
  vibrate([40, 60, 40]);
  endTimer = setTimeout(() => {
    mode = 'end';
    $('end-title').textContent = game.score > startBest ? 'New Best!'
      : game.bestLines > 1 || game.perfect ? rankWord(game.bestLines, game.perfect) : 'Good Game';
    $('end-score').textContent = game.score;
    $('end-best').textContent = fmt(best);
    $('end').hidden = false;
  }, 1700);
}

function place(d) {
  const [row, col] = d.target;
  const { cell } = L;
  const res = play(game, d.slot, row, col);
  if (!res) return;
  sfx.drop();
  vibrate(12);
  const size = res.shape.cells.length;
  landing = { t: now(), cells: new Set(res.shape.cells.map(([r, c]) => (row + r) * SIZE + col + c)) };
  impacts = impacts.filter((p) => now() - p.t < 900);
  if (!calm) {
    impacts.push({ t: now(), r: row + (res.shape.h - 1) / 2, c: col + (res.shape.w - 1) / 2, power: 0.09 + size * 0.018 });
    FX.ring(L.x + (col + res.shape.w / 2) * cell, L.y + (row + res.shape.h / 2) * cell, cell * (1 + Math.max(res.shape.w, res.shape.h) * 0.6), world.hue[0], 0.32);
  }
  res.shape.cells.forEach(([r, c], n) => {
    const x = L.x + (col + c + 0.5) * cell;
    const y = L.y + (row + r + 0.5) * cell;
    if (!calm) FX.dust(x, y + cell / 2, cell, 3, world.hue[0]);
    FX.plusOne(x, y, L.W / 2, L.H * 0.17, cell * 0.36, n * 0.03);
  });
  if (res.lines) startSequence(res, row, col);
  const settled = seq ? seq.steps.at(-1).end : now();
  if (res.dealt) {
    dealtAt = settled + 60;
    setTimeout(sfx.deal, dealtAt - now());
  }
  $('gem').classList.toggle('on', game.combo > 1);
  scoreTo(game.score);
  if (game.score > best) store.set('best', (best = game.score));
  save();
  if (res.over && !seq) finish();
}

/* ---------- input ---------- */
function moveDrag(e) {
  const d = drag;
  const box = canvas.getBoundingClientRect();
  const px = e.clientX - box.left;
  const py = e.clientY - box.top;
  const { cell } = L;
  const w = d.shape.w * cell;
  const h = d.shape.h * cell;
  // On touch the piece floats above the finger and moves a little faster than
  // it, as in the original, so the thumb never hides the target.
  const gainX = d.touch ? 1.15 : 1;
  const gainY = d.touch ? 1.3 : 1;
  const lift = d.touch ? cell * 1.8 + h / 2 : 0;
  d.x = clamp(d.px + (px - d.px) * gainX - w / 2, -w / 2, L.W - w / 2);
  d.y = clamp(d.py + (py - d.py) * gainY - lift - h / 2, 0, L.H - h);
  aim(d);
}

/** Finds the nearest legal cell (generous, up to ~1 cell away) and the lines it would blast. */
function aim(d) {
  if (seq) {
    d.target = d.lines = null;
    return;
  }
  const fr = (d.y - L.y) / L.cell;
  const fc = (d.x - L.x) / L.cell;
  let target = null;
  let nearest = 1.05;
  for (let r = Math.floor(fr) - 1; r <= Math.floor(fr) + 2; r++)
    for (let c = Math.floor(fc) - 1; c <= Math.floor(fc) + 2; c++) {
      const dist = Math.hypot(r - fr, c - fc);
      if (dist < nearest && canPlace(game.board, d.shape, r, c)) {
        nearest = dist;
        target = [r, c];
      }
    }
  if (String(target) === String(d.target)) return;
  d.target = target;
  const first = target && drop(game.board, d.shape, ...target, game.color).steps[0];
  d.lines = first ? new Set(first.cleared) : null;
  if (first) vibrate(8);
}

canvas.addEventListener('pointerdown', (e) => {
  unlock();
  if (mode !== 'play' || drag || e.button) return;
  const box = canvas.getBoundingClientRect();
  const px = e.clientX - box.left;
  const py = e.clientY - box.top;
  if (Math.abs(py - L.trayY) > L.cell * 2.2) return;
  const slot = clamp(Math.floor((px / L.W - 0.05) / 0.3), 0, 2);
  if (game.hand[slot] === null) return;
  e.preventDefault();
  try { canvas.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
  homing = null;
  drag = { slot, id: e.pointerId, shape: SHAPES[game.hand[slot]], px, py, touch: e.pointerType !== 'mouse', target: null, start: now() };
  moveDrag(e);
  sfx.pick();
});
canvas.addEventListener('pointermove', (e) => drag?.id === e.pointerId && moveDrag(e));
function release(e, cancelled) {
  if (drag?.id !== e.pointerId) return;
  const d = drag;
  drag = null;
  if (d.target && !seq && !cancelled) place(d);
  else {
    homing = { ...d, start: now() };
    sfx.back();
  }
}
canvas.addEventListener('pointerup', (e) => release(e, false));
canvas.addEventListener('pointercancel', (e) => release(e, true));

/* ---------- settings ---------- */
const dialog = $('settings');
$('sound').checked = settings.sound;
$('vibration').checked = settings.vibration;
$('vibration-row').hidden = !navigator.vibrate;
setSound(settings.sound);
for (const key of ['sound', 'vibration'])
  $(key).addEventListener('change', (e) => {
    settings[key] = e.target.checked;
    store.set('settings', settings);
    setSound(settings.sound);
    unlock();
  });
$('open-settings').addEventListener('click', () => mode !== 'end' && dialog.showModal());
$('resume').addEventListener('click', () => dialog.close());
$('restart').addEventListener('click', () => { dialog.close(); start(); });
dialog.addEventListener('click', (e) => e.target === dialog && dialog.close());
$('replay').addEventListener('click', () => { unlock(); start(); });

/* ---------- loop ---------- */
function frame() {
  const t = now();
  const dt = Math.min((t - last) / 1000, 0.05);
  last = t;
  if (mode === 'intro' && t - modeStart > 1250) {
    mode = 'play';
    dealtAt = t;
    sfx.deal();
  }
  if (seq) tickSequence(t);
  if (warp) {
    const k = (t - warp.start) / 800;
    warp.r = k * k * Math.hypot(L.W, L.H);
    if (k >= 1) warp = null;
  }
  if (scoreAnim) {
    const k = clamp((t - scoreAnim.start) / scoreAnim.dur, 0, 1);
    paintScore(Math.round(scoreAnim.from + (scoreAnim.to - scoreAnim.from) * k));
    if (k === 1) scoreAnim = null;
  }
  if (mode !== 'end' && L.W) render(t, dt);
  requestAnimationFrame(frame);
}

new ResizeObserver(layout).observe(canvas);
layout();
start(savedGame());
requestAnimationFrame(frame);
