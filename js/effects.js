// Particle engine: debris, glows, shockwaves, light beams and floating text.
import { GLYPHS, makeSprite } from './worlds.js';

const TAU = Math.PI * 2;
const MAX = 900;
const rnd = (a, b) => a + Math.random() * (b - a);
let parts = [];
export const clearFx = () => (parts = []);

// Pre-rendered soft lights, one per 20 degrees of hue (canvas shadows are too slow on phones).
const glows = Array.from({ length: 18 }, (_, i) => makeSprite(64, (g) => {
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, '#fff');
  grad.addColorStop(0.25, `hsl(${i * 20} 100% 65%)`);
  grad.addColorStop(1, `hsl(${i * 20} 100% 50% / 0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
}));
const glowOf = (hue) => glows[(((Math.round(hue / 20) % 18) + 18) % 18)];

function add(p) {
  if (parts.length < MAX) parts.push({ vx: 0, vy: 0, grav: 0, rot: 0, spin: 0, age: 0, ...p });
}
function fling(x, y, speed, up = 0) {
  const a = Math.random() * TAU;
  const v = speed * rnd(0.25, 1);
  return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - up };
}

/** One cell blowing up: chunks of the block, glowing sparks and world debris. */
export function explodeCell(x, y, cell, power, hue, sprite, glyph) {
  const v = cell * (5 + power * 1.8);
  add({ kind: 'glow', x, y, size: cell * (0.95 + power * 0.06), life: 0.24, hue });
  for (let i = 0; i < 3; i++)
    add({ kind: 'chip', ...fling(x, y, v, cell * 5), grav: cell * 34, size: cell * rnd(0.13, 0.24), rot: rnd(0, TAU), spin: rnd(-14, 14), life: rnd(0.7, 1.2), sprite });
  for (let i = 0; i < 3; i++)
    add({ kind: 'glow', ...fling(x, y, v * 1.6), size: cell * rnd(0.2, 0.42), life: rnd(0.3, 0.75), hue: hue + rnd(-25, 25) });
  for (let i = 0; i < 2; i++)
    add({ kind: 'glyph', ...fling(x, y, v * 0.8, cell * 2), grav: cell * 7, size: cell * rnd(0.12, 0.24), rot: rnd(0, TAU), spin: rnd(-7, 7), life: rnd(0.8, 1.5), glyph, color: `hsl(${hue} 100% 72%)` });
}
export const ring = (x, y, size, hue, life = 0.5) => add({ kind: 'ring', x, y, size, hue, life });
export const beam = (x, y, w, h, hue) => add({ kind: 'beam', x, y, w, h, hue, life: 0.36 });
export const flash = (alpha) => add({ kind: 'flash', x: 0, y: 0, alpha, life: 0.3 });
export const sparkle = (x, y, cell, hue) =>
  add({ kind: 'glow', ...fling(x, y, cell * 1.5), size: cell * rnd(0.15, 0.16), life: rnd(0.25, 0.5), hue });

/** Dust kicked out sideways where a piece or a falling block lands. */
export function dust(x, y, cell, n, hue) {
  for (let i = 0; i < n; i++)
    add({ kind: 'glow', x: x + rnd(-0.5, 0.5) * cell, y, vx: rnd(-4, 4) * cell, vy: rnd(-2.5, 0) * cell, grav: cell * 5, size: cell * rnd(0.12, 0.28), life: rnd(0.2, 0.45), hue });
}
export function confetti(W, H, n) {
  for (let i = 0; i < n; i++) {
    const left = i % 2;
    add({
      kind: 'glyph', glyph: 'sprinkle', x: left ? 0 : W, y: H * 0.8, vx: rnd(0.2, 1.3) * W * (left ? 1 : -1), vy: -rnd(0.7, 1.5) * H,
      grav: H * 1.6, size: W * rnd(0.012, 0.022), rot: rnd(0, TAU), spin: rnd(-12, 12), life: rnd(1.4, 2.4), color: `hsl(${rnd(0, 360)} 100% 65%)`,
    });
  }
}
export const plusOne = (x, y, tx, ty, size, delay) => add({ kind: 'text', x, y, tx, ty, size, age: -delay, life: 0.65 });

export function drawFx(g, dt, dpr, W, H) {
  parts = parts.filter((p) => (p.age += dt) < p.life);
  for (const p of parts) {
    if (p.age < 0) continue;
    const k = p.age / p.life;
    p.vy += p.grav * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    g.globalCompositeOperation = p.kind === 'glow' || p.kind === 'beam' || p.kind === 'ring' ? 'lighter' : 'source-over';
    if (p.kind === 'glow') {
      const s = p.size * (1 - k * 0.6);
      g.globalAlpha = 1 - k;
      g.drawImage(glowOf(p.hue), p.x - s, p.y - s, s * 2, s * 2);
    } else if (p.kind === 'chip' || p.kind === 'glyph') {
      p.rot += p.spin * dt;
      const cos = Math.cos(p.rot) * p.size * dpr;
      const sin = Math.sin(p.rot) * p.size * dpr;
      g.setTransform(cos, sin, -sin, cos, p.x * dpr, p.y * dpr);
      g.globalAlpha = Math.min(1, (1 - k) * 2.5);
      if (p.kind === 'chip') g.drawImage(p.sprite, -1, -1, 2, 2);
      else GLYPHS[p.glyph](g, p.color);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    } else if (p.kind === 'ring') {
      const e = 1 - (1 - k) ** 3;
      g.globalAlpha = (1 - k) * 0.6;
      g.strokeStyle = `hsl(${p.hue} 100% 75%)`;
      g.lineWidth = p.size * 0.055 * (1 - k) + 1;
      g.beginPath(); g.arc(p.x, p.y, p.size * e, 0, TAU); g.stroke();
    } else if (p.kind === 'beam') {
      const thin = 1 - k * k;
      const bw = p.w > p.h ? p.w : p.w * thin;
      const bh = p.w > p.h ? p.h * thin : p.h;
      g.globalAlpha = (1 - k) * 0.5;
      g.fillStyle = `hsl(${p.hue} 100% 70%)`;
      g.fillRect(p.x - bw / 2, p.y - bh / 2, bw, bh);
      g.fillStyle = '#fff';
      g.fillRect(p.x - (p.w > p.h ? bw : bw * 0.16) / 2, p.y - (p.w > p.h ? bh * 0.16 : bh) / 2, p.w > p.h ? bw : bw * 0.16, p.w > p.h ? bh * 0.16 : bh);
    } else if (p.kind === 'flash') {
      g.globalAlpha = p.alpha * (1 - k);
      g.fillStyle = '#fff';
      g.fillRect(0, 0, W, H);
    } else if (p.kind === 'text') {
      const f = k < 0.45 ? 0 : ((k - 0.45) / 0.55) ** 2;
      g.globalAlpha = 1 - f * 0.8;
      g.fillStyle = '#fff';
      g.font = `800 ${p.size}px Spartan, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('+1', p.x + (p.tx - p.x) * f, p.y + (p.ty - p.y) * f);
    }
  }
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
}
