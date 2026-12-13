/**
 * Dual-Track Hybrid Sound Engine: Real Foley Samples + Zero-Dependency Web Audio Synth.
 * Supports:
 * - Manifest-driven OGG/MP3/WAV Foley preloading with randomized pitch jitter & reverb send
 * - Automatic zero-error fallback to procedural synth voices when samples are not installed
 * - Escalating combo pitches, coating timbres & brass/cardstock foley transients
 * - 3-Tier Curse shatter & held-penalty drones
 * - Overdriven WaveShaper sub-bass & SFX bus dynamics compression
 */

export const SFX_CATALOG = Object.freeze({
  card_hover: { file: 'card_hover.ogg', label: '轻掠卡纸', desc: '指针掠过手牌的轻微卡纸摩擦', defaultGain: 0.22, defaultJitter: 0.06 },
  card_select: { file: 'card_select.ogg', label: '抽起选牌', desc: '选中抬起词牌的脆响', defaultGain: 0.48, defaultJitter: 0.05 },
  card_deselect: { file: 'card_deselect.ogg', label: '放回牌面', desc: '取消选牌落回桌面', defaultGain: 0.36, defaultJitter: 0.05 },
  card_deal: { file: 'card_deal.ogg', label: '发牌出鞘', desc: '发牌飞入与黑市翻新牌面', defaultGain: 0.42, defaultJitter: 0.06 },
  chip_thock: { file: 'chip_thock.ogg', label: '筹码顿响', desc: '逐牌结算与筹码推进敲击', defaultGain: 0.56, defaultJitter: 0.055 },
  joker_click: { file: 'joker_click.ogg', label: '机关锁扣', desc: '小丑与遗物黄铜机关点火', defaultGain: 0.54, defaultJitter: 0.05 },
  mult_slash: { file: 'mult_slash.ogg', label: '倍率斩击', desc: '乘算倍率跳变金属清响', defaultGain: 0.58, defaultJitter: 0.05 },
  crit_chime: { file: 'crit_chime.ogg', label: '暴击风铃', desc: '极速暴击、QTE 连击与准确率高光', defaultGain: 0.52, defaultJitter: 0.045 },
  curse_shatter: { file: 'curse_shatter.ogg', label: '暗晶破咒', desc: '错词破咒与 Boss 火漆封印碎裂', defaultGain: 0.68, defaultJitter: 0.045 },
  exorcism_bell: { file: 'exorcism_bell.ogg', label: '净尘铜钟', desc: '深渊宿敌词彻底洗白', defaultGain: 0.60, defaultJitter: 0.035 },
  impact_riser: { file: 'impact_riser.ogg', label: '蓄力抽空', desc: '高潮合分撞击前的短促升压', defaultGain: 0.52, defaultJitter: 0.03 },
  impact_heavy: { file: 'impact_heavy.ogg', label: '重磅轰击', desc: 'Surge / Nuke / Overkill 炮弹砸击', defaultGain: 0.78, defaultJitter: 0.04 },
  impact_light: { file: 'impact_light.ogg', label: '轻锤落地', desc: '普通合分落地与补刀过关', defaultGain: 0.54, defaultJitter: 0.05 },
  coin_clink: { file: 'coin_clink.ogg', label: '黄铜钱币', desc: '过关赏金与黑市购入钱币声', defaultGain: 0.48, defaultJitter: 0.055 },
  error_thud: { file: 'error_thud.ogg', label: '低沉误触', desc: '答错或留手诅咒扣分提醒', defaultGain: 0.48, defaultJitter: 0.05 }
});

const sfxBuffers = new Map();
let sfxBusGain = null;
let sfxManifestPromise = null;
let sfxManifestState = {
  loaded: false,
  installedCount: 0,
  failedKeys: []
};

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
      try {
        sfxBusGain = audioCtx.createGain();
        sfxBusGain.gain.setValueAtTime(0.92, audioCtx.currentTime);
        sfxBusGain.connect(getOutputNode());
      } catch (_) {}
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
  if (audioCtx && !sfxManifestPromise && typeof fetch === 'function') {
    void preloadSfxSamples();
  }
}

export function registerSfxBuffer(key, audioBuffer) {
  if (!key || !SFX_CATALOG[key] || !audioBuffer) return false;
  sfxBuffers.set(key, audioBuffer);
  return true;
}

export function unregisterSfxBuffer(key) {
  return sfxBuffers.delete(key);
}

export function getSfxStatus() {
  return {
    totalSlots: Object.keys(SFX_CATALOG).length,
    loadedCount: sfxBuffers.size,
    loadedKeys: Array.from(sfxBuffers.keys()),
    manifestLoaded: sfxManifestState.loaded,
    installedCount: sfxManifestState.installedCount,
    failedKeys: [...sfxManifestState.failedKeys]
  };
}

const DEFAULT_SFX_MANIFEST_URL = new URL('../../assets/sfx/manifest.json', import.meta.url).href;

export async function preloadSfxSamples(manifestUrl = DEFAULT_SFX_MANIFEST_URL) {
  if (typeof window === 'undefined' || typeof fetch !== 'function') {
    return getSfxStatus();
  }
  if (sfxManifestPromise) {
    return sfxManifestPromise;
  }
  sfxManifestPromise = (async () => {
    try {
      const resolvedManifestUrl = new URL(manifestUrl, window.location.href).href;
      const resp = await fetch(resolvedManifestUrl, { cache: 'no-store' });
      if (!resp.ok) {
        return getSfxStatus();
      }
      const manifest = await resp.json();
      sfxManifestState.loaded = true;
      const samplesMap = manifest && typeof manifest.samples === 'object' && manifest.samples
        ? manifest.samples
        : {};
      const appRootUrl = new URL('../../', import.meta.url).href;
      const baseDirUrl = manifest?.basePath
        ? new URL(manifest.basePath.endsWith('/') ? manifest.basePath : `${manifest.basePath}/`, appRootUrl).href
        : new URL('./', resolvedManifestUrl).href;
      const rawInstalled = Array.isArray(manifest?.installed) ? manifest.installed : [];
      const keysToLoad = rawInstalled.includes('*')
        ? Object.keys(SFX_CATALOG)
        : rawInstalled.filter(k => Boolean(SFX_CATALOG[k]));
      sfxManifestState.installedCount = keysToLoad.length;

      if (!keysToLoad.length || !audioCtx) {
        return getSfxStatus();
      }

      const failed = [];
      await Promise.all(keysToLoad.map(async (key) => {
        if (sfxBuffers.has(key)) return;
        const fileName = samplesMap[key] || SFX_CATALOG[key]?.file;
        if (!fileName) return;
        try {
          const audioResp = await fetch(new URL(fileName, baseDirUrl).href);
          if (!audioResp.ok) {
            failed.push(key);
            return;
          }
          const arrBuf = await audioResp.arrayBuffer();
          const decoded = await audioCtx.decodeAudioData(arrBuf.slice(0));
          sfxBuffers.set(key, decoded);
        } catch (_) {
          failed.push(key);
        }
      }));
      sfxManifestState.failedKeys = failed;
    } catch (_) {
      // Manifest absent or offline: cleanly stick to procedural synth fallback
    }
    return getSfxStatus();
  })();
  return sfxManifestPromise;
}

export function playFoleySample(key, opts = {}) {
  if (!soundEnabled || typeof window === 'undefined') return false;
  const buffer = sfxBuffers.get(key);
  if (!buffer) return false;
  try {
    initAudio();
    if (!audioCtx) return false;
    const meta = SFX_CATALOG[key] || {};
    const gainVal = Math.max(0.001, Math.min(1.5, opts.gain ?? meta.defaultGain ?? 0.6));
    const baseRate = opts.rate ?? 1.0;
    const jitter = opts.jitter ?? meta.defaultJitter ?? 0.055;
    const delay = Math.max(0, opts.delay || 0);
    const wet = opts.wetReverb ?? 0.12;
    const maxDuration = Math.max(0, opts.maxDuration || 0);

    const startTime = audioCtx.currentTime + delay;
    const src = audioCtx.createBufferSource();
    src.buffer = buffer;
    const rateJitter = jitter > 0 ? (Math.random() * 2 - 1) * jitter : 0;
    const finalRate = Math.max(0.45, Math.min(2.6, baseRate * (1 + rateJitter)));
    src.playbackRate.setValueAtTime(finalRate, startTime);

    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(gainVal, startTime);

    const busTarget = sfxBusGain || getOutputNode();
    gain.connect(busTarget);
    if (wet && reverbSendGain) {
      if (typeof wet === 'number' && wet > 0 && wet < 1) {
        const wetGain = audioCtx.createGain();
        wetGain.gain.setValueAtTime(wet, startTime);
        gain.connect(wetGain);
        wetGain.connect(reverbSendGain);
      } else {
        gain.connect(reverbSendGain);
      }
    }

    if (maxDuration > 0) {
      const stopAt = startTime + maxDuration;
      gain.gain.setValueAtTime(gainVal, Math.max(startTime, stopAt - 0.02));
      gain.gain.exponentialRampToValueAtTime(0.0001, stopAt);
      src.start(startTime);
      src.stop(stopAt + 0.01);
    } else {
      src.start(startTime);
    }

    src.onended = () => {
      try { src.disconnect(); } catch (_) {}
      try { gain.disconnect(); } catch (_) {}
    };
    return true;
  } catch (_) {
    return false;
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
  if (playFoleySample('card_hover', { gain: 0.22, rate: 1.02, jitter: 0.06, wetReverb: 0.03, maxDuration: 0.1 })) {
    return;
  }
  playNoiseClack(0.010, 4200, 0.026, 0);
  playTone(2150, 'sine', 0.025, 0.022, 0);
}

export function playIgnitionPulse(stepIndex = 1, kind = 'card', tier = 'high') {
  if (!soundEnabled || typeof window === 'undefined') return;
  const idx = Math.min(7, Math.max(0, stepIndex - 1));
  const freq = PENTATONIC_SCALE[idx];
  const foleyKey = kind === 'joker'
    ? 'joker_click'
    : kind === 'accuracy'
      ? (tier === 'low' ? 'error_thud' : 'crit_chime')
      : 'chip_thock';
  const foleyRate = kind === 'accuracy' && tier === 'low' ? 0.96 : 1 + idx * 0.04;
  if (playFoleySample(foleyKey, { gain: kind === 'card' ? 0.52 : 0.56, rate: foleyRate, jitter: 0.05, wetReverb: kind === 'accuracy' ? 0.2 : 0.1 })) {
    if (!(kind === 'accuracy' && tier === 'low')) {
      playTone(freq * (kind === 'accuracy' ? 1.25 : 1), 'sine', 0.09, 0.055, 0, kind === 'accuracy');
    }
    return;
  }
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
  if (playFoleySample('card_deal', { gain: 0.44, rate: 1.08, jitter: 0.06, wetReverb: 0.08 })) {
    playFoleySample('card_deal', { gain: 0.34, rate: 1.15, jitter: 0.06, delay: 0.07, wetReverb: 0.08 });
    playTone(659.25, 'triangle', 0.06, 0.05, 0.02);
    return;
  }
  for (let i = 0; i < 4; i++) {
    const delay = i * 0.055;
    playNoiseClack(0.018, 2400 + i * 350, 0.075, delay);
    playTone(420 + i * 65, 'triangle', 0.05, 0.08, delay);
  }
}

export function playShopPurchaseClink(itemType = 'joker') {
  if (!soundEnabled || typeof window === 'undefined') return;
  if (playFoleySample('coin_clink', { gain: 0.55, rate: itemType === 'planet' ? 1.1 : 1.0, jitter: 0.045, wetReverb: 0.16 })) {
    if (itemType === 'planet') {
      playTone(1318.5, 'sine', 0.14, 0.07, 0.03, true);
    }
    return;
  }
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
  const f = PENTATONIC_SCALE[Math.min(Math.max(0, selectedCount - 1), 4)];
  if (playFoleySample('card_select', { gain: 0.48, rate: 1 + Math.min(selectedCount, 6) * 0.035, jitter: 0.05, wetReverb: 0.06 })) {
    playTone(f, 'triangle', 0.065, 0.045);
    return;
  }
  playNoiseClack(0.022, 3400, 0.085, 0);
  playNoiseClack(0.015, 2100, 0.05, 0.012);
  playTone(f, 'triangle', 0.085, 0.13);
}

export function playCardDeselectSound() {
  if (playFoleySample('card_deselect', { gain: 0.36, rate: 0.96, jitter: 0.05, wetReverb: 0.04 })) {
    return;
  }
  playNoiseClack(0.018, 1900, 0.06, 0);
  playTone(293.66, 'sine', 0.06, 0.10);
}

export function playDealShuffleSound() {
  if (playFoleySample('card_deal', { gain: 0.42, rate: 1.0, jitter: 0.06, wetReverb: 0.05 })) {
    playFoleySample('card_deal', { gain: 0.34, rate: 1.06, jitter: 0.06, delay: 0.045, wetReverb: 0.05 });
    return;
  }
  for (let i = 0; i < 3; i++) {
    playNoiseClack(0.02, 2700 + i * 350, 0.065, i * 0.038);
  }
}

export function playCritChime(comboStep) {
  const base = 440 * Math.pow(1.12, comboStep);
  if (playFoleySample('crit_chime', { gain: 0.56, rate: 0.96 + Math.min(comboStep, 6) * 0.05, jitter: 0.04, wetReverb: 0.22 })) {
    playTone(base * 1.5, 'sine', 0.14, 0.065, 0.02, true);
    return;
  }
  playTone(base, 'sine', 0.14, 0.18, 0);
  playTone(base * 1.5, 'triangle', 0.22, 0.2, 0.05);
}

export function playCascadeTick(comboIndex, isMiss = false) {
  if (isMiss) {
    if (playFoleySample('error_thud', { gain: 0.48, rate: 0.96, jitter: 0.05, wetReverb: 0.08 })) {
      return;
    }
    playTone(170, 'sawtooth', 0.16, 0.2);
    return;
  }
  const idx = Math.min(Math.max(0, comboIndex - 1), PENTATONIC_SCALE.length - 1);
  const freq = PENTATONIC_SCALE[idx];
  if (playFoleySample('chip_thock', { gain: 0.58, rate: 1 + Math.min(comboIndex, 10) * 0.045, jitter: 0.055, wetReverb: 0.12 })) {
    // Preserve musical ascending combo pitch bed subtly beneath the real tabletop thock
    playTone(freq, 'triangle', 0.10, 0.065, 0);
    if (comboIndex >= 3) {
      playTone(freq * 1.5, 'sine', 0.09, 0.04, 0.012);
    }
    return;
  }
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
  if (playFoleySample('joker_click', { gain: 0.54, rate: 1 + Math.min(comboIndex, 8) * 0.04, jitter: 0.05, wetReverb: 0.16 })) {
    playTone(freq * 1.5, 'sine', 0.11, 0.055, 0.015, true);
    return;
  }
  playNoiseClack(0.018, 3600, 0.11);
  playFreqSweep(170, 62, 'sine', 0.08, 0.2, 0);
  playTone(freq, 'triangle', 0.15, 0.24, 0);
  playTone(freq * 1.5, 'triangle', 0.16, 0.16, 0.025);
}

export function playMultSlash(comboIndex = 1, isMega = false) {
  const idx = Math.min(Math.max(0, comboIndex + 2), PENTATONIC_SCALE.length - 1);
  const freq = PENTATONIC_SCALE[idx];
  if (playFoleySample('mult_slash', { gain: isMega ? 0.68 : 0.56, rate: 1 + Math.min(comboIndex, 8) * 0.045, jitter: 0.05, wetReverb: 0.22 })) {
    playFreqSweep(isMega ? 145 : 115, 42, 'sine', 0.12, isMega ? 0.16 : 0.10, 0, isMega, true);
    playTone(freq * 2, 'triangle', 0.14, 0.075, 0.02, true);
    return;
  }
  playNoiseClack(0.032, 4200, isMega ? 0.22 : 0.16, 0);
  playFreqSweep(isMega ? 150 : 120, 42, 'sine', 0.14, isMega ? 0.30 : 0.20, 0, isMega, true);
  playTone(freq, 'sawtooth', 0.13, isMega ? 0.16 : 0.11, 0.01, true);
  playTone(freq * 2, 'triangle', 0.18, isMega ? 0.22 : 0.16, 0.025, true);
}

export function playExorcismBell(curseLevel = 2) {
  if (playFoleySample('exorcism_bell', { gain: curseLevel >= 3 ? 0.72 : 0.56, rate: curseLevel >= 3 ? 0.95 : 1.02, jitter: 0.035, wetReverb: 0.34 })) {
    playTone(curseLevel >= 3 ? 1046.5 : 880, 'sine', 0.28, 0.06, 0.02, true);
    return;
  }
  const partials = curseLevel >= 3 ? [523.25, 1046.5, 1580, 2410] : [440, 880, 1340, 2020];
  partials.forEach((f, idx) => {
    playTone(f, 'sine', 0.42 - idx * 0.05, 0.14 / (idx * 0.6 + 1), idx * 0.012, true);
  });
}

export function playRelicSignature(jokerId, comboIndex = 1) {
  if (jokerId === 'j_solo_cannon' || jokerId === 'j_spectrum_prism') {
    playMultSlash(comboIndex, jokerId === 'j_spectrum_prism');
    return;
  }
  if (playFoleySample('joker_click', { gain: 0.56, rate: 1 + Math.min(comboIndex, 8) * 0.04, jitter: 0.05, wetReverb: 0.16 })) {
    const accentFreq = jokerId === 'j_swift' ? 1318.51 : jokerId === 'j_bounty_relay' ? 1567.98 : 783.99;
    playTone(accentFreq, 'sine', 0.12, 0.065, 0.02, true);
    return;
  }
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
  playJokerPing(comboIndex);
}

export function playScoreBombHit(isNuke = false) {
  if (playFoleySample(isNuke ? 'impact_heavy' : 'impact_light', { gain: isNuke ? 0.78 : 0.56, rate: isNuke ? 0.96 : 1.04, jitter: 0.045, wetReverb: 0.24 })) {
    if (isNuke) {
      playFreqSweep(110, 38, 'sine', 0.18, 0.18, 0, true, true);
    }
    return;
  }
  playNoiseClack(0.035, 3600, isNuke ? 0.20 : 0.14, 0);
  playFreqSweep(isNuke ? 160 : 130, 48, 'sine', 0.16, isNuke ? 0.30 : 0.20, 0, isNuke, true);
  playTone(1318.51, 'sine', 0.16, 0.14, 0.01, true);
  playTone(1975.53, 'triangle', 0.18, 0.12, 0.025, true);
}

export function playQteComboHit(streakCount = 1, isSwift = false) {
  const idx = Math.min(Math.max(0, streakCount - 1), PENTATONIC_SCALE.length - 1);
  const f = PENTATONIC_SCALE[idx];
  if (playFoleySample('crit_chime', { gain: isSwift ? 0.62 : 0.50, rate: 0.96 + Math.min(streakCount, 7) * 0.045, jitter: 0.045, wetReverb: isSwift ? 0.24 : 0.14 })) {
    playTone(f * 1.5, 'sine', 0.14, isSwift ? 0.08 : 0.05, 0.02, isSwift);
    return;
  }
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
  if (playFoleySample('impact_riser', { gain: 0.52, rate: 1.0, jitter: 0.03, wetReverb: 0.2, maxDuration: durationSec })) {
    return;
  }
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
  if (playFoleySample('coin_clink', { gain: 0.52, rate: 0.96 + Math.min(stepIndex, 6) * 0.05, jitter: 0.045, wetReverb: 0.14 })) {
    return;
  }
  const f = PENTATONIC_SCALE[Math.min(Math.max(0, stepIndex), 6)];
  playNoiseClack(0.014, 3400, 0.08, 0);
  playTone(f, 'triangle', 0.09, 0.16, 0);
  playTone(stepIndex % 2 === 0 ? 2093 : 2637.02, 'sine', 0.08, 0.11, 0.015);
}

export function playCoinCascade(count = 6) {
  const n = Math.min(8, Math.max(3, count));
  if (sfxBuffers.has('coin_clink')) {
    for (let i = 0; i < n; i++) {
      playFoleySample('coin_clink', { gain: 0.42, rate: 0.94 + i * 0.045, jitter: 0.055, delay: i * 0.046, wetReverb: 0.16 });
    }
    return;
  }
  const notes = [1760, 2093, 2349.32, 2637.02];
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
  if (playFoleySample(isBounty ? 'curse_shatter' : 'crit_chime', { gain: isBounty ? 0.62 : 0.54, rate: isBounty ? 1.04 : 1.0, jitter: 0.045, wetReverb: 0.22 })) {
    playTone(isBounty ? 1046.5 : 880, 'sine', 0.14, 0.06, 0.02, true);
    return;
  }
  playNoiseClack(0.028, 3800, 0.13);
  playFreqSweep(900, 240, 'triangle', 0.055, 0.2, 0);
  const chord = isBounty ? [523.25, 659.25, 783.99, 1046.5] : [587.3, 880, 1174.6];
  chord.forEach((n, idx) => {
    playTone(n, 'sine', 0.19, 0.14, 0.025 + idx * 0.025);
  });
}

export function playCurseShatter(curseLevel = 1) {
  if (playFoleySample('curse_shatter', { gain: curseLevel >= 3 ? 0.78 : 0.60, rate: curseLevel >= 3 ? 0.94 : 1.04, jitter: 0.045, wetReverb: 0.28 })) {
    if (curseLevel >= 3) {
      playFreqSweep(115, 32, 'sine', 0.24, 0.20, 0, true, true);
    }
    return;
  }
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
  if (playFoleySample('error_thud', { gain: curseLevel >= 3 ? 0.56 : 0.46, rate: curseLevel >= 3 ? 0.9 : 0.98, jitter: 0.04, wetReverb: 0.10 })) {
    return;
  }
  const startFreq = curseLevel >= 3 ? 135 : curseLevel === 2 ? 150 : 165;
  playNoiseClack(0.026, 1100, 0.14);
  playFreqSweep(startFreq, 60, 'sawtooth', 0.20, 0.20, 0);
}

export function playCollisionImpact(tier = 'normal') {
  const isHeavy = tier === 'surge' || tier === 'nuke';
  if (playFoleySample(isHeavy ? 'impact_heavy' : 'impact_light', {
    gain: tier === 'nuke' ? 0.82 : tier === 'surge' ? 0.68 : 0.56,
    rate: tier === 'nuke' ? 0.95 : 1.02,
    jitter: 0.04,
    wetReverb: isHeavy ? 0.26 : 0.14
  })) {
    if (isHeavy) {
      playFreqSweep(115, 30, 'sine', 0.28, tier === 'nuke' ? 0.24 : 0.16, 0, true, true);
    }
    return;
  }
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
  if (playFoleySample('error_thud', { gain: 0.52, rate: 0.94, jitter: 0.04, wetReverb: 0.08 })) {
    return;
  }
  playTone(155, 'sawtooth', 0.22, 0.16, 0);
  playTone(130, 'sawtooth', 0.25, 0.16, 0.08);
}

export function playScoreExplosion(isMega) {
  const notes = isMega ? [523.25, 659.25, 783.99, 1046.5, 1318.5] : [440, 554.37, 659.25, 880];
  notes.forEach((n, idx) => {
    playTone(n, 'triangle', 0.22, 0.18, idx * 0.055, Boolean(isMega));
  });
}
