import { SIZE, SHAPES, newGame, play, canPlace, fitsAnywhere, isOver, fullLines, lineCells, emptyBoard, COLORS } from './logic.js';
import { sfx, setSound, unlock } from './audio.js';

const $ = (id) => document.getElementById(id);
const canvas = $('canvas');
const g2d = canvas.getContext('2d');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// face, light (top), side, dark (bottom); index 0 is "empty"
const PALETTE = [
  null,
  ['#e3182f', '#ff7d86', '#c51028', '#8d0719'],
  ['#1f55f0', '#7fa6ff', '#1642c8', '#0b2684'],
  ['#2fb4f5', '#a5e4ff', '#1c94d3', '#0d6396'],
  ['#1fae3a', '#7fe58f', '#168c2c', '#0a5c1a'],
  ['#f2b71c', '#ffe68a', '#d1960d', '#8f6304'],
  ['#f2741c', '#ffb983', '#cf5a0c', '#8f3a04'],
  ['#8047e6', '#c3a1ff', '#6630c4', '#411a86'],
];

// One colour per game. Dark blue (2) is left out: it vanishes on the blue background.
const GAME_COLORS = [1, 3, 4, 5, 6, 7];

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
  const ok = s && Array.isArray(s.board) && s.board.length === SIZE * SIZE && PALETTE[s.color]
    && Array.isArray(s.hand) && s.hand.length === 3 && s.hand.every((h) => h === null || SHAPES[h])
    && Number.isFinite(s.score);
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
let dealtAt = 0;
let shownScore = 0;
let scoreAnim = null;
let fx = [];
let shake = 0;
let endTimer;

const now = () => performance.now();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const vibrate = (p) => settings.vibration && navigator.vibrate?.(p);
const fmt = (n) => n.toLocaleString('en-US');

/* ---------- layout ---------- */
let L = {};
let sprites = [];
function layout() {
  const { width: W, height: H } = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  const cell = Math.floor((W * 0.89) / SIZE);
  const size = cell * SIZE;
  L = { W, H, dpr, cell, size, x: (W - size) / 2, y: H * 0.25, small: cell * 0.46 };
  L.trayY = L.y + size + (H - L.y - size) * 0.42;
  $('praise').style.top = `${L.y + size * 0.42}px`;
  sprites = PALETTE.map((p) => p && blockSprite(p, Math.ceil(cell * dpr)));
}

function blockSprite([face, light, side, dark], s) {
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  const b = s * 0.13;
  const poly = (color, ...pts) => {
    g.fillStyle = color;
    g.beginPath();
    pts.forEach(([x, y]) => g.lineTo(x, y));
    g.fill();
  };
  g.fillStyle = dark;
  g.fillRect(0, 0, s, s);
  const m = Math.max(1, s * 0.015);
  const e = s - m;
  poly(side, [m, m], [b, b], [b, s - b], [m, e]);
  poly(side, [e, m], [s - b, b], [s - b, s - b], [e, e]);
  poly(light, [m, m], [e, m], [s - b, b], [b, b]);
  const grad = g.createLinearGradient(0, b, 0, s - b);
  grad.addColorStop(0, face);
  grad.addColorStop(1, side);
  g.fillStyle = grad;
  g.fillRect(b, b, s - 2 * b, s - 2 * b);
  return c;
}

/* ---------- drawing ---------- */
function block(x, y, size, color, alpha = 1) {
  g2d.globalAlpha = alpha;
  g2d.drawImage(sprites[color], x, y, size, size);
  g2d.globalAlpha = 1;
}
function shapeAt(shape, x, y, size, color, alpha) {
  for (const [r, c] of shape.cells) block(x + c * size, y + r * size, size, color, alpha);
}
const slotX = (i) => L.W * [0.2, 0.5, 0.8][i];
function trayPos(shape, i) {
  return { x: slotX(i) - (shape.w * L.small) / 2, y: L.trayY - (shape.h * L.small) / 2 };
}

function render(t) {
  const { cell, size, x: bx, y: by } = L;
  g2d.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
  g2d.clearRect(0, 0, L.W, L.H);
  if (shake > t && !calm) {
    const k = ((shake - t) / 400) * cell * 0.12;
    g2d.translate((Math.random() - 0.5) * k, (Math.random() - 0.5) * k);
  }

  g2d.fillStyle = '#0c2a8c';
  g2d.fillRect(bx - 4, by - 4, size + 8, size + 8);
  g2d.fillStyle = '#101f5e';
  g2d.fillRect(bx, by, size, size);
  g2d.strokeStyle = '#1a2d78';
  g2d.lineWidth = 1;
  g2d.beginPath();
  for (let i = 1; i < SIZE; i++) {
    g2d.moveTo(bx + i * cell, by); g2d.lineTo(bx + i * cell, by + size);
    g2d.moveTo(bx, by + i * cell); g2d.lineTo(bx + size, by + i * cell);
  }
  g2d.stroke();

  const age = t - modeStart;
  const glow = drag?.target ? drag.lines : null;
  for (let i = 0; i < SIZE * SIZE; i++) {
    const r = Math.floor(i / SIZE);
    const c = i % SIZE;
    const x = bx + c * cell;
    const y = by + r * cell;
    if (mode === 'intro') introCell(i, r, x, y, age);
    else if (game.board[i]) {
      block(x, y, cell, game.color);
      if (glow?.has(i)) {
        g2d.fillStyle = `rgba(255,255,255,${0.28 + 0.14 * Math.sin(t / 110)})`;
        g2d.fillRect(x, y, cell, cell);
      }
    } else if (mode === 'ending') {
      const k = clamp((age - 500 - (SIZE - 1 - r) * 80) / 160, 0, 1);
      if (k) block(x + (cell * (1 - k)) / 2, y + (cell * (1 - k)) / 2, cell * k, intro[i]);
    }
  }

  if (drag?.target) {
    shapeAt(drag.shape, bx + drag.target[1] * cell, by + drag.target[0] * cell, cell, game.color, 0.38);
  }

  if (mode !== 'intro') drawTray(t);
  fx = fx.filter((f) => t < f.end);
  for (const f of fx) if (t >= f.start) f.draw((t - f.start) / (f.end - f.start), t);

  if (homing) {
    const k = clamp((t - homing.start) / 160, 0, 1);
    const to = trayPos(homing.shape, homing.slot);
    const s = cell + (L.small - cell) * k;
    shapeAt(homing.shape, homing.x + (to.x - homing.x) * k, homing.y + (to.y - homing.y) * k, s, game.color);
    if (k === 1) homing = null;
  }
  if (drag) shapeAt(drag.shape, drag.x, drag.y, cell, game.color);
}

// Colour tiles wave in, then flip away to reveal the opening board.
function introCell(i, r, x, y, age) {
  const rise = clamp((age - (SIZE - 1 - r) * 45) / 140, 0, 1);
  const flip = clamp((age - 700 - r * 45) / 200, 0, 1);
  const final = game.board[i];
  if (flip < 1 && rise > 0) {
    if (final && flip > 0) block(x, y, L.cell, final);
    const s = L.cell * rise * (1 - flip);
    block(x + (L.cell - s) / 2, y + (L.cell - s) / 2, s, intro[i]);
  } else if (flip === 1 && final) block(x, y, L.cell, final);
}

function drawTray(t) {
  const k = clamp((t - dealtAt) / 260, 0, 1);
  game.hand.forEach((id, i) => {
    if (id === null || drag?.slot === i || homing?.slot === i) return;
    const shape = SHAPES[id];
    const grow = calm ? 1 : k * (1 + 0.25 * Math.sin(Math.PI * k));
    const s = L.small * grow;
    const halo = 1 - clamp((t - dealtAt) / 700, 0, 1);
    if (halo) {
      const R = L.cell * 1.5;
      const grad = g2d.createRadialGradient(slotX(i), L.trayY, 0, slotX(i), L.trayY, R);
      grad.addColorStop(0, `rgba(70,215,255,${0.75 * halo})`);
      grad.addColorStop(1, 'rgba(70,215,255,0)');
      g2d.fillStyle = grad;
      g2d.fillRect(slotX(i) - R, L.trayY - R, 2 * R, 2 * R);
    }
    shapeAt(shape, slotX(i) - (shape.w * s) / 2, L.trayY - (shape.h * s) / 2, s, game.color,
      fitsAnywhere(game.board, shape) ? 1 : 0.4);
  });
}

/* ---------- effects ---------- */
function addFx(delay, dur, draw) {
  const start = now() + delay;
  fx.push({ start, end: start + dur, draw });
}

function blastFx(cleared, cr, cc) {
  const { cell } = L;
  for (const { i, color } of cleared) {
    const r = Math.floor(i / SIZE);
    const c = i % SIZE;
    const dist = Math.hypot(r - cr, c - cc);
    const delay = calm ? 0 : dist * 32;
    // Rainbow sweep as in the original: warm towards the top right, cold towards the bottom left.
    const hue = (490 - (c - cc - (r - cr)) * 26) % 360;
    const x = L.x + c * cell;
    const y = L.y + r * cell;
    addFx(0, delay + 1, () => block(x, y, cell, color));
    addFx(delay, 380, (k) => {
      const s = cell * (k < 0.35 ? 1 + k * 0.4 : 1.14 * (1 - (k - 0.35) / 0.65));
      g2d.save();
      g2d.globalAlpha = 1 - k * 0.6;
      g2d.fillStyle = `hsl(${hue} 100% 55%)`;
      g2d.shadowColor = g2d.fillStyle;
      g2d.shadowBlur = cell * 0.5;
      g2d.fillRect(x + (cell - s) / 2, y + (cell - s) / 2, s, s);
      g2d.restore();
    });
    if (calm) continue;
    for (let n = 0; n < 5; n++) {
      const a = Math.random() * Math.PI * 2;
      const v = cell * (0.6 + Math.random() * 2);
      const p = cell * (0.07 + Math.random() * 0.13);
      addFx(delay + 80, 450 + Math.random() * 450, (k) => {
        g2d.globalAlpha = 1 - k;
        g2d.fillStyle = `hsl(${hue} 100% 68%)`;
        g2d.fillRect(x + cell / 2 + Math.cos(a) * v * k - p / 2,
          y + cell / 2 + Math.sin(a) * v * k + cell * 1.5 * k * k - p / 2, p, p);
        g2d.globalAlpha = 1;
      });
    }
  }
}

// "+1" on each placed cell, which then flies up to the score.
function plusOnes(shape, row, col) {
  const { cell } = L;
  shape.cells.forEach(([r, c], n) => {
    const x = L.x + (col + c + 0.5) * cell;
    const y = L.y + (row + r + 0.5) * cell;
    addFx(0, 650 + n * 40, (k) => {
      const f = k < 0.45 || calm ? 0 : ((k - 0.45) / 0.55) ** 2;
      g2d.globalAlpha = 1 - f * 0.8;
      g2d.fillStyle = '#fff';
      g2d.font = `800 ${cell * 0.36}px Spartan, sans-serif`;
      g2d.textAlign = 'center';
      g2d.textBaseline = 'middle';
      g2d.fillText('+1', x + (L.W / 2 - x) * f, y + (L.H * 0.17 - y) * f);
      g2d.globalAlpha = 1;
    });
  });
}

const WORDS = ['', 'Good!', 'Great!', 'Excellent!', 'Epic Blast', 'Legendary'];
const rankWord = (lines, perfect) => (perfect ? 'Massive Clear' : WORDS[Math.min(lines, 5)]);

function praise({ lines, combo, bonus, perfect }) {
  const box = $('praise');
  const add = (cls, text) => {
    const el = document.createElement('div');
    el.className = cls;
    el.textContent = text;
    box.append(el);
    return el;
  };
  box.replaceChildren();
  add('points', `+${bonus}`);
  if (combo > 1) {
    const num = document.createElement('b');
    num.textContent = combo;
    add('combo', 'Combo ').append(num);
  }
  if (lines > 1 || perfect) add(lines > 4 || perfect ? 'word top' : 'word', rankWord(lines, perfect));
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
const randomTiles = () => emptyBoard().map(() => 1 + Math.floor(Math.random() * COLORS));
const save = () => store.set('game', game);

function start(resumed) {
  clearTimeout(endTimer);
  game = resumed || newGame(GAME_COLORS[Math.floor(Math.random() * GAME_COLORS.length)]);
  startBest = best;
  drag = homing = scoreAnim = null;
  fx = [];
  $('praise').replaceChildren();
  $('end').hidden = true;
  $('gem').classList.toggle('on', game.combo > 1);
  paintScore(game.score);
  intro = randomTiles();
  modeStart = now();
  mode = resumed || calm ? 'play' : 'intro';
  dealtAt = modeStart;
  save();
}

function finish() {
  mode = 'ending';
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
  const res = play(game, d.slot, row, col);
  if (!res) return;
  sfx.drop();
  vibrate(12);
  plusOnes(res.shape, row, col);
  if (res.lines) {
    blastFx(res.cleared, row + (res.shape.h - 1) / 2, col + (res.shape.w - 1) / 2);
    praise(res);
    sfx.clear(res.lines, res.combo);
    vibrate(30 + res.lines * 15);
    if (res.lines > 1) shake = now() + 400;
  }
  if (res.dealt) {
    dealtAt = now() + (res.lines ? 250 : 80);
    sfx.deal();
  }
  $('gem').classList.toggle('on', game.combo > 1);
  scoreTo(game.score);
  if (game.score > best) store.set('best', (best = game.score));
  if (res.over) finish();
  else save();
}

/* ---------- input ---------- */
function moveDrag(e) {
  const d = drag;
  const box = canvas.getBoundingClientRect();
  const px = e.clientX - box.left;
  const py = e.clientY - box.top;
  const { cell, size } = L;
  const w = d.shape.w * cell;
  const h = d.shape.h * cell;
  // On touch the piece floats above the finger and moves a little faster than
  // it, as in the original, so the thumb never hides the target.
  const gainX = d.touch ? 1.15 : 1;
  const gainY = d.touch ? 1.3 : 1;
  const lift = d.touch ? cell * 1.8 + h / 2 : 0;
  d.x = clamp(d.px + (px - d.px) * gainX - w / 2, -w / 2, L.W - w / 2);
  d.y = clamp(d.py + (py - d.py) * gainY - lift - h / 2, 0, L.H - h);

  // Nearest legal cell, allowing up to ~0.8 cell of imprecision.
  const fr = (d.y - L.y) / cell;
  const fc = (d.x - L.x) / cell;
  let target = null;
  let nearest = 0.8;
  for (const r of [Math.floor(fr), Math.ceil(fr)])
    for (const c of [Math.floor(fc), Math.ceil(fc)]) {
      const dist = Math.hypot(r - fr, c - fc);
      if (dist < nearest && canPlace(game.board, d.shape, r, c)) {
        nearest = dist;
        target = [r, c];
      }
    }
  if (String(target) !== String(d.target)) {
    d.target = target;
    d.lines = null;
    if (target) {
      const preview = game.board.slice();
      d.shape.cells.forEach(([r, c]) => (preview[(target[0] + r) * SIZE + target[1] + c] = 1));
      d.lines = new Set(lineCells(fullLines(preview)));
    }
  }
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
  drag = { slot, id: e.pointerId, shape: SHAPES[game.hand[slot]], px, py, touch: e.pointerType !== 'mouse', target: null };
  moveDrag(e);
  sfx.pick();
});
canvas.addEventListener('pointermove', (e) => drag?.id === e.pointerId && moveDrag(e));
function release(e, cancelled) {
  if (drag?.id !== e.pointerId) return;
  const d = drag;
  drag = null;
  if (d.target && !cancelled) place(d);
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
  if (mode === 'intro' && t - modeStart > 1250) {
    mode = 'play';
    dealtAt = t;
    sfx.deal();
  }
  if (scoreAnim) {
    const k = clamp((t - scoreAnim.start) / scoreAnim.dur, 0, 1);
    paintScore(Math.round(scoreAnim.from + (scoreAnim.to - scoreAnim.from) * k));
    if (k === 1) scoreAnim = null;
  }
  if (mode !== 'end') render(t);
  requestAnimationFrame(frame);
}

new ResizeObserver(layout).observe(canvas);
layout();
start(savedGame());
requestAnimationFrame(frame);
