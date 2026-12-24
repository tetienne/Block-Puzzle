// One world per level (looping). Everything is drawn in code: block sprite,
// backdrop, floating ambience and explosion debris.
const TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);

function poly(g, color, pts) {
  g.fillStyle = color;
  g.beginPath();
  pts.forEach(([x, y]) => g.lineTo(x, y));
  g.closePath();
  g.fill();
}
function disc(g, color, x, y, r) {
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
}
function vgrad(g, y0, y1, ...colors) {
  const grad = g.createLinearGradient(0, y0, 0, y1);
  colors.forEach((c, i) => grad.addColorStop(i / (colors.length - 1), c));
  return grad;
}

/* ---------- block sprites, drawn in an s x s box ---------- */
export function bevel(g, s, [face, light, side, dark]) {
  const b = s * 0.13;
  const m = Math.max(1, s * 0.015);
  const e = s - m;
  g.fillStyle = dark;
  g.fillRect(0, 0, s, s);
  poly(g, side, [[m, m], [b, b], [b, s - b], [m, e]]);
  poly(g, side, [[e, m], [s - b, b], [s - b, s - b], [e, e]]);
  poly(g, light, [[m, m], [e, m], [s - b, b], [b, b]]);
  g.fillStyle = vgrad(g, b, s - b, face, side);
  g.fillRect(b, b, s - 2 * b, s - 2 * b);
}
function rounded(g, s, r, fill, edge) {
  const m = s * 0.03;
  g.fillStyle = edge;
  g.beginPath();
  g.roundRect(m, m, s - 2 * m, s - 2 * m, r);
  g.fill();
  g.fillStyle = fill;
  g.beginPath();
  g.roundRect(m, m, s - 2 * m, s - 2 * m - s * 0.09, r);
  g.fill();
}
const BLOCKS = {
  classic: (g, s) => bevel(g, s, ['#e3182f', '#ff7d86', '#c51028', '#8d0719']),
  wood(g, s) {
    bevel(g, s, ['#d98a35', '#f3bd70', '#b96c20', '#6d3a0c']);
    g.strokeStyle = '#9a5516';
    g.lineWidth = s * 0.035;
    for (const y of [0.34, 0.52, 0.7]) {
      g.beginPath();
      g.moveTo(s * 0.16, s * y);
      g.bezierCurveTo(s * 0.4, s * (y - 0.09), s * 0.55, s * (y + 0.09), s * 0.84, s * y);
      g.stroke();
    }
    g.fillStyle = '#6fd13c';
    g.fillRect(0, 0, s, s * 0.13);
    for (const [x, r] of [[0.14, 0.09], [0.38, 0.12], [0.63, 0.08], [0.85, 0.11]]) disc(g, '#6fd13c', s * x, s * 0.12, s * r);
  },
  lava(g, s) {
    bevel(g, s, ['#4a2a2c', '#7d4a45', '#371c20', '#180a0d']);
    g.lineCap = 'round';
    for (const [w, c] of [[0.13, '#ff4a0066'], [0.065, '#ff8a1c'], [0.025, '#fff09a']]) {
      g.strokeStyle = c;
      g.lineWidth = s * w;
      g.beginPath();
      g.moveTo(s * 0.14, s * 0.32); g.lineTo(s * 0.42, s * 0.46); g.lineTo(s * 0.56, s * 0.28); g.lineTo(s * 0.86, s * 0.38);
      g.moveTo(s * 0.42, s * 0.46); g.lineTo(s * 0.5, s * 0.7); g.lineTo(s * 0.82, s * 0.8);
      g.moveTo(s * 0.5, s * 0.7); g.lineTo(s * 0.24, s * 0.84);
      g.stroke();
    }
  },
  ice(g, s) {
    bevel(g, s, ['#8be3ff', '#f2fdff', '#55bdf0', '#2676b8']);
    g.globalAlpha = 0.55;
    poly(g, '#fff', [[s * 0.2, s * 0.62], [s * 0.62, s * 0.2], [s * 0.78, s * 0.2], [s * 0.2, s * 0.78]]);
    g.globalAlpha = 0.3;
    poly(g, '#fff', [[s * 0.4, s * 0.84], [s * 0.84, s * 0.4], [s * 0.84, s * 0.5], [s * 0.5, s * 0.84]]);
    g.globalAlpha = 1;
  },
  candy(g, s) {
    rounded(g, s, s * 0.3, vgrad(g, 0, s, '#ff8fcb', '#ff4fa6'), '#b81f72');
    g.save();
    g.clip();
    g.strokeStyle = '#ffffffa0';
    g.lineWidth = s * 0.13;
    for (const x of [-0.15, 0.25, 0.65]) {
      g.beginPath(); g.moveTo(s * x, s); g.lineTo(s * (x + 0.55), 0); g.stroke();
    }
    g.restore();
    g.fillStyle = '#fffc';
    g.beginPath(); g.roundRect(s * 0.2, s * 0.12, s * 0.4, s * 0.1, s * 0.05); g.fill();
  },
  coral(g, s) {
    rounded(g, s, s * 0.24, vgrad(g, 0, s, '#ffb35c', '#ff6f4a'), '#a83420');
    disc(g, '#ffd59a', s * 0.32, s * 0.34, s * 0.12);
    disc(g, '#e8573a', s * 0.66, s * 0.56, s * 0.13);
    disc(g, '#ffd59a', s * 0.7, s * 0.26, s * 0.06);
    disc(g, '#e8573a', s * 0.32, s * 0.68, s * 0.08);
  },
  neon(g, s) {
    rounded(g, s, s * 0.14, '#2b1166', '#160738');
    for (const [w, c] of [[0.16, '#c04bff44'], [0.08, '#d873ff'], [0.03, '#fff']]) {
      g.strokeStyle = c;
      g.lineWidth = s * w;
      g.beginPath(); g.roundRect(s * 0.13, s * 0.13, s * 0.74, s * 0.74, s * 0.1); g.stroke();
    }
    star(g, '#5ff5ff', s / 2, s / 2, s * 0.2);
  },
};

function star(g, color, x, y, r, points = 4, inner = 0.32) {
  poly(g, color, Array.from({ length: points * 2 }, (_, i) => {
    const a = (i / (points * 2)) * TAU - Math.PI / 2;
    const k = i % 2 ? r * inner : r;
    return [x + Math.cos(a) * k, y + Math.sin(a) * k];
  }));
}

/* ---------- debris and ambience glyphs, drawn around 0,0 with radius 1 ---------- */
export const GLYPHS = {
  shard: (g, c) => poly(g, c, [[-0.8, -0.6], [0.9, -0.4], [0.2, 0.9]]),
  leaf(g, c) {
    g.fillStyle = c;
    g.beginPath(); g.moveTo(-1, 0); g.quadraticCurveTo(0, -1, 1, 0); g.quadraticCurveTo(0, 1, -1, 0); g.fill();
  },
  ember: (g, c) => disc(g, c, 0, 0, 0.6),
  crystal: (g, c) => poly(g, c, [[0, -1], [0.45, 0], [0, 1], [-0.45, 0]]),
  sprinkle(g, c) {
    g.fillStyle = c;
    g.beginPath(); g.roundRect(-0.9, -0.3, 1.8, 0.6, 0.3); g.fill();
  },
  bubble(g, c) {
    g.strokeStyle = c;
    g.lineWidth = 0.18;
    g.beginPath(); g.arc(0, 0, 0.8, 0, TAU); g.stroke();
    disc(g, '#fffc', -0.3, -0.3, 0.18);
  },
  star: (g, c) => star(g, c, 0, 0, 1),
};

/* ---------- backdrops: the middle is hidden by the board, detail goes top and bottom ---------- */
function hills(g, W, H, base, amp, color, phase, waves = 2) {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(0, H);
  for (let i = 0; i <= 40; i++) {
    const x = i / 40;
    g.lineTo(x * W, H * (base + amp * Math.sin(phase + x * waves * TAU) * 0.6 + amp * 0.4 * Math.sin(phase * 2 + x * 13)));
  }
  g.lineTo(W, H);
  g.fill();
}
function peaks(g, W, H, base, color, cap, list) {
  for (const [x, w, h] of list) {
    poly(g, color, [[W * (x - w), H * base], [W * x, H * (base - h)], [W * (x + w), H * base], [W * (x + w), H], [W * (x - w), H]]);
    if (cap) poly(g, cap, [[W * (x - w * 0.3), H * (base - h * 0.7)], [W * x, H * (base - h)], [W * (x + w * 0.3), H * (base - h * 0.7)], [W * (x + w * 0.08), H * (base - h * 0.78)], [W * (x - w * 0.1), H * (base - h * 0.66)]]);
  }
}
function rays(g, W, H, color) {
  for (const [x, w] of [[0.05, 0.1], [0.34, 0.16], [0.72, 0.09]])
    poly(g, color, [[W * (x + 0.45), 0], [W * (x + 0.45 + w), 0], [W * (x + w - 0.25), H], [W * (x - 0.25), H]]);
}
function halo(g, x, y, r, color) {
  const grad = g.createRadialGradient(x, y, 0, x, y, r);
  grad.addColorStop(0, color);
  grad.addColorStop(1, color.slice(0, 7) + '00');
  g.fillStyle = grad;
  g.fillRect(x - r, y - r, 2 * r, 2 * r);
}

const SCENES = {
  classic(g, W, H) { rays(g, W, H, '#ffffff0d'); },
  jungle(g, W, H) {
    halo(g, W * 0.75, H * 0.08, W * 0.7, '#e8ff7a55');
    hills(g, W, H, 0.72, 0.03, '#0d6b3c', 1);
    hills(g, W, H, 0.82, 0.03, '#0a5531', 3, 3);
    for (const [x, y, k] of [[0.04, 0.99, 1], [0.94, 1, -1], [0.5, 1.06, 1]])
      for (let i = -3; i <= 3; i++) {
        g.save();
        g.translate(W * x, H * y);
        g.rotate(i * 0.38 * k);
        g.fillStyle = i % 2 ? '#0b4526' : '#0e5c30';
        g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(-W * 0.07, -H * 0.09, 0, -H * 0.17); g.quadraticCurveTo(W * 0.07, -H * 0.09, 0, 0); g.fill();
        g.restore();
      }
    g.strokeStyle = '#0a4a2a';
    g.lineWidth = W * 0.014;
    for (const [a, b, d] of [[-0.05, 0.4, 0.1], [0.55, 1.05, 0.08]]) {
      g.beginPath(); g.moveTo(W * a, 0); g.quadraticCurveTo(W * (a + b) / 2, H * d * 1.6, W * b, 0); g.stroke();
    }
  },
  volcano(g, W, H) {
    halo(g, W * 0.5, H * 0.9, W * 0.9, '#ff5a1477');
    poly(g, '#2a0b12', [[-W * 0.1, H], [W * 0.38, H * 0.9], [W * 0.62, H * 0.9], [W * 1.1, H]]);
    poly(g, '#ff7a1c', [[W * 0.38, H * 0.9], [W * 0.62, H * 0.9], [W * 0.56, H * 0.91], [W * 0.58, H * 0.95], [W * 0.53, H * 0.93], [W * 0.5, H * 0.97], [W * 0.45, H * 0.93], [W * 0.42, H * 0.915]]);
    hills(g, W, H, 0.955, 0.012, '#ff5a14', 2, 2);
    hills(g, W, H, 0.97, 0.01, '#ffb52e', 4, 3);
  },
  ice(g, W, H) {
    for (const [y, c] of [[0.05, '#5affc83a'], [0.11, '#7aa8ff3a'], [0.16, '#c07aff2a']]) {
      g.strokeStyle = c;
      g.lineWidth = H * 0.05;
      g.beginPath(); g.moveTo(-20, H * y); g.bezierCurveTo(W * 0.3, H * (y - 0.1), W * 0.6, H * (y + 0.1), W + 20, H * (y - 0.03)); g.stroke();
    }
    peaks(g, W, H, 0.97, '#2f7fb8', '#d8f4ff', [[0.2, 0.34, 0.08], [0.8, 0.4, 0.1]]);
    peaks(g, W, H, 0.99, '#23679c', '#b8e6fa', [[0.5, 0.36, 0.07]]);
    hills(g, W, H, 0.95, 0.01, '#cdeefc', 1);
  },
  candy(g, W, H) {
    for (const [x, y, r] of [[0.12, 0.05, 0.09], [0.24, 0.035, 0.12], [0.36, 0.055, 0.08], [0.76, 0.19, 0.07], [0.86, 0.18, 0.1], [0.97, 0.195, 0.08]]) disc(g, '#ffffff26', W * x, H * y, W * r);
    hills(g, W, H, 0.92, 0.02, '#a93a94', 1);
    for (const [x, y, r] of [[0.13, 0.945, 0.075], [0.86, 0.94, 0.085]]) {
      g.fillStyle = '#ffe3f4';
      g.fillRect(W * x - 3, H * y, 6, H * 0.2);
      disc(g, '#ffd1ec', W * x, H * y, W * r);
      g.strokeStyle = '#ff5fae';
      g.lineWidth = W * r * 0.24;
      g.beginPath();
      for (let a = 0; a < 15; a += 0.2) g.lineTo(W * x + Math.cos(a) * W * r * a / 16, H * y + Math.sin(a) * W * r * a / 16);
      g.stroke();
    }
    hills(g, W, H, 0.975, 0.012, '#ffc2e6', 3, 2);
  },
  sea(g, W, H) {
    rays(g, W, H, '#bffff014');
    hills(g, W, H, 0.9, 0.02, '#07525f', 2);
    for (const [x, h, c] of [[0.05, 0.24, '#0f8a6c'], [0.13, 0.17, '#12a37a'], [0.88, 0.19, '#0f8a6c'], [0.96, 0.27, '#12a37a']]) {
      g.strokeStyle = c;
      g.lineCap = 'round';
      g.lineWidth = W * 0.03;
      g.beginPath(); g.moveTo(W * x, H); g.bezierCurveTo(W * (x + 0.07), H * (1 - h * 0.35), W * (x - 0.07), H * (1 - h * 0.7), W * (x + 0.02), H * (1 - h)); g.stroke();
    }
    hills(g, W, H, 0.965, 0.01, '#e2c98a', 1);
  },
  space(g, W, H) {
    halo(g, W * 0.2, H * 0.15, W * 0.7, '#7a2bff55');
    halo(g, W * 0.9, H * 0.75, W * 0.8, '#ff2b9a3a');
    for (let i = 0; i < 90; i++) disc(g, `rgba(255,255,255,${0.2 + ((i * 37) % 70) / 100})`, ((i * 0.618) % 1) * W, ((i * 0.377 + 0.13) % 1) * H, 0.5 + ((i * 7) % 10) / 9);
    const [x, y, r] = [W * 0.82, H * 0.945, W * 0.1];
    disc(g, '#ff9d5c', x, y, r);
    g.save();
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.clip();
    g.fillStyle = '#e8743c';
    g.fillRect(x - r, y - r * 0.35, 2 * r, r * 0.28);
    g.fillRect(x - r, y + r * 0.25, 2 * r, r * 0.2);
    disc(g, '#0004', x + r * 0.45, y + r * 0.35, r * 1.1);
    g.restore();
    g.strokeStyle = '#ffe0a8';
    g.lineWidth = r * 0.13;
    g.beginPath(); g.ellipse(x, y, r * 1.7, r * 0.42, -0.35, -0.35, Math.PI + 0.35); g.stroke();
  },
};

// hue: explosion colours [start, spread]; drift: ambience vertical speed; root/wave: sound
export const WORLDS = [
  { name: 'Classic', block: 'classic', scene: 'classic', c1: '#1b4fe4', c2: '#1238b4', board: '#101f5e', grid: '#1a2d78', hue: [130, 360], glyph: 'shard', drift: 0, wave: 'triangle', root: 1 },
  { name: 'Jungle', block: 'wood', scene: 'jungle', c1: '#17985a', c2: '#0b5c3a', board: '#08331f', grid: '#10492d', hue: [90, 110], glyph: 'leaf', drift: 26, wave: 'sine', root: 0.89 },
  { name: 'Volcano', block: 'lava', scene: 'volcano', c1: '#8f1d1d', c2: '#4d0d18', board: '#220509', grid: '#3d0d12', hue: [28, 60], glyph: 'ember', drift: -45, wave: 'sawtooth', root: 0.67 },
  { name: 'Ice', block: 'ice', scene: 'ice', c1: '#2560a8', c2: '#123a78', board: '#0b2650', grid: '#163a70', hue: [195, 70], glyph: 'crystal', drift: 34, wave: 'sine', root: 1.33 },
  { name: 'Candy', block: 'candy', scene: 'candy', c1: '#9c3fc4', c2: '#6b2596', board: '#3f1160', grid: '#571d80', hue: [330, 200], glyph: 'sprinkle', drift: 20, wave: 'triangle', root: 1.5 },
  { name: 'Deep Sea', block: 'coral', scene: 'sea', c1: '#0c8a9c', c2: '#064a63', board: '#04303f', grid: '#0a4656', hue: [175, 80], glyph: 'bubble', drift: -30, wave: 'sine', root: 0.75 },
  { name: 'Space', block: 'neon', scene: 'space', c1: '#24125c', c2: '#0f0730', board: '#080418', grid: '#1e1145', hue: [280, 160], glyph: 'star', drift: 8, wave: 'square', root: 1.12 },
];
export const worldOf = (level) => WORLDS[(level - 1) % WORLDS.length];

export function makeSprite(size, paint) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  paint(c.getContext('2d'), size);
  return c;
}
export const worldSprite = (world, size) => makeSprite(size, BLOCKS[world.block]);

/** Paints the world's static backdrop into its own canvas. */
export function paintScene(world, W, H, dpr) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(W * dpr));
  c.height = Math.max(1, Math.round(H * dpr));
  const g = c.getContext('2d');
  g.scale(dpr, dpr);
  g.fillStyle = vgrad(g, 0, H, world.c1, world.c1, world.c2);
  g.fillRect(0, 0, W, H);
  SCENES[world.scene](g, W, H);
  return c;
}

/** Slow floating leaves, embers, snow, bubbles... */
const motes = Array.from({ length: 22 }, () => ({ x: Math.random(), y: Math.random(), k: rnd(0.4, 1), a: rnd(0, TAU) }));
export function drawAmbience(g, world, W, H, t) {
  if (!world.drift) return;
  for (const m of motes) {
    const y = (((m.y * H + (t / 1000) * world.drift * m.k) % H) + H) % H;
    const x = m.x * W + Math.sin(t / 1500 + m.a) * 16;
    const r = W * 0.017 * m.k;
    g.save();
    g.translate(x, y);
    g.rotate(world.glyph === 'bubble' ? 0 : t / 2200 + m.a);
    g.scale(r, r);
    g.globalAlpha = 0.5 * m.k;
    GLYPHS[world.glyph](g, `hsl(${world.hue[0] + (m.a / TAU - 0.5) * world.hue[1]} 90% 75%)`);
    g.restore();
  }
}
