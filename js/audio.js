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

const SCALE = [0, 2, 4, 7, 9];
const note = (n) => 523.25 * 2 ** ((SCALE[n % 5] + 12 * Math.floor(n / 5)) / 12);

export const sfx = {
  pick: () => tone(420, { dur: 0.07, to: 560, gain: 0.08 }),
  drop: () => tone(210, { dur: 0.1, to: 120, gain: 0.25 }),
  back: () => tone(300, { dur: 0.12, to: 190, gain: 0.08 }),
  deal: () => [0, 1, 2].forEach((i) => tone(note(i), { at: i * 0.06, dur: 0.1, gain: 0.05 })),
  clear(lines, combo) {
    const base = Math.min(combo - 1, 6);
    for (let i = 0; i < 3 + lines; i++) tone(note(base + i), { at: i * 0.06, dur: 0.35, gain: 0.13 });
    tone(110, { dur: 0.35, to: 45, type: 'sine', gain: 0.35 });
  },
  over: () => [7, 5, 3, 0].forEach((n, i) => tone(note(n) / 2, { at: i * 0.14, dur: 0.3, gain: 0.12 })),
};
