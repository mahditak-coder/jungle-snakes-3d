/** صداهایبازی با Web Audio بدون فایل خارجی. */
let ctx = null;
let muted = false;
try {
  muted = localStorage.getItem('snakes-muted') === '1';
} catch {
  /* ignore */
}

const TONES = {
  click: [520],
  tick: [660],
  ladder: [392, 523, 659, 784],
  snake: [440, 350, 262, 196],
  win: [523, 659, 784, 1046, 1318],
  lose: [300, 240]
};

function ensure() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!ctx) ctx = new Ctx();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

export function playSound(kind) {
  if (muted) return;
  const audio = ensure();
  if (!audio) return;
  const notes = TONES[kind] || TONES.click;
  const now = audio.currentTime;
  notes.forEach((frequency, index) => {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = kind === 'snake' ? 'triangle' : 'sine';
    osc.frequency.value = frequency;
    const at = now + index * 0.1;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.11, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.3);
    osc.connect(gain).connect(audio.destination);
    osc.start(at);
    osc.stop(at + 0.32);
  });
}

export function isMuted() {
  return muted;
}

export function toggleMute() {
  muted = !muted;
  if (muted) stopMusic();
  else startMusic();
  try {
    localStorage.setItem('snakes-muted', muted ? '1' : '0');
  } catch {
    /* ignore */
  }
  if (!muted) playSound('click');
  return muted;
}

let musicTimer = null;
let musicMaster = null;

/** موسیقی محیطی جنگل با نت‌های پنتاتونیک (بدون فایل صوتی خارجی). */
export function startMusic() {
  if (muted || musicTimer) return;
  const audio = ensure();
  if (!audio) return;
  if (!musicMaster) {
    musicMaster = audio.createGain();
    musicMaster.gain.value = 0.045;
    musicMaster.connect(audio.destination);
  }
  const notes = [196, 246.94, 293.66, 392, 329.63, 246.94, 220, 293.66];
  let index = 0;
  musicTimer = setInterval(() => {
    if (muted) return;
    const frequency = notes[index % notes.length];
    index += 1;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = 'triangle';
    osc.frequency.value = frequency;
    const now = audio.currentTime;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.06, now + 0.5);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.1);
    osc.connect(gain).connect(musicMaster);
    osc.start(now);
    osc.stop(now + 2.2);
  }, 1400);
}

export function stopMusic() {
  clearInterval(musicTimer);
  musicTimer = null;
}
