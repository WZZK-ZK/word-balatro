/**
 * Zero-dependency Web Audio API Synthwave Sound Engine.
 * Supports:
 * - Filtered noise chip-clack transients
 * - Escalating combo pitches & distinct coating timbres
 * - 3-Tier Curse shatter & held-penalty drones
 * - Overdriven WaveShaper sub-bass for Nuke finale
 */

let audioCtx = null;
let masterCompressor = null;
let reverbNode = null;
let reverbSendGain = null;
let noiseBuffer = null;
let shaperCurve = null;
let soundEnabled = true;
let lastHoverTickAt = 0;

let bgmEnabled = true;
let bgmMode = 'idle';
let bgmTimerId = null;
let bgmStep = 0;
let bgmFilter = null;
let bgmGain = null;
let bgmDuckUntil = 0;

const BGM_MODE_CONFIG = {
  idle: { freq: 420, gain: 0.11 },
  nemesis: { freq: 340, gain: 0.12 },
  qte: { freq: 1300, gain: 0.14 },
  settlement: { freq: 2400, gain: 0.17 },
  fever: { freq: 4000, gain: 0.20 }
};

export function isSoundEnabled() {
  return soundEnabled;
}

export function setSoundEnabled(enabled) {
  soundEnabled = Boolean(enabled);
  if (!soundEnabled) {
    stopBgm();
  } else if (bgmEnabled && audioCtx) {
    ensureBgmStarted();
  }
}

export function isBgmEnabled() {
  return bgmEnabled;
}

export function setBgmEnabled(enabled) {
  bgmEnabled = Boolean(enabled);
  if (!bgmEnabled) {
    stopBgm();
  } else if (soundEnabled && audioCtx) {
    ensureBgmStarted();
  }
}

export function stopBgm() {
  if (bgmTimerId) {
    clearInterval(bgmTimerId);
    bgmTimerId = null;
  }
  if (bgmGain && audioCtx) {
    try {
      bgmGain.gain.cancelScheduledValues(audioCtx.currentTime);
      bgmGain.gain.setTargetAtTime(0.0001, audioCtx.currentTime, 0.04);
    } catch (_) {}
  }
}

function createReverbImpulse(ctx, seconds = 0.85, decay = 2.8) {
  const rate = ctx.sampleRate;
  const len = Math.floor(rate * seconds);
  const impulse = ctx.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      const env = Math.pow(1 - i / len, decay);
      data[i] = (Math.random() * 2 - 1) * env;
    }
  }
  return impulse;
}

export function initAudio() {
  if (typeof window === 'undefined') return;
  if (!audioCtx) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (AudioContext) {
      audioCtx = new AudioContext();
      if (typeof audioCtx.createDynamicsCompressor === 'function') {
        masterCompressor = audioCtx.createDynamicsCompressor();
        masterCompressor.threshold.setValueAtTime(-14, audioCtx.currentTime);
        masterCompressor.knee.setValueAtTime(18, audioCtx.currentTime);
        masterCompressor.ratio.setValueAtTime(6, audioCtx.currentTime);
        masterCompressor.attack.setValueAtTime(0.004, audioCtx.currentTime);
        masterCompressor.release.setValueAtTime(0.15, audioCtx.currentTime);
        masterCompressor.connect(audioCtx.destination);
      }
      if (typeof audioCtx.createConvolver === 'function') {
        try {
          reverbNode = audioCtx.createConvolver();
          reverbNode.buffer = createReverbImpulse(audioCtx, 0.85, 2.8);
          reverbSendGain = audioCtx.createGain();
          reverbSendGain.gain.setValueAtTime(0.36, audioCtx.currentTime);
          reverbSendGain.connect(reverbNode);
          reverbNode.connect(getOutputNode());
        } catch (_) {}
      }
      try {
        const cfg = BGM_MODE_CONFIG[bgmMode] || BGM_MODE_CONFIG.idle;
        bgmFilter = audioCtx.createBiquadFilter();
        bgmFilter.type = 'lowpass';
        bgmFilter.Q.setValueAtTime(1.4, audioCtx.currentTime);
        bgmFilter.frequency.setValueAtTime(cfg.freq, audioCtx.currentTime);

        bgmGain = audioCtx.createGain();
        bgmGain.gain.setValueAtTime(bgmEnabled && soundEnabled ? cfg.gain : 0.0001, audioCtx.currentTime);
        bgmFilter.connect(bgmGain);
        bgmGain.connect(getOutputNode());
      } catch (_) {}
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  if (audioCtx && soundEnabled && bgmEnabled) {
    ensureBgmStarted();
  }
}

function getOutputNode() {
  return masterCompressor || audioCtx.destination;
}

function routeAudio(gainNode, wetReverb = false) {
  gainNode.connect(getOutputNode());
  if (wetReverb && reverbSendGain) {
    gainNode.connect(reverbSendGain);
  }
}

function scheduleBgmTick() {
  if (!soundEnabled || !bgmEnabled || !audioCtx || audioCtx.state !== 'running' || !bgmFilter || !bgmGain) {
    return;
  }
  if (performance.now() < bgmDuckUntil) {
    bgmStep = (bgmStep + 1) % 32;
    return;
  }
  try {
    const now = audioCtx.currentTime;
    // Am7 -> Fmaj7 -> Cmaj7 -> G6 (8 eighth-notes per bar)
    const bar = Math.floor(bgmStep / 8) % 4;
    const stepInBar = bgmStep % 8;
    const bassRoots = [110.0, 87.31, 130.81, 98.0];
    const chordPads = [
      [220.0, 261.63, 329.63, 392.0],
      [174.61, 220.0, 261.63, 329.63],
      [261.63, 329.63, 392.0, 493.88],
      [196.0, 246.94, 293.66, 329.63]
    ];
    const rootFreq = bassRoots[bar];
    const bassOct = stepInBar % 2 === 1 ? rootFreq * 2 : rootFreq;

    // Warm driving bass pulse
    const bassOsc = audioCtx.createOscillator();
    const bassEnv = audioCtx.createGain();
    bassOsc.type = 'sawtooth';
    bassOsc.frequency.setValueAtTime(bassOct, now);
    bassEnv.gain.setValueAtTime(0.001, now);
    bassEnv.gain.linearRampToValueAtTime(0.18, now + 0.015);
    bassEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    bassOsc.connect(bassEnv);
    bassEnv.connect(bgmFilter);
    bassOsc.start(now);
    bassOsc.stop(now + 0.25);

    // Subtle D2 cello drone when holding a 3-tier Nemesis in hand
    if (bgmMode === 'nemesis' && stepInBar === 0) {
      const drone = audioCtx.createOscillator();
      const droneEnv = audioCtx.createGain();
      drone.type = 'sawtooth';
      drone.frequency.setValueAtTime(73.42, now);
      droneEnv.gain.setValueAtTime(0.001, now);
      droneEnv.gain.linearRampToValueAtTime(0.14, now + 0.25);
      droneEnv.gain.exponentialRampToValueAtTime(0.001, now + 1.9);
      drone.connect(droneEnv);
      droneEnv.connect(bgmFilter);
      drone.start(now);
      drone.stop(now + 1.95);
    }

    // Lush pad on bar start
    if (stepInBar === 0) {
      const notes = chordPads[bar];
      for (let i = 0; i < 3; i++) {
        const pad = audioCtx.createOscillator();
        const padEnv = audioCtx.createGain();
        pad.type = 'triangle';
        pad.frequency.setValueAtTime(notes[i], now);
        padEnv.gain.setValueAtTime(0.001, now);
        padEnv.gain.linearRampToValueAtTime(0.055, now + 0.18);
        padEnv.gain.exponentialRampToValueAtTime(0.001, now + 2.05);
        pad.connect(padEnv);
        padEnv.connect(bgmFilter);
        pad.start(now);
        pad.stop(now + 2.1);
      }
    }

    // Active arp for settlement / fever / qte
    if (bgmMode === 'qte' || bgmMode === 'settlement' || bgmMode === 'fever') {
      const padNotes = chordPads[bar];
      const arpNote = padNotes[stepInBar % padNotes.length] * (bgmMode === 'fever' && stepInBar % 2 === 1 ? 2 : 1);
      const arpOsc = audioCtx.createOscillator();
      const arpEnv = audioCtx.createGain();
      arpOsc.type = bgmMode === 'fever' ? 'square' : 'triangle';
      arpOsc.frequency.setValueAtTime(arpNote, now);
      arpEnv.gain.setValueAtTime(bgmMode === 'fever' ? 0.08 : 0.055, now);
      arpEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      arpOsc.connect(arpEnv);
      arpEnv.connect(bgmFilter);
      arpOsc.start(now);
      arpOsc.stop(now + 0.17);

      // Soft off-beat hi-hat noise
      if (stepInBar % 2 === 1) {
        const buf = getNoiseBuffer();
        if (buf) {
          const hat = audioCtx.createBufferSource();
          hat.buffer = buf;
          const hp = audioCtx.createBiquadFilter();
          hp.type = 'highpass';
          hp.frequency.setValueAtTime(6500, now);
          const hEnv = audioCtx.createGain();
          hEnv.gain.setValueAtTime(bgmMode === 'fever' ? 0.045 : 0.025, now);
          hEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
          hat.connect(hp);
          hp.connect(hEnv);
          hEnv.connect(bgmGain);
          hat.start(now);
          hat.stop(now + 0.05);
        }
      }
    }
  } catch (_) {}
  bgmStep = (bgmStep + 1) % 32;
}

function ensureBgmStarted() {
  if (!soundEnabled || !bgmEnabled || typeof window === 'undefined' || !audioCtx) return;
  if (!bgmTimerId) {
    bgmTimerId = setInterval(scheduleBgmTick, 280);
  }
}

export function setBgmMode(mode = 'idle') {
  bgmMode = BGM_MODE_CONFIG[mode] ? mode : 'idle';
  if (!audioCtx || !bgmFilter || !bgmGain) return;
  try {
    const cfg = BGM_MODE_CONFIG[bgmMode];
    const now = audioCtx.currentTime;
    bgmFilter.frequency.setTargetAtTime(cfg.freq, now, 0.09);
    if (soundEnabled && bgmEnabled && performance.now() >= bgmDuckUntil) {
      bgmGain.gain.setTargetAtTime(cfg.gain, now, 0.09);
    }
  } catch (_) {}
}

export function duckBgm(durationMs = 260) {
  bgmDuckUntil = performance.now() + durationMs;
  if (!audioCtx || !bgmGain) return;
  try {
    const now = audioCtx.currentTime;
    const cfg = BGM_MODE_CONFIG[bgmMode] || BGM_MODE_CONFIG.idle;
    bgmGain.gain.cancelScheduledValues(now);
    bgmGain.gain.setTargetAtTime(0.004, now, 0.012);
    if (soundEnabled && bgmEnabled) {
      bgmGain.gain.setTargetAtTime(cfg.gain, now + durationMs / 1000, 0.08);
    }
  } catch (_) {}
}

function getNoiseBuffer() {
  if (!audioCtx) return null;
  if (noiseBuffer) return noiseBuffer;
  const len = Math.floor(audioCtx.sampleRate * 0.1);
  const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buf;
  return noiseBuffer;
}

function getOverdriveCurve() {
  if (shaperCurve) return shaperCurve;
  const n = 256;
  const curve = new Float32Array(n);
  const drive = 3.2;
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = Math.tanh(x * drive);
  }
  shaperCurve = curve;
  return shaperCurve;
}

export function playNoiseClack(duration = 0.018, filterFreq = 2600, gainVal = 0.09, delay = 0) {
  if (!soundEnabled || typeof window === 'undefined') return;
  try {
    initAudio();
    if (!audioCtx) return;
    const buf = getNoiseBuffer();
    if (!buf) return;
    const now = audioCtx.currentTime + delay;
    const src = audioCtx.createBufferSource();
    src.buffer = buf;

    const filter = audioCtx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, now);
    filter.Q.setValueAtTime(2.0, now);

    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(getOutputNode());
    src.start(now);
    src.stop(now + duration);
  } catch (_) {}
}

export function playTone(freq, type = 'sine', duration = 0.12, gainVal = 0.16, delay = 0, wetReverb = false) {
  if (!soundEnabled || typeof window === 'undefined') return;
  try {
    initAudio();
    if (!audioCtx) return;
    const now = audioCtx.currentTime + delay;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    routeAudio(gain, wetReverb);
    osc.start(now);
    osc.stop(now + duration);
  } catch (_) {}
}

function playFreqSweep(startFreq, endFreq, type = 'sine', duration = 0.16, gainVal = 0.22, delay = 0, useOverdrive = false, wetReverb = false) {
  if (!soundEnabled || typeof window === 'undefined') return;
  try {
    initAudio();
    if (!audioCtx) return;
    const now = audioCtx.currentTime + delay;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, startFreq), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    if (useOverdrive) {
      const shaper = audioCtx.createWaveShaper();
      shaper.curve = getOverdriveCurve();
      shaper.oversample = '2x';
      osc.connect(shaper);
      shaper.connect(gain);
    } else {
      osc.connect(gain);
    }
    routeAudio(gain, wetReverb);
    osc.start(now);
    osc.stop(now + duration);
  } catch (_) {}
}

const PENTATONIC_SCALE = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98, 1760.0];

export function playCardHoverTick() {
  if (!soundEnabled || !audioCtx || typeof window === 'undefined') return;
  const nowMs = performance.now();
  if (nowMs - lastHoverTickAt < 65) return;
  lastHoverTickAt = nowMs;
  playNoiseClack(0.010, 4200, 0.026, 0);
  playTone(2150, 'sine', 0.025, 0.022, 0);
}

export function playIgnitionPulse(stepIndex = 1, kind = 'card', tier = 'high') {
  if (!soundEnabled || typeof window === 'undefined') return;
  const idx = Math.min(7, Math.max(0, stepIndex - 1));
  const freq = PENTATONIC_SCALE[idx];
  if (kind === 'card') {
    playNoiseClack(0.014, 3400, 0.065, 0);
    playTone(freq, 'triangle', 0.09, 0.14, 0);
    return;
  }
  if (kind === 'joker') {
    playNoiseClack(0.018, 2800, 0.085, 0);
    playTone(freq, 'triangle', 0.11, 0.14, 0);
    playTone(freq * 1.5, 'sine', 0.12, 0.10, 0.018);
    return;
  }
  if (kind === 'accuracy') {
    if (tier === 'high') {
      playNoiseClack(0.016, 4400, 0.08, 0);
      playTone(freq * 1.25, 'sine', 0.12, 0.14, 0, true);
      playTone(freq * 1.5, 'triangle', 0.16, 0.15, 0.032, true);
    } else if (tier === 'low') {
      playNoiseClack(0.014, 1800, 0.06, 0);
      playTone(293.66, 'triangle', 0.10, 0.11, 0);
      playTone(220.0, 'sine', 0.13, 0.10, 0.035);
    } else {
      playNoiseClack(0.015, 3000, 0.07, 0);
      playTone(659.25, 'sine', 0.11, 0.12, 0);
    }
  }
}

export function playShopRefreshFlip() {
  if (!soundEnabled || typeof window === 'undefined') return;
  for (let i = 0; i < 4; i++) {
    const delay = i * 0.055;
    playNoiseClack(0.018, 2400 + i * 350, 0.075, delay);
    playTone(420 + i * 65, 'triangle', 0.05, 0.08, delay);
  }
}

export function playShopPurchaseClink(itemType = 'joker') {
  if (!soundEnabled || typeof window === 'undefined') return;
  playNoiseClack(0.020, 4600, 0.10, 0);
  playTone(1567.98, 'sine', 0.10, 0.12, 0);
  playTone(2093.0, 'sine', 0.09, 0.09, 0.02);
  if (itemType === 'planet') {
    [659.25, 987.77, 1318.5].forEach((n, idx) => {
      playTone(n, 'triangle', 0.18, 0.15, 0.03 + idx * 0.035, true);
    });
  } else if (itemType === 'joker') {
    playFreqSweep(190, 95, 'triangle', 0.08, 0.16, 0.02);
    playTone(783.99, 'triangle', 0.14, 0.16, 0.035);
  } else {
    playTone(1174.66, 'sine', 0.12, 0.13, 0.025);
    playTone(1479.98, 'sine', 0.14, 0.12, 0.05);
  }
}

export function playCardSelectSound(selectedCount) {
  playNoiseClack(0.022, 3400, 0.085, 0);
  playNoiseClack(0.015, 2100, 0.05, 0.012);
  const f = PENTATONIC_SCALE[Math.min(Math.max(0, selectedCount - 1), 4)];
  playTone(f, 'triangle', 0.085, 0.13);
}

export function playCardDeselectSound() {
  playNoiseClack(0.018, 1900, 0.06, 0);
  playTone(293.66, 'sine', 0.06, 0.10);
}

export function playDealShuffleSound() {
  for (let i = 0; i < 3; i++) {
    playNoiseClack(0.02, 2700 + i * 350, 0.065, i * 0.038);
  }
}

export function playCritChime(comboStep) {
  const base = 440 * Math.pow(1.12, comboStep);
  playTone(base, 'sine', 0.14, 0.18, 0);
  playTone(base * 1.5, 'triangle', 0.22, 0.2, 0.05);
}

export function playCascadeTick(comboIndex, isMiss = false) {
  if (isMiss) {
    playTone(170, 'sawtooth', 0.16, 0.2);
    return;
  }
  const idx = Math.min(Math.max(0, comboIndex - 1), PENTATONIC_SCALE.length - 1);
  const freq = PENTATONIC_SCALE[idx];
  // Chunky poker-chip thock + crisp clack + layered pentatonic chord voice
  playFreqSweep(195, 72, 'triangle', 0.065, 0.24, 0);
  playNoiseClack(0.02, 2400 + Math.min(comboIndex, 10) * 200, 0.14);
  playTone(freq, 'triangle', 0.14, 0.24, 0);
  playTone(freq * 2, 'sine', 0.11, 0.11, 0.01);
  if (comboIndex >= 3) {
    playTone(freq * 1.5, 'sine', 0.12, 0.09, 0.015);
  }
}

export function playJokerPing(comboIndex) {
  const idx = Math.min(Math.max(0, comboIndex + 1), PENTATONIC_SCALE.length - 1);
  const freq = PENTATONIC_SCALE[idx];
  playNoiseClack(0.018, 3600, 0.11);
  playFreqSweep(170, 62, 'sine', 0.08, 0.2, 0);
  playTone(freq, 'triangle', 0.15, 0.24, 0);
  playTone(freq * 1.5, 'triangle', 0.16, 0.16, 0.025);
}

export function playMultSlash(comboIndex = 1, isMega = false) {
  const idx = Math.min(Math.max(0, comboIndex + 2), PENTATONIC_SCALE.length - 1);
  const freq = PENTATONIC_SCALE[idx];
  playNoiseClack(0.032, 4200, isMega ? 0.22 : 0.16, 0);
  playFreqSweep(isMega ? 150 : 120, 42, 'sine', 0.14, isMega ? 0.30 : 0.20, 0, isMega, true);
  playTone(freq, 'sawtooth', 0.13, isMega ? 0.16 : 0.11, 0.01, true);
  playTone(freq * 2, 'triangle', 0.18, isMega ? 0.22 : 0.16, 0.025, true);
}

export function playExorcismBell(curseLevel = 2) {
  const partials = curseLevel >= 3 ? [523.25, 1046.5, 1580, 2410] : [440, 880, 1340, 2020];
  partials.forEach((f, idx) => {
    playTone(f, 'sine', 0.42 - idx * 0.05, 0.14 / (idx * 0.6 + 1), idx * 0.012, true);
  });
}

export function playRelicSignature(jokerId, comboIndex = 1) {
  if (jokerId === 'j_swift') {
    playNoiseClack(0.012, 4800, 0.13, 0);
    playNoiseClack(0.012, 3600, 0.13, 0.045);
    playTone(1318.51, 'sine', 0.14, 0.18, 0.055, true);
    return;
  }
  if (jokerId === 'j_bounty_ledger') {
    playNoiseClack(0.028, 1600, 0.14, 0);
    playNoiseClack(0.022, 3000, 0.12, 0.035);
    playTone(783.99, 'triangle', 0.16, 0.2, 0.02, true);
    return;
  }
  if (jokerId === 'j_bounty_relay') {
    playNoiseClack(0.026, 5200, 0.15, 0);
    playFreqSweep(380, 1180, 'sawtooth', 0.11, 0.14, 0.01, false, true);
    playTone(1567.98, 'triangle', 0.15, 0.18, 0.06, true);
    return;
  }
  if (jokerId === 'j_solo_cannon' || jokerId === 'j_spectrum_prism') {
    playMultSlash(comboIndex, jokerId === 'j_spectrum_prism');
    return;
  }
  playJokerPing(comboIndex);
}

export function playScoreBombHit(isNuke = false) {
  playNoiseClack(0.035, 3600, isNuke ? 0.20 : 0.14, 0);
  playFreqSweep(isNuke ? 160 : 130, 48, 'sine', 0.16, isNuke ? 0.30 : 0.20, 0, isNuke, true);
  playTone(1318.51, 'sine', 0.16, 0.14, 0.01, true);
  playTone(1975.53, 'triangle', 0.18, 0.12, 0.025, true);
}

export function playQteComboHit(streakCount = 1, isSwift = false) {
  const idx = Math.min(Math.max(0, streakCount - 1), PENTATONIC_SCALE.length - 1);
  const f = PENTATONIC_SCALE[idx];
  playNoiseClack(0.016, 3200, 0.10, 0);
  playTone(f, 'triangle', 0.14, 0.20, 0, isSwift);
  playTone(f * 1.5, 'sine', 0.18, 0.16, 0.03, isSwift);
  if (isSwift) {
    playTone(f * 2, 'triangle', 0.20, 0.14, 0.05, true);
  }
}

export function playQteHeartbeat() {
  playFreqSweep(68, 42, 'sine', 0.09, 0.18, 0);
  playFreqSweep(64, 38, 'sine', 0.10, 0.14, 0.13);
}

export function playImpactRiser(durationSec = 0.15) {
  if (!soundEnabled || typeof window === 'undefined') return;
  try {
    initAudio();
    if (!audioCtx) return;
    const now = audioCtx.currentTime;
    const len = Math.floor(audioCtx.sampleRate * Math.min(0.25, durationSec));
    const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const src = audioCtx.createBufferSource();
    src.buffer = buf;

    const filter = audioCtx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(3.2, now);
    filter.frequency.setValueAtTime(400, now);
    filter.frequency.exponentialRampToValueAtTime(3600, now + durationSec);

    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0.04, now);
    gain.gain.exponentialRampToValueAtTime(0.22, now + durationSec);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(getOutputNode());
    src.start(now);
    src.stop(now + durationSec);

    playFreqSweep(180, 560, 'sine', durationSec, 0.14, 0);
  } catch (_) {}
}

export function playCashoutTick(stepIndex = 0) {
  const f = PENTATONIC_SCALE[Math.min(Math.max(0, stepIndex), 6)];
  playNoiseClack(0.014, 3400, 0.08, 0);
  playTone(f, 'triangle', 0.09, 0.16, 0);
  playTone(stepIndex % 2 === 0 ? 2093 : 2637.02, 'sine', 0.08, 0.11, 0.015);
}

export function playCoinCascade(count = 6) {
  const notes = [1760, 2093, 2349.32, 2637.02];
  const n = Math.min(8, Math.max(3, count));
  for (let i = 0; i < n; i++) {
    const f = notes[i % notes.length];
    const delay = i * 0.042;
    playTone(f, 'sine', 0.085, 0.09, delay);
    playTone(f * 1.5, 'triangle', 0.065, 0.045, delay + 0.008);
  }
}

export function playCoatingBurst(coatingId) {
  if (coatingId === 'holo') {
    [880, 1320, 1760].forEach((n, idx) => {
      playTone(n, 'sine', 0.15, 0.12, idx * 0.025);
    });
  } else if (coatingId === 'foil') {
    [1046.5, 1318.5, 1567.98, 2093].forEach((n, idx) => {
      playTone(n, 'triangle', 0.14, 0.12, idx * 0.022);
    });
  } else if (coatingId === 'prism') {
    playFreqSweep(320, 980, 'sawtooth', 0.14, 0.11, 0);
    playTone(1480, 'sine', 0.16, 0.14, 0.04);
  }
}

export function playHitstopCrack(isBounty = false) {
  playNoiseClack(0.028, 3800, 0.13);
  playFreqSweep(900, 240, 'triangle', 0.055, 0.2, 0);
  const chord = isBounty ? [523.25, 659.25, 783.99, 1046.5] : [587.3, 880, 1174.6];
  chord.forEach((n, idx) => {
    playTone(n, 'sine', 0.19, 0.14, 0.025 + idx * 0.025);
  });
}

export function playCurseShatter(curseLevel = 1) {
  if (curseLevel >= 3) {
    // 3-Tier Nemesis shatter: crisp black-gold glass crack + overdriven sub-thud + blazing chord w/ reverb
    playNoiseClack(0.045, 4800, 0.24, 0);
    playNoiseClack(0.05, 3200, 0.20, 0.03);
    playFreqSweep(125, 30, 'sine', 0.28, 0.34, 0, true, true);
    [1760, 2217.46, 2959.96].forEach((n, idx) => {
      playTone(n, 'sine', 0.10, 0.09, idx * 0.014, true);
    });
    [523.25, 783.99, 1046.5, 1567.98].forEach((n, idx) => {
      playTone(n, 'triangle', 0.26, 0.20, 0.02 + idx * 0.024, true);
    });
  } else if (curseLevel === 2) {
    playNoiseClack(0.036, 4200, 0.19, 0);
    playFreqSweep(760, 190, 'triangle', 0.09, 0.24, 0, false, true);
    [1480, 1975.53].forEach((n, idx) => {
      playTone(n, 'sine', 0.09, 0.08, idx * 0.015, true);
    });
    [440, 587.33, 880, 1174.66].forEach((n, idx) => {
      playTone(n, 'sine', 0.22, 0.17, 0.02 + idx * 0.024, true);
    });
  } else {
    playHitstopCrack(true);
  }
}

export function playCursePenaltyTick(curseLevel = 1) {
  const startFreq = curseLevel >= 3 ? 135 : curseLevel === 2 ? 150 : 165;
  playNoiseClack(0.026, 1100, 0.14);
  playFreqSweep(startFreq, 60, 'sawtooth', 0.20, 0.20, 0);
}

export function playCollisionImpact(tier = 'normal') {
  if (tier === 'normal') {
    playNoiseClack(0.022, 2600, 0.12);
    playFreqSweep(135, 58, 'sine', 0.14, 0.18, 0);
    playTone(523.25, 'triangle', 0.18, 0.20, 0);
    playTone(659.25, 'sine', 0.20, 0.17, 0.035);
    return;
  }
  if (tier === 'finish_tap') {
    playNoiseClack(0.024, 3000, 0.14);
    playFreqSweep(140, 52, 'sine', 0.16, 0.22, 0);
    [523.25, 659.25, 783.99].forEach((n, idx) => {
      playTone(n, 'triangle', 0.20, 0.19, idx * 0.04, true);
    });
    return;
  }
  if (tier === 'surge') {
    playNoiseClack(0.04, 2100, 0.20);
    playFreqSweep(120, 34, 'sine', 0.28, 0.36, 0, true, true);
    playFreqSweep(180, 50, 'triangle', 0.16, 0.24, 0, false, true);
    [440, 554.37, 659.25, 880].forEach((n, idx) => {
      playTone(n, 'triangle', 0.24, 0.22, 0.03 + idx * 0.038, true);
    });
    return;
  }
  // nuke: overdriven sub-bass punch + metallic shatter noise + 5-note synth-rock fanfare w/ hall reverb
  playNoiseClack(0.06, 2300, 0.26, 0);
  playNoiseClack(0.045, 4400, 0.20, 0.02);
  playFreqSweep(135, 26, 'sine', 0.38, 0.44, 0, true, true);
  playFreqSweep(210, 44, 'triangle', 0.20, 0.30, 0, true, true);
  [523.25, 659.25, 783.99, 1046.5, 1567.98].forEach((n, idx) => {
    playTone(n, 'triangle', 0.32, 0.24, 0.03 + idx * 0.042, true);
  });
}

export function playErrorBuzz() {
  playTone(155, 'sawtooth', 0.22, 0.16, 0);
  playTone(130, 'sawtooth', 0.25, 0.16, 0.08);
}

export function playScoreExplosion(isMega) {
  const notes = isMega ? [523.25, 659.25, 783.99, 1046.5, 1318.5] : [440, 554.37, 659.25, 880];
  notes.forEach((n, idx) => {
    playTone(n, 'triangle', 0.22, 0.18, idx * 0.055, Boolean(isMega));
  });
}
