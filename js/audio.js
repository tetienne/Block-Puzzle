// Every sound is synthesised, so there are no audio files to load or license.
let ctx;
let enabled = true;
export const setSound = (on) => (enabled = on);

/** Must be called from a user gesture (browser autoplay policy). */
export function unlock() {
  try {
    ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  } catch { /* no audio available: play silently */ }
}

function tone(freq, { at = 0, dur = 0.15, type = 'triangle', gain = 0.16, to = freq } = {}) {
  if (!enabled || ctx?.state !== 'running') return;
  const t = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + dur);
  amp.gain.setValueAtTime(0.0001, t);
  amp.gain.exponentialRampToValueAtTime(gain, t + 0.008);
  amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(amp).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

let noiseBuffer;
/** Filtered noise: the body of every explosion. */
function boom(power, at = 0) {
  if (!enabled || ctx?.state !== 'running') return;
  if (!noiseBuffer) {
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const t = ctx.currentTime + at;
  const dur = 0.35 + power * 0.08;
  const src = ctx.createBufferSource();
  const filter = ctx.createBiquadFilter();
  const amp = ctx.createGain();
  src.buffer = noiseBuffer;
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(1800 + power * 500, t);
  filter.frequency.exponentialRampToValueAtTime(80, t + dur);
  amp.gain.setValueAtTime(Math.min(0.5, 0.22 + power * 0.05), t);
  amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(filter).connect(amp).connect(ctx.destination);
  src.start(t);
  src.stop(t + dur);
  tone(130, { at, dur, to: 32, type: 'sine', gain: 0.45 });
}

// Each world has its own key and timbre.
let voice = { root: 1, wave: 'triangle' };
export const setVoice = (world) => (voice = world);

const SCALE = [0, 2, 4, 7, 9];
const note = (n) => 523.25 * voice.root * 2 ** ((SCALE[n % 5] + 12 * Math.floor(n / 5)) / 12);

export const sfx = {
  pick: () => tone(420, { dur: 0.07, to: 560, gain: 0.08 }),
  drop: () => tone(210, { dur: 0.1, to: 120, gain: 0.25 }),
  back: () => tone(300, { dur: 0.12, to: 190, gain: 0.08 }),
  deal: () => [0, 1, 2].forEach((i) => tone(note(i), { at: i * 0.06, dur: 0.1, gain: 0.05 })),
  thud: () => tone(150, { dur: 0.14, to: 55, type: 'sine', gain: 0.4 }),
  clear(lines, combo) {
    const base = Math.min(combo - 1, 8);
    const gain = voice.wave === 'square' || voice.wave === 'sawtooth' ? 0.05 : 0.13;
    boom(lines + combo * 0.5);
    for (let i = 0; i < 3 + lines; i++) tone(note(base + i), { at: 0.03 + i * 0.055, dur: 0.35, gain, type: voice.wave });
  },
  level: () => [0, 2, 3, 5, 7, 10].forEach((n, i) => tone(note(n), { at: i * 0.09, dur: 0.45, gain: 0.12 })),
  over: () => [7, 5, 3, 0].forEach((n, i) => tone(note(n) / 2, { at: i * 0.14, dur: 0.3, gain: 0.12 })),
};
