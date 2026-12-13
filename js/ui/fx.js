/**
 * Canvas FX Engine (Particles, Shockwaves, Energy Beams, Border Shatter Shards)
 * & 3-Tier Settlement Choreography Sequencer:
 * - 160ms visual focus phase
 * - "One Card, Multiple Beats" adaptive pacing (220-250ms first sight, 175->95ms repeats)
 * - Held-in-hand curse penalty step
 * - 3-Tier Finale: normal/finish_tap -> surge -> nuke (85ms hitstop + overdriven smash)
 * - Bulletproof fast-forward & clean idle restoration
 */

import {
  duckBgm,
  playCascadeTick,
  playCoatingBurst,
  playCoinCascade,
  playCollisionImpact,
  playCursePenaltyTick,
  playCurseShatter,
  playExorcismBell,
  playHitstopCrack,
  playIgnitionPulse,
  playImpactRiser,
  playJokerPing,
  playMultSlash,
  playRelicSignature,
  playScoreBombHit,
  setBgmMode
} from '../engine/audio.js';

let fxCanvas = null;
let fxCtx = null;
let particles = [];
let shockwaves = [];
let beams = [];
let shards = [];
let embers = [];
let flames = [];
let lightningArcs = [];
let flyingCoins = [];
let scoreBombs = [];
let speedlinesIntensity = 0;
let synergyArc = { uids: [], color: null };
let isSettlementPlaying = false;
let fxAnimRunning = false;
let activeCleanup = null;

export function triggerHaptic(pattern) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch (_) {}
}

function hasOpenModal() {
  const modals = document.querySelectorAll('[id$="-modal"]');
  for (let i = 0; i < modals.length; i++) {
    if (!modals[i].classList.contains('hidden')) return true;
  }
  return false;
}

export function setSelectionSynergyArc(uids = [], color = null) {
  synergyArc = {
    uids: Array.isArray(uids) ? uids.slice() : [],
    color: color || null
  };
  if (!isSettlementPlaying && synergyArc.uids.length >= 2 && synergyArc.color && !hasOpenModal()) {
    ensureFxLoop();
  }
}

export function clearSelectionSynergyArc() {
  synergyArc = { uids: [], color: null };
}

function spawnOverkillEmbers(targetEl, isGold = false, count = 4) {
  if (!fxCanvas || !targetEl) return;
  const rect = targetEl.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  const palette = isGold
    ? ['#fbbf24', '#fde047', '#f97316', '#ffffff']
    : ['#00f3ff', '#38bdf8', '#fbbf24', '#67e8f9'];

  for (let i = 0; i < count; i++) {
    const x = rect.left + 8 + Math.random() * Math.max(8, rect.width - 16);
    const y = rect.top + 2 + Math.random() * 6;
    embers.push({
      x,
      y,
      vx: (Math.random() - 0.5) * 1.3,
      vy: -(1.8 + Math.random() * 2.4),
      swayPhase: Math.random() * Math.PI * 2,
      size: 2.2 + Math.random() * 2.8,
      color: palette[Math.floor(Math.random() * palette.length)],
      alpha: 0.94,
      decay: 0.032 + Math.random() * 0.018
    });
  }
  ensureFxLoop();
}

function spawnRoaringFlames(targetEl, isGold = false, count = 7) {
  if (!fxCanvas || !targetEl) return;
  const rect = targetEl.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  const outerPalette = isGold ? ['#ea580c', '#e11d48', '#f97316'] : ['#0284c7', '#2563eb', '#0891b2'];
  const midPalette = isGold ? ['#fbbf24', '#fde047', '#fb923c'] : ['#00f3ff', '#38bdf8', '#67e8f9'];

  for (let i = 0; i < count; i++) {
    const x = rect.left + 6 + Math.random() * Math.max(10, rect.width - 12);
    const y = rect.top + 4 + Math.random() * 8;
    const pIdx = Math.floor(Math.random() * 3);
    flames.push({
      x,
      y,
      vx: (Math.random() - 0.5) * 1.4,
      vy: -(2.4 + Math.random() * 2.6),
      swayPhase: Math.random() * Math.PI * 2,
      radius: 8 + Math.random() * 8,
      outerColor: outerPalette[pIdx],
      midColor: midPalette[pIdx],
      alpha: 0.85,
      decay: 0.042 + Math.random() * 0.02
    });
  }
  ensureFxLoop();
}

export function spawnLightningArc(x1, y1, x2, y2, color = '#00f3ff') {
  if (!fxCanvas) return;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist < 4) return;
  const nx = -dy / dist;
  const ny = dx / dist;
  const pts = [{ x: x1, y: y1 }];
  const segs = 6;
  for (let s = 1; s < segs; s++) {
    const t = s / segs;
    const jitter = (Math.random() - 0.5) * 26;
    pts.push({
      x: x1 + dx * t + nx * jitter,
      y: y1 + dy * t + ny * jitter
    });
  }
  pts.push({ x: x2, y: y2 });
  lightningArcs.push({ pts, color, alpha: 1.0, decay: 0.068 });
  ensureFxLoop();
}

export function spawnFlyingCoins(fromEl, toEl, count = 7, onEachLand = null) {
  if (!fxCanvas || !fromEl || !toEl) return;
  const fr = fromEl.getBoundingClientRect();
  const tr = toEl.getBoundingClientRect();
  if (fr.width <= 0 || tr.width <= 0) return;

  const sx = fr.left + fr.width / 2;
  const sy = fr.top + fr.height / 2;
  const ex = tr.left + tr.width / 2;
  const ey = tr.top + tr.height / 2;
  const targetBox = toEl.closest('div') || toEl;

  for (let i = 0; i < count; i++) {
    const cx = (sx + ex) / 2 + (Math.random() - 0.5) * 110;
    const cy = Math.min(sy, ey) - 65 - Math.random() * 75;
    flyingCoins.push({
      sx: sx + (Math.random() - 0.5) * 28,
      sy: sy + (Math.random() - 0.5) * 16,
      cx,
      cy,
      ex,
      ey,
      t: 0,
      speed: 0.044 + Math.random() * 0.012,
      delayFrames: i * 3,
      spin: Math.random() * Math.PI * 2,
      onLand: () => {
        if (targetBox) {
          targetBox.classList.remove('coin-box-pop');
          void targetBox.offsetWidth;
          targetBox.classList.add('coin-box-pop');
        }
        spawnBurst('#fbbf24', 5, false, ex, ey, { square: true, speedScale: 0.7 });
        if (onEachLand) onEachLand(i);
      }
    });
  }
  ensureFxLoop();
}

export function spawnSlashCallout(text, color = '#fbbf24') {
  const el = document.createElement('div');
  el.className = 'slash-callout text-sm sm:text-xl';
  el.style.left = '50%';
  el.style.top = `${Math.round(window.innerHeight * 0.24)}px`;
  el.style.color = color;
  el.textContent = text;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 620);
}

function spawnChainRing(targetEl, chainNum, color = '#00f3ff') {
  if (!targetEl) return;
  const r = targetEl.getBoundingClientRect();
  if (r.width <= 0) return;
  const ring = document.createElement('div');
  ring.className = 'chain-ring-badge';
  ring.style.left = `${Math.max(48, Math.min(window.innerWidth - 48, r.left + r.width / 2))}px`;
  ring.style.top = `${Math.max(24, r.top - 8)}px`;
  ring.style.color = color;
  ring.textContent = `CHAIN ${chainNum}`;
  document.body.appendChild(ring);
  setTimeout(() => ring.remove(), 640);
}

function triggerCameraImpact(tier = 'surge') {
  const mainEl = document.querySelector('main');
  const gridEl = document.querySelector('.cyber-grid-floor');
  const cls = tier === 'nuke' ? 'camera-punch-nuke' : 'camera-punch-surge';
  if (mainEl) {
    mainEl.classList.remove('camera-punch-surge', 'camera-punch-nuke');
    void mainEl.offsetWidth;
    mainEl.classList.add(cls);
    setTimeout(() => mainEl.classList.remove(cls), 290);
  }
  if (gridEl) {
    gridEl.classList.add('grid-hyperspace');
    setTimeout(() => gridEl.classList.remove('grid-hyperspace'), 380);
  }
  const glitch = document.createElement('div');
  glitch.className = 'rgb-glitch-overlay';
  document.body.appendChild(glitch);
  setTimeout(() => glitch.remove(), 190);
}

function triggerProgressBarShatter() {
  const bar = document.getElementById('score-progress-bar');
  if (!bar) return;
  const wrap = bar.parentElement;
  const r = bar.getBoundingClientRect();
  if (wrap) {
    wrap.classList.remove('progress-bar-shatter');
    void wrap.offsetWidth;
    wrap.classList.add('progress-bar-shatter');
  }
  const sx = r.left + r.width;
  const sy = r.top + r.height / 2;
  spawnBurst('#fde047', 18, true, sx, sy, { streak: true, speedScale: 1.15 });
  const stamp = document.createElement('div');
  stamp.className = 'overkill-bar-stamp';
  stamp.style.left = `${Math.min(window.innerWidth - 96, sx - 28)}px`;
  stamp.style.top = `${Math.max(8, r.top - 22)}px`;
  stamp.textContent = 'OVERKILL!';
  document.body.appendChild(stamp);
  setTimeout(() => stamp.remove(), 900);
}

export function initFxCanvas() {
  fxCanvas = document.getElementById('fx-canvas');
  if (!fxCanvas) return;
  fxCtx = fxCanvas.getContext('2d');
  const resize = () => {
    fxCanvas.width = window.innerWidth;
    fxCanvas.height = window.innerHeight;
  };
  window.addEventListener('resize', resize);
  resize();
}

export function cleanupActiveSettlement() {
  if (typeof activeCleanup === 'function') {
    activeCleanup();
    activeCleanup = null;
  }
}

function ensureFxLoop() {
  if (!fxAnimRunning) {
    fxAnimRunning = true;
    requestAnimationFrame(loopFxCanvas);
  }
}

export function spawnBurst(color = '#00f3ff', count = 24, withShockwave = false, originX = null, originY = null, opts = {}) {
  if (!fxCanvas) return;
  const cx = originX ?? window.innerWidth / 2;
  const cy = originY ?? window.innerHeight * 0.45;
  const { streak = false, square = false, speedScale = 1.0 } = opts;

  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
    const speed = (3 + Math.random() * 6.5) * speedScale;
    particles.push({
      x: cx,
      y: cy,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 1.4,
      size: 2.2 + Math.random() * 3.2,
      color,
      alpha: 1,
      decay: 0.025 + Math.random() * 0.018,
      streak,
      square,
      rot: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 0.35
    });
  }
  if (withShockwave) {
    shockwaves.push({
      x: cx,
      y: cy,
      radius: 16,
      maxRadius: Math.min(window.innerWidth, window.innerHeight) * (originX !== null ? 0.24 : 0.44),
      color,
      alpha: 0.9
    });
  }
  ensureFxLoop();
}

export function spawnBeam(x1, y1, x2, y2, color = '#00f3ff', thickness = 3.2) {
  if (!fxCanvas) return;
  const mx = (x1 + x2) / 2 + (Math.random() - 0.5) * 36;
  const my = Math.min(y1, y2) - 24 - Math.random() * 22;
  beams.push({
    x1,
    y1,
    cx: mx,
    cy: my,
    x2,
    y2,
    color,
    thickness,
    progress: 0,
    alpha: 1
  });
  ensureFxLoop();
}

export function spawnBorderShatter(rect, curseLevel = 1) {
  if (!fxCanvas || !rect) return;
  const count = curseLevel >= 3 ? 30 : curseLevel === 2 ? 22 : 16;
  const palette = curseLevel >= 3
    ? ['#fbbf24', '#be123c', '#090415', '#fde047']
    : curseLevel === 2
      ? ['#a855f7', '#581c87', '#e879f9', '#1e0b36']
      : ['#fb7185', '#9f1239', '#fda4af', '#2b0712'];

  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;

  for (let i = 0; i < count; i++) {
    const edge = i % 4;
    let sx = cx;
    let sy = cy;
    if (edge === 0) {
      sx = rect.left + Math.random() * rect.width;
      sy = rect.top;
    } else if (edge === 1) {
      sx = rect.right;
      sy = rect.top + Math.random() * rect.height;
    } else if (edge === 2) {
      sx = rect.left + Math.random() * rect.width;
      sy = rect.bottom;
    } else {
      sx = rect.left;
      sy = rect.top + Math.random() * rect.height;
    }

    const angle = Math.atan2(sy - cy, sx - cx) + (Math.random() - 0.5) * 0.65;
    const speed = (3.6 + Math.random() * 6.0) * (curseLevel >= 3 ? 1.28 : 1.0);
    shards.push({
      x: sx,
      y: sy,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 2.0,
      w: 6 + Math.random() * 7,
      h: 3.5 + Math.random() * 4.5,
      rot: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 0.45,
      color: palette[i % palette.length],
      edgeGlow: curseLevel >= 3 ? '#fde047' : curseLevel === 2 ? '#e9d5ff' : '#fecdd3',
      alpha: 0.94,
      decay: 0.02 + Math.random() * 0.014
    });
  }
  ensureFxLoop();
}

export function spawnScoreBomb(fromX, fromY, targetEl, color = '#00f3ff', isNuke = false, onHit = null) {
  if (!fxCanvas || !targetEl) {
    if (onHit) onHit();
    return;
  }
  const r = targetEl.getBoundingClientRect();
  if (r.width <= 0) {
    if (onHit) onHit();
    return;
  }
  const ex = r.left + r.width;
  const ey = r.top + r.height / 2;
  const cx = (fromX + ex) / 2 + (isNuke ? -45 : 35);
  const cy = Math.min(fromY, ey) - 40;
  scoreBombs.push({
    sx: fromX,
    sy: fromY,
    cx,
    cy,
    ex,
    ey,
    t: 0,
    speed: 0.075,
    color,
    isNuke,
    trail: [],
    onHit: () => {
      playScoreBombHit(isNuke);
      spawnBurst(color, isNuke ? 22 : 14, true, ex, ey, { streak: true, speedScale: 1.15 });
      if (onHit) onHit();
    }
  });
  ensureFxLoop();
}

function loopFxCanvas() {
  if (!fxCtx || !fxCanvas) {
    fxAnimRunning = false;
    return;
  }
  fxCtx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);

  // Shockwaves
  for (let i = shockwaves.length - 1; i >= 0; i--) {
    const sw = shockwaves[i];
    sw.radius += (sw.maxRadius - sw.radius) * 0.18 + 4;
    sw.alpha -= 0.044;
    if (sw.alpha <= 0) {
      shockwaves.splice(i, 1);
      continue;
    }
    fxCtx.save();
    fxCtx.beginPath();
    fxCtx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
    fxCtx.strokeStyle = sw.color;
    fxCtx.lineWidth = 3.2 * sw.alpha;
    fxCtx.globalAlpha = sw.alpha;
    fxCtx.stroke();
    fxCtx.restore();
  }

  // Quadratic Bezier energy beams
  for (let i = beams.length - 1; i >= 0; i--) {
    const b = beams[i];
    if (b.progress < 1) {
      b.progress = Math.min(1, b.progress + 0.16);
    } else {
      b.alpha -= 0.09;
    }
    if (b.alpha <= 0) {
      beams.splice(i, 1);
      continue;
    }

    const t = b.progress;
    const tipX = (1 - t) * (1 - t) * b.x1 + 2 * (1 - t) * t * b.cx + t * t * b.x2;
    const tipY = (1 - t) * (1 - t) * b.y1 + 2 * (1 - t) * t * b.cy + t * t * b.y2;

    fxCtx.save();
    fxCtx.globalAlpha = b.alpha;
    fxCtx.strokeStyle = b.color;
    fxCtx.lineWidth = b.thickness || 3.2;
    fxCtx.shadowColor = b.color;
    fxCtx.shadowBlur = (b.thickness || 3.2) > 4 ? 16 : 10;
    fxCtx.lineCap = 'round';
    fxCtx.beginPath();
    fxCtx.moveTo(b.x1, b.y1);
    const steps = 12;
    for (let s = 1; s <= steps; s++) {
      const st = (s / steps) * t;
      const px = (1 - st) * (1 - st) * b.x1 + 2 * (1 - st) * st * b.cx + st * st * b.x2;
      const py = (1 - st) * (1 - st) * b.y1 + 2 * (1 - st) * st * b.cy + st * st * b.y2;
      fxCtx.lineTo(px, py);
    }
    fxCtx.stroke();

    if ((b.thickness || 3.2) >= 4.2) {
      fxCtx.strokeStyle = '#ffffff';
      fxCtx.lineWidth = 1.6;
      fxCtx.shadowBlur = 0;
      fxCtx.stroke();
    }

    fxCtx.fillStyle = '#ffffff';
    fxCtx.beginPath();
    fxCtx.arc(tipX, tipY, Math.max(3.6, (b.thickness || 3.2) * 0.9) * b.alpha, 0, Math.PI * 2);
    fxCtx.fill();
    fxCtx.restore();
  }

  // Faceted Dark-Neon Glass Shards
  for (let i = shards.length - 1; i >= 0; i--) {
    const sh = shards[i];
    sh.x += sh.vx;
    sh.y += sh.vy;
    sh.vy += 0.24;
    sh.rot += sh.vRot;
    sh.alpha -= sh.decay;
    if (sh.alpha <= 0) {
      shards.splice(i, 1);
      continue;
    }
    fxCtx.save();
    fxCtx.globalAlpha = sh.alpha;
    fxCtx.translate(sh.x, sh.y);
    fxCtx.rotate(sh.rot);
    fxCtx.fillStyle = sh.color;
    fxCtx.strokeStyle = sh.edgeGlow || 'rgba(255,255,255,0.65)';
    fxCtx.lineWidth = 1.1;
    fxCtx.shadowColor = sh.edgeGlow || sh.color;
    fxCtx.shadowBlur = 8;
    fxCtx.beginPath();
    fxCtx.moveTo(-sh.w * 0.5, -sh.h * 0.4);
    fxCtx.lineTo(sh.w * 0.55, -sh.h * 0.15);
    fxCtx.lineTo(sh.w * 0.12, sh.h * 0.6);
    fxCtx.closePath();
    fxCtx.fill();
    fxCtx.stroke();
    fxCtx.restore();
  }

  // Sparks & particles
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    const prevX = p.x;
    const prevY = p.y;
    p.x += p.vx;
    p.y += p.vy;
    p.vy += 0.17;
    p.rot += p.vRot;
    p.alpha -= p.decay;
    if (p.alpha <= 0) {
      particles.splice(i, 1);
      continue;
    }
    fxCtx.save();
    fxCtx.globalAlpha = p.alpha;
    if (p.streak) {
      fxCtx.strokeStyle = p.color;
      fxCtx.lineWidth = Math.max(1.5, p.size * 0.68);
      fxCtx.lineCap = 'round';
      fxCtx.beginPath();
      fxCtx.moveTo(prevX - p.vx * 1.35, prevY - p.vy * 1.35);
      fxCtx.lineTo(p.x, p.y);
      fxCtx.stroke();
    } else if (p.square) {
      fxCtx.translate(p.x, p.y);
      fxCtx.rotate(p.rot);
      fxCtx.fillStyle = p.color;
      fxCtx.fillRect(-p.size, -p.size * 0.65, p.size * 2, p.size * 1.3);
    } else {
      fxCtx.fillStyle = p.color;
      fxCtx.beginPath();
      fxCtx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      fxCtx.fill();
    }
    fxCtx.restore();
  }

  // Overkill flame embers
  for (let i = embers.length - 1; i >= 0; i--) {
    const em = embers[i];
    em.swayPhase += 0.25;
    em.x += em.vx + Math.sin(em.swayPhase) * 0.45;
    em.y += em.vy;
    em.vy *= 0.985;
    em.size *= 0.965;
    em.alpha -= em.decay;
    if (em.alpha <= 0 || em.size <= 0.4) {
      embers.splice(i, 1);
      continue;
    }
    fxCtx.save();
    fxCtx.globalAlpha = em.alpha;
    fxCtx.fillStyle = em.color;
    fxCtx.shadowColor = em.color;
    fxCtx.shadowBlur = 9;
    fxCtx.beginPath();
    fxCtx.arc(em.x, em.y, em.size, 0, Math.PI * 2);
    fxCtx.fill();
    fxCtx.restore();
  }

  // Roaring Multi-Layered Overkill Flames (additive neon fire)
  if (flames.length > 0) {
    fxCtx.save();
    fxCtx.globalCompositeOperation = 'lighter';
    for (let i = flames.length - 1; i >= 0; i--) {
      const fl = flames[i];
      fl.swayPhase += 0.32;
      fl.x += fl.vx + Math.sin(fl.swayPhase) * 0.9;
      fl.y += fl.vy;
      fl.radius *= 0.945;
      fl.alpha -= fl.decay;
      if (fl.alpha <= 0 || fl.radius <= 1.2) {
        flames.splice(i, 1);
        continue;
      }

      // Outer tongue
      fxCtx.globalAlpha = fl.alpha * 0.65;
      fxCtx.fillStyle = fl.outerColor;
      fxCtx.beginPath();
      fxCtx.ellipse(fl.x, fl.y, fl.radius * 0.72, fl.radius * 1.38, 0, 0, Math.PI * 2);
      fxCtx.fill();

      // Mid plasma flame
      fxCtx.globalAlpha = fl.alpha * 0.85;
      fxCtx.fillStyle = fl.midColor;
      fxCtx.beginPath();
      fxCtx.ellipse(fl.x, fl.y + 1.5, fl.radius * 0.45, fl.radius * 0.95, 0, 0, Math.PI * 2);
      fxCtx.fill();

      // Inner white-hot core
      fxCtx.globalAlpha = fl.alpha * 0.9;
      fxCtx.fillStyle = '#ffffff';
      fxCtx.beginPath();
      fxCtx.ellipse(fl.x, fl.y + 2.5, fl.radius * 0.2, fl.radius * 0.45, 0, 0, Math.PI * 2);
      fxCtx.fill();
    }
    fxCtx.restore();
  }

  if (speedlinesIntensity > 0) {
    const cx = fxCanvas.width / 2;
    const cy = fxCanvas.height / 2;
    const maxR = Math.hypot(cx, cy);
    const lineCount = Math.round(14 + speedlinesIntensity * 14);
    const phase = Math.floor(performance.now() / 45);
    fxCtx.save();
    for (let i = 0; i < lineCount; i++) {
      const ang = ((Math.PI * 2) / lineCount) * i + Math.sin(phase * 1.7 + i) * 0.08;
      const innerR = maxR * (0.62 - speedlinesIntensity * 0.08 + ((i + phase) % 3) * 0.04);
      const outerR = maxR * 1.05;
      fxCtx.globalAlpha = (0.18 + speedlinesIntensity * 0.34) * (((i + phase) % 2 === 0) ? 1 : 0.65);
      fxCtx.strokeStyle = i % 3 === 0 ? '#fbbf24' : i % 2 === 0 ? '#00f3ff' : '#ff007f';
      fxCtx.lineWidth = 1.6 + speedlinesIntensity * 2.0;
      fxCtx.beginPath();
      fxCtx.moveTo(cx + Math.cos(ang) * innerR, cy + Math.sin(ang) * innerR);
      fxCtx.lineTo(cx + Math.cos(ang) * outerR, cy + Math.sin(ang) * outerR);
      fxCtx.stroke();
    }
    fxCtx.restore();
  }

  // Chain Lightning Arcs
  for (let i = lightningArcs.length - 1; i >= 0; i--) {
    const arc = lightningArcs[i];
    arc.alpha -= arc.decay;
    if (arc.alpha <= 0) {
      lightningArcs.splice(i, 1);
      continue;
    }
    fxCtx.save();
    fxCtx.globalAlpha = arc.alpha;
    fxCtx.strokeStyle = arc.color;
    fxCtx.shadowColor = arc.color;
    fxCtx.shadowBlur = 14;
    fxCtx.lineWidth = 3.8;
    fxCtx.lineCap = 'round';
    fxCtx.lineJoin = 'round';
    fxCtx.beginPath();
    arc.pts.forEach((pt, pIdx) => {
      if (pIdx === 0) fxCtx.moveTo(pt.x, pt.y);
      else fxCtx.lineTo(pt.x, pt.y);
    });
    fxCtx.stroke();

    fxCtx.strokeStyle = '#ffffff';
    fxCtx.lineWidth = 1.4;
    fxCtx.shadowBlur = 0;
    fxCtx.stroke();
    fxCtx.restore();
  }

  // Flying 3D-spinning Gold Coins
  for (let i = flyingCoins.length - 1; i >= 0; i--) {
    const c = flyingCoins[i];
    if (c.delayFrames > 0) {
      c.delayFrames -= 1;
      continue;
    }
    c.t = Math.min(1, c.t + c.speed);
    c.spin += 0.42;
    const t = c.t;
    const x = (1 - t) * (1 - t) * c.sx + 2 * (1 - t) * t * c.cx + t * t * c.ex;
    const y = (1 - t) * (1 - t) * c.sy + 2 * (1 - t) * t * c.cy + t * t * c.ey;
    const rx = Math.max(2.2, 8.5 * Math.abs(Math.cos(c.spin)));

    fxCtx.save();
    fxCtx.translate(x, y);
    fxCtx.fillStyle = '#fbbf24';
    fxCtx.shadowColor = '#fde047';
    fxCtx.shadowBlur = 10;
    fxCtx.beginPath();
    fxCtx.ellipse(0, 0, rx, 8.5, 0, 0, Math.PI * 2);
    fxCtx.fill();
    fxCtx.strokeStyle = '#fef08a';
    fxCtx.lineWidth = 1.6;
    fxCtx.stroke();
    fxCtx.restore();

    if (c.t >= 1) {
      flyingCoins.splice(i, 1);
      c.onLand();
    }
  }

  // Restrained Selection Synergy Arcs (idle selection only, never over modals/settlement)
  const shouldDrawSynergy = !isSettlementPlaying && synergyArc.uids.length >= 2 && synergyArc.color && !hasOpenModal();
  if (shouldDrawSynergy) {
    const anchors = [];
    for (let i = 0; i < synergyArc.uids.length; i++) {
      const cardEl = document.querySelector(`[data-card-uid="${synergyArc.uids[i]}"]`);
      if (cardEl) {
        const r = cardEl.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          anchors.push({ x: r.left + r.width / 2, y: r.top + 10 });
        }
      }
    }
    if (anchors.length >= 2) {
      const now = performance.now();
      const pulse = 0.44 + 0.14 * Math.sin(now * 0.008);
      const timeStep = Math.floor(now / 65);
      fxCtx.save();
      fxCtx.strokeStyle = synergyArc.color;
      fxCtx.shadowColor = synergyArc.color;
      fxCtx.shadowBlur = 7;
      fxCtx.lineWidth = 1.6;
      fxCtx.lineCap = 'round';
      fxCtx.lineJoin = 'round';

      for (let i = 0; i < anchors.length - 1; i++) {
        const a = anchors[i];
        const b = anchors[i + 1];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 4) continue;
        const nx = -dy / dist;
        const ny = dx / dist;

        fxCtx.globalAlpha = pulse;
        fxCtx.beginPath();
        fxCtx.moveTo(a.x, a.y);
        const segs = 5;
        for (let s = 1; s < segs; s++) {
          const t = s / segs;
          const jitter = Math.sin(timeStep * 1.9 + i * 3.1 + s * 2.7) * 3.8;
          const arch = Math.sin(t * Math.PI) * -10;
          fxCtx.lineTo(a.x + dx * t + nx * jitter, a.y + dy * t + ny * jitter + arch);
        }
        fxCtx.lineTo(b.x, b.y);
        fxCtx.stroke();
      }

      fxCtx.fillStyle = '#ffffff';
      fxCtx.globalAlpha = pulse + 0.15;
      for (let i = 0; i < anchors.length; i++) {
        fxCtx.beginPath();
        fxCtx.arc(anchors[i].x, anchors[i].y, 2.3, 0, Math.PI * 2);
        fxCtx.fill();
      }
      fxCtx.restore();
    }
  }

  // Score Bomb Comet Projectiles striking the top target progress bar
  for (let i = scoreBombs.length - 1; i >= 0; i--) {
    const sb = scoreBombs[i];
    sb.t = Math.min(1, sb.t + sb.speed);
    const t = sb.t;
    const x = (1 - t) * (1 - t) * sb.sx + 2 * (1 - t) * t * sb.cx + t * t * sb.ex;
    const y = (1 - t) * (1 - t) * sb.sy + 2 * (1 - t) * t * sb.cy + t * t * sb.ey;
    sb.trail.push({ x, y });
    if (sb.trail.length > 7) sb.trail.shift();

    fxCtx.save();
    if (sb.trail.length >= 2) {
      fxCtx.strokeStyle = sb.color;
      fxCtx.shadowColor = sb.color;
      fxCtx.shadowBlur = 14;
      fxCtx.lineWidth = sb.isNuke ? 5.5 : 4.0;
      fxCtx.lineCap = 'round';
      fxCtx.beginPath();
      sb.trail.forEach((pt, ti) => {
        if (ti === 0) fxCtx.moveTo(pt.x, pt.y);
        else fxCtx.lineTo(pt.x, pt.y);
      });
      fxCtx.stroke();
    }
    fxCtx.fillStyle = '#ffffff';
    fxCtx.shadowColor = sb.color;
    fxCtx.shadowBlur = 16;
    fxCtx.beginPath();
    fxCtx.arc(x, y, sb.isNuke ? 6.5 : 5, 0, Math.PI * 2);
    fxCtx.fill();
    fxCtx.restore();

    if (sb.t >= 1) {
      scoreBombs.splice(i, 1);
      if (sb.onHit) sb.onHit();
    }
  }

  if (particles.length > 0 || shockwaves.length > 0 || beams.length > 0 || shards.length > 0 || embers.length > 0 || flames.length > 0 || lightningArcs.length > 0 || flyingCoins.length > 0 || scoreBombs.length > 0 || speedlinesIntensity > 0 || shouldDrawSynergy) {
    requestAnimationFrame(loopFxCanvas);
  } else {
    fxAnimRunning = false;
  }
}

export function triggerShake(cls = 'shake-micro', ms = 180) {
  document.body.classList.remove('shake-micro', 'shake-impact', 'shake-nuke');
  void document.body.offsetWidth;
  document.body.classList.add(cls);
  setTimeout(() => document.body.classList.remove(cls), ms);
}

export function spawnNukeFlash() {
  const el = document.createElement('div');
  el.className = 'nuke-flash-overlay';
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 220);
}

export function popScoreBoxes() {
  const chipsBox = document.getElementById('preview-chips-box');
  const multBox = document.getElementById('preview-mult-box');
  [chipsBox, multBox].forEach(el => {
    if (!el) return;
    el.classList.remove('num-pop');
    void el.offsetWidth;
    el.classList.add('num-pop');
  });
}

export function showToast(msg, color = '#00f3ff') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const el = document.createElement('div');
  el.className = 'px-3.5 py-1.5 rounded-full bg-[#0d0720]/95 border text-xs font-extrabold shadow-lg transition-all duration-300 text-center';
  el.style.borderColor = color;
  el.style.color = color;
  el.textContent = msg;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(-10px)';
    setTimeout(() => el.remove(), 300);
  }, 1900);
}

export function showFloatBanner(text, color = '#ffd700') {
  const el = document.createElement('div');
  el.className = 'fixed left-1/2 top-1/2 z-50 pointer-events-none font-mono-num text-2xl sm:text-4xl font-black float-banner-impact whitespace-nowrap';
  el.style.color = color;
  el.style.textShadow = `0 0 20px ${color}, 0 4px 12px rgba(0,0,0,0.95)`;
  el.textContent = text;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 980);
}

function spawnStepFloatTag(targetEl, text, color = '#00f3ff') {
  if (!targetEl) return;
  const rect = targetEl.getBoundingClientRect();
  const tag = document.createElement('div');
  tag.className = 'fixed z-50 pointer-events-none font-mono-num text-[11px] sm:text-xs font-black px-2 py-0.5 rounded-full bg-[#090415]/95 border step-float-tag whitespace-nowrap shadow-lg';
  tag.style.left = `${rect.left + rect.width / 2}px`;
  tag.style.top = `${Math.max(18, rect.top - 4)}px`;
  tag.style.color = color;
  tag.style.borderColor = color;
  tag.textContent = text;
  document.body.appendChild(tag);
  setTimeout(() => tag.remove(), 780);
}

function getElCenter(el) {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, rect: r };
}

function triggerCoatingEffect(cardEl, coatingId) {
  if (!cardEl || !coatingId) return;
  const rect = cardEl.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  playCoatingBurst(coatingId);

  cardEl.classList.remove('burst-holo', 'burst-foil', 'burst-prism');
  void cardEl.offsetWidth;

  if (coatingId === 'holo') {
    cardEl.classList.add('burst-holo');
    spawnBurst('#00f3ff', 14, true, cx, cy, { streak: true, speedScale: 1.0 });
  } else if (coatingId === 'foil') {
    cardEl.classList.add('burst-foil');
    spawnBurst('#fbbf24', 18, false, cx, cy, { square: true, speedScale: 1.12 });
  } else if (coatingId === 'prism') {
    cardEl.classList.add('burst-prism');
    spawnBurst('#d946ef', 15, true, cx, cy, { streak: true, speedScale: 1.15 });
    spawnBurst('#00f3ff', 10, false, cx, cy, { streak: true, speedScale: 0.92 });
  }
}

function spawnTheaterStamp(targetEl, text, color = '#00f3ff', below = false, isBig = false) {
  if (!targetEl) return;
  const rect = targetEl.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  const stamp = document.createElement('div');
  stamp.className = `theater-stamp font-mono-num whitespace-nowrap ${isBig ? 'text-base sm:text-xl' : 'text-xs sm:text-base'}`;
  stamp.style.left = `${Math.max(48, Math.min(window.innerWidth - 48, rect.left + rect.width / 2))}px`;
  stamp.style.top = `${below ? Math.min(window.innerHeight - 36, rect.bottom + 14) : Math.max(32, rect.top + rect.height * 0.44)}px`;
  stamp.style.color = color;
  stamp.textContent = text;
  document.body.appendChild(stamp);
  setTimeout(() => stamp.remove(), 680);
}

function createTheaterStage(plan, playedUids) {
  const existing = document.getElementById('settlement-theater');
  if (existing) existing.remove();

  const jokerSec = document.getElementById('joker-slots')?.closest('section');
  const dockSec = document.getElementById('preview-chips-box')?.closest('section');
  const topPx = jokerSec ? Math.round(jokerSec.getBoundingClientRect().bottom + 4) : 180;
  const bottomPx = dockSec ? Math.max(8, Math.round(window.innerHeight - dockSec.getBoundingClientRect().top + 4)) : 96;

  const theater = document.createElement('div');
  theater.id = 'settlement-theater';
  theater.className = 'fixed inset-x-0 z-[45] pointer-events-none flex flex-col items-center justify-center gap-3 sm:gap-5 px-2.5 sm:px-6 bg-[#05020d]/78 backdrop-blur-[3px] rounded-2xl mx-2 sm:mx-auto max-w-6xl theater-enter';
  theater.style.top = `${topPx}px`;
  theater.style.bottom = `${bottomPx}px`;

  theater.innerHTML = `
    <div id="theater-score-board" class="flex flex-col items-center justify-center w-full max-w-2xl">
      <div id="theater-fever-badge" class="hidden text-[10px] sm:text-xs font-black px-2.5 py-0.5 rounded-full mb-1 border tracking-wider"></div>
      <div id="theater-combo-title" class="text-sm sm:text-xl font-black text-cyan-200 tracking-wide text-center drop-shadow-[0_0_12px_rgba(0,243,255,0.6)]">${plan.base.name}</div>
      <div id="theater-beat-label" class="text-[11px] sm:text-xs font-bold text-purple-300/90 mt-0.5 mb-2 sm:mb-3 text-center">聚焦结算中（点击任意处可快进）</div>
      <div id="theater-math-row" class="flex items-center justify-center gap-1.5 sm:gap-3.5 max-w-full">
        <div id="theater-chips-box" class="bg-gradient-to-b from-cyan-900/95 to-slate-950/95 border border-cyan-400/75 rounded-2xl px-3 py-1.5 sm:px-6 sm:py-3 text-center min-w-[82px] sm:min-w-[146px] shadow-[0_0_24px_rgba(0,243,255,0.32)]">
          <div class="text-[8px] sm:text-[11px] font-black text-cyan-300 tracking-widest uppercase">CHIPS</div>
          <div id="theater-chips" class="font-mono-num text-xl sm:text-4xl font-black text-cyan-200 leading-tight">${plan.base.chips}</div>
        </div>
        <span class="text-pink-400 font-black text-lg sm:text-3xl drop-shadow-[0_0_12px_rgba(255,0,127,0.7)]">×</span>
        <div id="theater-mult-box" class="bg-gradient-to-b from-pink-900/95 to-slate-950/95 border border-pink-400/75 rounded-2xl px-3 py-1.5 sm:px-6 sm:py-3 text-center min-w-[82px] sm:min-w-[146px] shadow-[0_0_24px_rgba(255,0,127,0.32)]">
          <div class="text-[8px] sm:text-[11px] font-black text-pink-300 tracking-widest uppercase">MULT</div>
          <div id="theater-mult" class="font-mono-num text-xl sm:text-4xl font-black text-pink-300 leading-tight">${plan.base.mult.toFixed(1)}</div>
        </div>
        <span class="text-emerald-300 font-black text-lg sm:text-3xl">×</span>
        <div id="theater-acc-box" class="bg-gradient-to-b from-emerald-950/90 to-slate-950/95 border border-emerald-400/55 rounded-2xl px-2.5 py-1.5 sm:px-5 sm:py-3 text-center min-w-[74px] sm:min-w-[120px] shadow-[0_0_16px_rgba(16,185,129,0.22)]">
          <div class="text-[8px] sm:text-[10px] font-black text-emerald-300 tracking-wider uppercase">ACC ${plan.accuracyRate ?? 100}%</div>
          <div id="theater-acc" class="font-mono-num text-xl sm:text-4xl font-black text-emerald-200 leading-tight">${(plan.accuracyMult ?? 1.0).toFixed(2)}</div>
        </div>
      </div>
    </div>
    <div id="theater-cards-row" class="flex items-center justify-center gap-1.5 sm:gap-3.5 w-full max-w-4xl py-1"></div>
  `;

  document.body.appendChild(theater);

  const cardsRow = theater.querySelector('#theater-cards-row');
  playedUids.forEach(uid => {
    const orig = document.querySelector(`[data-card-uid="${uid}"]`);
    if (!orig) return;
    const clone = orig.cloneNode(true);
    clone.removeAttribute('data-card-uid');
    clone.dataset.theaterUid = uid;
    clone.onclick = null;
    clone.classList.remove('selected', 'hand-card-dimmed', 'hand-card-focused', 'card-synergy-glow');
    clone.classList.add('theater-card-slot');
    clone.style.removeProperty('--fan-rot');
    clone.style.removeProperty('--fan-y');
    clone.style.removeProperty('--tilt-x');
    clone.style.removeProperty('--tilt-y');
    clone.style.removeProperty('--synergy-color');
    clone.style.width = window.innerWidth < 640 ? '66px' : '114px';
    clone.style.minHeight = window.innerWidth < 640 ? '94px' : '142px';
    clone.style.height = 'auto';
    clone.style.flexShrink = '0';
    cardsRow.appendChild(clone);
  });

  return theater;
}

/**
 * Run full Unchained Balatro Theater settlement choreography:
 * - 160ms Focus Phase with centered spotlight cards & giant CHIPS x MULT stage
 * - "One Card, Multiple Beats" adaptive pacing + big stamps + 360 Joker spins + thick beams
 * - Roaring Overkill multi-layered canvas flames
 * - Surge/Nuke Air-Suction Riser + 85ms Hitstop + Collision Boom + +0.4s Showoff Freeze
 * - Bulletproof fast-forward (both mid-sequence & during showoff freeze) & zero residue cleanup
 */
export function runSettlementSequence(plan, { playedUids = [], preScore = 0, targetScore = 300, onComplete }) {
  cleanupActiveSettlement();
  isSettlementPlaying = true;
  setBgmMode('settlement');

  const steps = plan.steps || [];
  const playedSet = new Set(playedUids);

  let finished = false;
  let skipped = false;
  let completedCallbackFired = false;
  let overkillIgnited = false;
  let barShattered = false;
  let comboFxPlayed = false;
  let chainCount = 0;
  let feverTier = 0;

  let focusTimerId = null;
  let stepTimerId = null;
  let hitstopTimerId = null;
  let collisionTimerId = null;
  let endTimerId = null;
  let graceTimerId = null;
  let emberIntervalId = null;
  let scoreRollRafId = null;
  let numAnimRafId = null;
  let theaterEl = createTheaterStage(plan, playedUids);

  const chipsEl = document.getElementById('preview-chips');
  const multEl = document.getElementById('preview-mult');
  const chipsBox = document.getElementById('preview-chips-box');
  const multBox = document.getElementById('preview-mult-box');
  const accBox = document.getElementById('preview-acc-box');
  const comboNameEl = document.getElementById('combo-name');
  const comboDescEl = document.getElementById('combo-desc');
  const currentScoreEl = document.getElementById('current-score');
  const progressBarEl = document.getElementById('score-progress-bar');

  const theaterChipsEl = theaterEl?.querySelector('#theater-chips');
  const theaterMultEl = theaterEl?.querySelector('#theater-mult');
  const theaterChipsBox = theaterEl?.querySelector('#theater-chips-box');
  const theaterMultBox = theaterEl?.querySelector('#theater-mult-box');
  const theaterAccBox = theaterEl?.querySelector('#theater-acc-box');
  const theaterTitleEl = theaterEl?.querySelector('#theater-combo-title');
  const theaterBeatEl = theaterEl?.querySelector('#theater-beat-label');
  const theaterBoardEl = theaterEl?.querySelector('#theater-score-board');
  const theaterFeverBadge = theaterEl?.querySelector('#theater-fever-badge');

  let displayedChips = plan.base.chips;
  let displayedMult = plan.base.mult;

  const updateFeverTier = (mult) => {
    const nextTier = mult >= 35 ? 3 : mult >= 15 ? 2 : mult >= 6 ? 1 : 0;
    if (nextTier <= feverTier) return;
    feverTier = nextTier;
    if (theaterBoardEl) {
      theaterBoardEl.classList.remove('theater-fever-1', 'theater-fever-2', 'theater-fever-3');
      if (feverTier > 0) theaterBoardEl.classList.add(`theater-fever-${feverTier}`);
    }
    if (theaterFeverBadge && feverTier > 0) {
      const cfg = feverTier === 3
        ? { text: '🔥 GODLIKE FEVER!', cls: 'bg-amber-400/25 border-amber-300 text-amber-200' }
        : feverTier === 2
          ? { text: '⚡ UNSTOPPABLE!', cls: 'bg-pink-500/25 border-pink-300 text-pink-200' }
          : { text: '✨ OVERDRIVE', cls: 'bg-cyan-500/25 border-cyan-300 text-cyan-200' };
      theaterFeverBadge.className = `fever-badge-pop text-[10px] sm:text-xs font-black px-2.5 py-0.5 rounded-full mb-1 border tracking-wider ${cfg.cls}`;
      theaterFeverBadge.textContent = cfg.text;
    }
    if (feverTier >= 2) {
      setBgmMode('fever');
      speedlinesIntensity = Math.max(speedlinesIntensity, feverTier === 3 ? 0.95 : 0.55);
      ensureFxLoop();
    } else if (feverTier === 1) {
      speedlinesIntensity = Math.max(speedlinesIntensity, 0.28);
      ensureFxLoop();
    }
  };

  const playComboSignatureFx = (synergyType) => {
    if (comboFxPlayed || !theaterEl || !plan.base.isHighTier) return;
    comboFxPlayed = true;
    const cardEls = Array.from(theaterEl.querySelectorAll('[data-theater-uid]'));
    if (cardEls.length < 2) return;

    if (synergyType === 'spectrum') {
      spawnSlashCallout(plan.base.name, '#00ff9d');
      cardEls.forEach(cEl => {
        const p = getElCenter(cEl);
        if (p) spawnBurst('#00ff9d', 12, true, p.x, p.y, { streak: true, speedScale: 1.0 });
      });
    } else if (synergyType === 'harmony' || synergyType === 'straight') {
      const first = getElCenter(cardEls[0]);
      const last = getElCenter(cardEls[cardEls.length - 1]);
      if (first && last) {
        spawnLightningArc(first.x - 16, first.y, last.x + 16, last.y, '#fbbf24');
        spawnSlashCallout(plan.base.name, '#fbbf24');
      }
    } else if (synergyType === 'pos') {
      spawnSlashCallout(plan.base.name, '#d946ef');
      cardEls.forEach(cEl => {
        const p = getElCenter(cEl);
        if (p) spawnBurst('#d946ef', 10, false, p.x, p.y, { streak: true, speedScale: 0.9 });
      });
    }
  };

  const applyMultHeat = (mult) => {
    if (!multBox) return;
    multBox.classList.remove('mult-heat-warm', 'mult-heat-hot');
    if (mult >= 15) multBox.classList.add('mult-heat-hot');
    else if (mult >= 5) multBox.classList.add('mult-heat-warm');
  };

  const kickTheaterBox = (which = 'chips', isMega = false) => {
    if (which === 'chips' || which === 'both') {
      if (theaterChipsBox) {
        theaterChipsBox.classList.remove('theater-box-kick-left');
        void theaterChipsBox.offsetWidth;
        theaterChipsBox.classList.add('theater-box-kick-left');
      }
    }
    if (which === 'mult' || which === 'both') {
      if (theaterMultBox) {
        const cls = isMega ? 'theater-box-kick-mega' : 'theater-box-kick-right';
        theaterMultBox.classList.remove('theater-box-kick-right', 'theater-box-kick-mega');
        void theaterMultBox.offsetWidth;
        theaterMultBox.classList.add(cls);
      }
    }
  };

  const checkOverkillIgnite = (runningChips, runningMult, forceGold = false) => {
    if (!plan.isSpectacleHand) return;
    const projectedTotal = preScore + Math.round(runningChips * runningMult * (plan.accuracyMult || 1));
    const shouldIgnite = projectedTotal >= targetScore || forceGold;
    if (!shouldIgnite) return;

    const useGold = forceGold || plan.impactTier === 'nuke';
    [chipsBox, multBox].forEach(box => {
      if (!box) return;
      box.classList.add('score-box-overkill');
      if (useGold) box.classList.add('score-box-overkill-gold');
    });

    [theaterChipsBox, theaterMultBox].forEach(box => {
      if (!box || !box.isConnected) return;
      box.classList.add(useGold ? 'theater-overkill-gold' : 'theater-overkill-blue');
      if (useGold) box.classList.remove('theater-overkill-blue');
    });

    if (!overkillIgnited) {
      overkillIgnited = true;
      setBgmMode('fever');
      speedlinesIntensity = Math.max(speedlinesIntensity, useGold ? 0.95 : 0.72);
      ensureFxLoop();
      if (!barShattered && projectedTotal >= targetScore) {
        barShattered = true;
        triggerProgressBarShatter();
      }
      if (theaterChipsBox?.isConnected) spawnRoaringFlames(theaterChipsBox, useGold, 7);
      if (theaterMultBox?.isConnected) spawnRoaringFlames(theaterMultBox, useGold, 7);
      emberIntervalId = setInterval(() => {
        if (!theaterEl) return;
        const goldMode = forceGold || plan.impactTier === 'nuke' || multBox?.classList.contains('score-box-overkill-gold');
        const boomEl = theaterEl.querySelector('#theater-result-boom');
        if (boomEl && boomEl.isConnected) {
          spawnRoaringFlames(boomEl, goldMode, 8);
          spawnOverkillEmbers(boomEl, goldMode, 5);
        } else {
          if (theaterChipsBox?.isConnected) {
            spawnRoaringFlames(theaterChipsBox, goldMode, 5);
            spawnOverkillEmbers(theaterChipsBox, goldMode, 3);
          }
          if (theaterMultBox?.isConnected) {
            spawnRoaringFlames(theaterMultBox, goldMode, 5);
            spawnOverkillEmbers(theaterMultBox, goldMode, 3);
          }
        }
      }, 60);
    }
  };

  const clearDomTransientState = () => {
    document.querySelectorAll('.word-card').forEach(el => {
      el.classList.remove(
        'hand-card-dimmed',
        'hand-card-focused',
        'card-scoring-pop',
        'card-scoring-miss',
        'card-synergy-glow',
        'burst-holo',
        'burst-foil',
        'burst-prism',
        'burst-shatter',
        'held-penalty-pulse'
      );
      el.style.removeProperty('--synergy-color');
      el.style.removeProperty('--pop-lift');
      el.style.removeProperty('--pop-scale');
      el.style.removeProperty('--pop-rot');
      el.style.removeProperty('--pop-glow');
      el.style.removeProperty('--pop-bright');
      el.style.removeProperty('--pop-color');
    });
    document.querySelectorAll('[data-joker-index]').forEach(el => {
      el.classList.remove('joker-pop', 'joker-whip-spin');
      el.style.removeProperty('--joker-scale');
      el.style.removeProperty('--joker-rot');
      el.style.removeProperty('--joker-glow');
    });
    document.querySelectorAll('.theater-stamp, .chain-ring-badge, .slash-callout, .rgb-glitch-overlay, .overkill-bar-stamp').forEach(el => el.remove());
    comboNameEl?.classList.remove('combo-title-lit');
    chipsBox?.classList.remove('collide-left', 'score-box-overkill', 'score-box-overkill-gold');
    multBox?.classList.remove('collide-right', 'mult-heat-warm', 'mult-heat-hot', 'score-box-overkill', 'score-box-overkill-gold');
    accBox?.classList.remove('acc-ignite-pop');
    theaterAccBox?.classList.remove('acc-ignite-pop');
    progressBarEl?.classList.remove('progress-overdrive');
    progressBarEl?.parentElement?.classList.remove('progress-bar-shatter');
    document.querySelector('main')?.classList.remove('camera-punch-surge', 'camera-punch-nuke');
    document.querySelector('.cyber-grid-floor')?.classList.remove('grid-hyperspace');
    document.body.classList.remove('shake-micro', 'shake-impact', 'shake-nuke');
    if (theaterEl) {
      theaterEl.remove();
      theaterEl = null;
    }
    const leftoverCollision = document.getElementById('collision-stage');
    if (leftoverCollision) leftoverCollision.remove();
  };

  function handleFastForward() {
    if (finished || skipped) return;
    skipped = true;
    triggerFinale(true);
  }

  function handleFreezeSkip() {
    completeOnce();
  }

  const clearAllTimers = () => {
    [focusTimerId, stepTimerId, hitstopTimerId, collisionTimerId, endTimerId, graceTimerId].forEach(id => {
      if (id) clearTimeout(id);
    });
    focusTimerId = stepTimerId = hitstopTimerId = collisionTimerId = endTimerId = graceTimerId = null;
    if (emberIntervalId) {
      clearInterval(emberIntervalId);
      emberIntervalId = null;
    }
    if (scoreRollRafId) {
      cancelAnimationFrame(scoreRollRafId);
      scoreRollRafId = null;
    }
    if (numAnimRafId) {
      cancelAnimationFrame(numAnimRafId);
      numAnimRafId = null;
    }
    document.removeEventListener('pointerdown', handleFastForward, true);
    document.removeEventListener('pointerdown', handleFreezeSkip, true);
  };

  activeCleanup = () => {
    isSettlementPlaying = false;
    speedlinesIntensity = 0;
    clearAllTimers();
    clearDomTransientState();
    beams = [];
    shards = [];
    embers = [];
    flames = [];
    lightningArcs = [];
    scoreBombs = [];
  };

  const updateReadout = (targetChips, targetMult, title = null, desc = null, immediate = false) => {
    if (title !== null && comboNameEl) comboNameEl.textContent = title;
    if (desc !== null && comboDescEl) comboDescEl.textContent = desc;
    if (title !== null && theaterTitleEl) theaterTitleEl.textContent = title;
    if (desc !== null && theaterBeatEl) theaterBeatEl.textContent = desc;
    popScoreBoxes();
    applyMultHeat(targetMult);
    if (!immediate && plan.isSpectacleHand) {
      updateFeverTier(targetMult);
      checkOverkillIgnite(targetChips, targetMult, false);
    }

    if (immediate) {
      if (numAnimRafId) cancelAnimationFrame(numAnimRafId);
      displayedChips = Math.round(targetChips);
      displayedMult = +targetMult;
      if (chipsEl) chipsEl.textContent = displayedChips;
      if (multEl) multEl.textContent = displayedMult.toFixed(1);
      if (theaterChipsEl) theaterChipsEl.textContent = displayedChips;
      if (theaterMultEl) theaterMultEl.textContent = displayedMult.toFixed(1);
      return;
    }

    const fromChips = displayedChips;
    const fromMult = displayedMult;
    const start = performance.now();
    const dur = 90;
    if (numAnimRafId) cancelAnimationFrame(numAnimRafId);

    const tickNum = (now) => {
      const t = Math.min(1, (now - start) / dur);
      displayedChips = Math.round(fromChips + (targetChips - fromChips) * t);
      displayedMult = +(fromMult + (targetMult - fromMult) * t).toFixed(1);
      if (chipsEl) chipsEl.textContent = displayedChips;
      if (multEl) multEl.textContent = displayedMult.toFixed(1);
      if (theaterChipsEl) theaterChipsEl.textContent = displayedChips;
      if (theaterMultEl) theaterMultEl.textContent = displayedMult.toFixed(1);
      if (t < 1) {
        numAnimRafId = requestAnimationFrame(tickNum);
      } else {
        numAnimRafId = null;
      }
    };
    numAnimRafId = requestAnimationFrame(tickNum);
  };

  const setFinalSummaryDisplay = () => {
    const srcText = plan.topSources && plan.topSources.length > 0
      ? `主要来源：${plan.topSources.join(' · ')}`
      : '点击手牌开始下一手出击';
    updateReadout(plan.finalChips, plan.finalMult, plan.formulaText, srcText, true);
    comboNameEl?.classList.remove('combo-title-lit');
  };

  const rollHudScore = (immediate = false) => {
    const postScore = preScore + plan.totalScore;
    const pct = Math.min(100, Math.round((postScore / Math.max(1, targetScore)) * 100));
    if (progressBarEl) {
      progressBarEl.style.width = `${pct}%`;
      if (plan.clearsBlind) progressBarEl.classList.add('progress-overdrive');
    }
    if (immediate || !currentScoreEl) {
      if (currentScoreEl) currentScoreEl.textContent = postScore;
      return;
    }
    if (plan.impactTier === 'surge' || plan.impactTier === 'nuke') {
      playCoinCascade(plan.impactTier === 'nuke' ? 7 : 5);
    }
    const start = performance.now();
    const dur = 260;
    const stepRoll = (now) => {
      const t = Math.min(1, (now - start) / dur);
      const val = Math.round(preScore + plan.totalScore * t);
      currentScoreEl.textContent = val;
      if (t < 1) {
        scoreRollRafId = requestAnimationFrame(stepRoll);
      } else {
        scoreRollRafId = null;
      }
    };
    scoreRollRafId = requestAnimationFrame(stepRoll);
  };

  const completeOnce = () => {
    if (completedCallbackFired) return;
    completedCallbackFired = true;
    isSettlementPlaying = false;
    speedlinesIntensity = 0;
    clearAllTimers();
    clearDomTransientState();
    embers = [];
    flames = [];
    beams = [];
    shards = [];
    lightningArcs = [];
    scoreBombs = [];
    activeCleanup = null;
    if (onComplete) onComplete();
  };

  const triggerFinale = (immediate = false) => {
    if (finished) return;
    finished = true;
    clearAllTimers();

    const tier = plan.impactTier;

    const finalizeAndExit = (waitMs) => {
      setFinalSummaryDisplay();
      rollHudScore(immediate);
      if (!immediate) {
        document.addEventListener('pointerdown', handleFreezeSkip, { once: true, capture: true });
      }
      endTimerId = setTimeout(completeOnce, waitMs);
    };

    if (immediate) {
      speedlinesIntensity = 0;
      clearDomTransientState();
      beams = [];
      shards = [];
      embers = [];
      flames = [];
      lightningArcs = [];
      scoreBombs = [];
      playCollisionImpact(tier);
      if (tier === 'nuke') triggerHaptic([30, 35, 65]);
      else if (tier === 'surge') triggerHaptic([22, 24, 38]);
      else if (tier === 'finish_tap') triggerHaptic(15);
      spawnBurst(tier === 'nuke' ? '#fbbf24' : '#00f3ff', 14, false);
      showFloatBanner(
        plan.clearsBlind ? `过关! +${plan.totalScore}` : `+${plan.totalScore} PTS!`,
        tier === 'nuke' ? '#fbbf24' : '#00f3ff'
      );
      finalizeAndExit(210);
      return;
    }

    const isNuke = tier === 'nuke';
    const isSurge = tier === 'surge';
    if (plan.isSpectacleHand && (plan.clearsBlind || isNuke)) {
      checkOverkillIgnite(plan.finalChips, plan.finalMult, isNuke);
    }

    // Smash the giant theater CHIPS and MULT blocks together
    if (theaterChipsBox) theaterChipsBox.classList.add('theater-smash-left');
    if (theaterMultBox) theaterMultBox.classList.add('theater-smash-right');
    if (plan.isSpectacleHand && (isNuke || isSurge)) {
      duckBgm(isNuke ? 320 : 200);
      playImpactRiser(0.15);
    }

    const centerPos = getElCenter(theaterBoardEl) || { x: window.innerWidth / 2, y: window.innerHeight * 0.42 };
    const cx = centerPos.x;
    const cy = centerPos.y;

    const fireImpactApex = () => {
      playCollisionImpact(tier);
      if (isNuke && plan.isSpectacleHand) {
        triggerHaptic([30, 35, 65]);
        spawnNukeFlash();
        triggerCameraImpact('nuke');
        triggerShake('shake-nuke', 340);
      } else if (isSurge && plan.isSpectacleHand) {
        triggerHaptic([22, 24, 38]);
        triggerCameraImpact('surge');
        triggerShake('shake-impact', 240);
      } else if (tier === 'finish_tap') {
        triggerHaptic(15);
        triggerShake('shake-micro', 160);
      }

      if (progressBarEl && (plan.isSpectacleHand || plan.clearsBlind)) {
        spawnScoreBomb(cx, cy, progressBarEl, isNuke ? '#fbbf24' : '#00f3ff', isNuke, () => {
          if (plan.clearsBlind && !barShattered) {
            barShattered = true;
            triggerProgressBarShatter();
          }
        });
      } else if (plan.clearsBlind && !barShattered) {
        barShattered = true;
        triggerProgressBarShatter();
      }

      if (theaterBoardEl) {
        const badgeLabel = plan.maxBrokenCurse >= 3
          ? `<div class="text-xs sm:text-base font-black text-amber-300 tracking-wider mb-1">🔥 宿敌核爆破咒!</div>`
          : plan.clearsBlind
            ? `<div class="text-xs sm:text-base font-black text-emerald-300 tracking-wider mb-1">👑 单手破关!</div>`
            : `<div class="text-[10px] sm:text-xs font-bold text-cyan-300/90 tracking-wider mb-0.5">${plan.formulaText}</div>`;
        const borderCls = isNuke
          ? 'border-amber-300 shadow-[0_0_50px_rgba(251,191,36,0.75)]'
          : isSurge
            ? 'border-cyan-300 shadow-[0_0_38px_rgba(0,243,255,0.6)]'
            : 'border-cyan-400/75 shadow-[0_0_24px_rgba(0,243,255,0.4)]';
        const scoreCls = isNuke
          ? 'text-amber-300'
          : tier === 'finish_tap'
            ? 'text-emerald-300'
            : 'text-cyan-200';
        theaterBoardEl.innerHTML = `
          <div class="relative flex items-center justify-center">
            ${(isNuke || isSurge) ? '<div class="collision-local-glow absolute"></div>' : ''}
            <div id="theater-result-boom" class="theater-result-boom relative text-center px-6 py-3.5 sm:px-9 sm:py-5 rounded-3xl bg-[#090415]/96 border-2 ${borderCls}">
              ${badgeLabel}
              <div class="font-mono-num text-4xl sm:text-6xl font-black ${scoreCls} drop-shadow-[0_0_20px_currentColor]">+${plan.totalScore}</div>
              ${plan.topSources && plan.topSources.length > 0 ? `<div class="text-[10px] sm:text-xs text-purple-200/90 font-bold mt-1">${plan.topSources.join(' · ')}</div>` : ''}
            </div>
          </div>
        `;
      }

      if (isNuke) {
        spawnBurst('#00f3ff', 28, true, cx, cy, { streak: true, speedScale: 1.35 });
        spawnBurst('#ff007f', 26, false, cx, cy, { streak: true, speedScale: 1.3 });
        spawnBurst('#fbbf24', 32, true, cx, cy, { square: true, speedScale: 1.4 });
        spawnBorderShatter({ left: cx - 85, right: cx + 85, top: cy - 46, bottom: cy + 46, width: 170, height: 92 }, 3);
      } else if (isSurge) {
        spawnBurst('#00f3ff', 20, true, cx, cy, { streak: true, speedScale: 1.18 });
        spawnBurst('#ff007f', 18, false, cx, cy, { streak: true, speedScale: 1.12 });
      } else {
        spawnBurst(tier === 'finish_tap' ? '#00ff9d' : '#00f3ff', 14, tier === 'finish_tap', cx, cy, { streak: true, speedScale: 1.0 });
      }

      // Showoff freeze (+0.4s hold for big impacts, always tap-skippable)
      const holdMs = isNuke ? 920 : isSurge ? 800 : tier === 'finish_tap' ? 520 : 380;
      finalizeAndExit(holdMs);
    };

    if (isNuke) {
      hitstopTimerId = setTimeout(() => {
        collisionTimerId = setTimeout(fireImpactApex, 85);
      }, 145);
    } else if (isSurge) {
      collisionTimerId = setTimeout(fireImpactApex, 170);
    } else {
      collisionTimerId = setTimeout(fireImpactApex, 155);
    }
  };

  // Phase 0: 160ms Visual Focus
  document.querySelectorAll('.word-card').forEach(el => {
    const uid = el.dataset.cardUid;
    if (playedSet.has(uid)) {
      el.classList.add('hand-card-focused');
    } else {
      el.classList.add('hand-card-dimmed');
    }
  });
  if (comboNameEl) {
    comboNameEl.textContent = plan.base.name;
    comboNameEl.classList.add('combo-title-lit');
  }
  updateReadout(plan.base.chips, plan.base.mult, plan.base.name, '聚焦结算中（点击任意处可快进）', true);

  graceTimerId = setTimeout(() => {
    if (!finished && !skipped) {
      document.addEventListener('pointerdown', handleFastForward, { once: true, capture: true });
    }
  }, 25);

  // Phase 1: Adaptive Sub-Step Loop
  let idx = 0;
  let comboEnergy = 0;
  const seenKinds = new Set();
  let lastKind = null;
  let sameKindStreak = 0;

  const getStepDelay = (kind) => {
    if (!seenKinds.has(kind)) {
      seenKinds.add(kind);
      lastKind = kind;
      sameKindStreak = 0;
      return kind === 'card_coating' || kind === 'card_bounty' ? 255 : 225;
    }
    if (lastKind === kind) {
      sameKindStreak += 1;
    } else {
      lastKind = kind;
      sameKindStreak = Math.max(1, sameKindStreak);
    }
    return Math.max(100, 180 - sameKindStreak * 26);
  };

  const getTheaterCard = (uid) => (
    theaterEl?.querySelector(`[data-theater-uid="${uid}"]`) || document.querySelector(`[data-card-uid="${uid}"]`)
  );

  const runNext = () => {
    if (finished || skipped) return;
    if (!comboFxPlayed) {
      playComboSignatureFx(plan.base.synergyType);
    }
    if (idx >= steps.length) {
      triggerFinale(false);
      return;
    }

    const step = steps[idx++];

    if (step.type === 'combo_base') {
      runNext();
      return;
    }

    if (step.type === 'card_base') {
      comboEnergy += 1;
      const cardEl = getTheaterCard(step.uid);
      if (cardEl) {
        const cap = Math.min(comboEnergy, 6);
        cardEl.style.setProperty('--pop-rot', `${(comboEnergy % 2 === 0 ? 1 : -1) * (6 + Math.min(6, cap))}deg`);
        cardEl.style.setProperty('--pop-color', step.isSwift ? 'rgba(255, 215, 0, 0.95)' : 'rgba(0, 243, 255, 0.92)');
        cardEl.classList.remove('theater-card-kick');
        void cardEl.offsetWidth;
        cardEl.classList.add('theater-card-kick');

        const cPos = getElCenter(cardEl);
        const destBox = step.deltaMult > 0 ? theaterMultBox : theaterChipsBox;
        const dPos = getElCenter(destBox);
        spawnTheaterStamp(cardEl, step.badge, step.isSwift ? '#ffd700' : '#00f3ff', false, step.isSwift);
        if (cPos) {
          spawnBurst(step.isSwift ? '#ffd700' : '#00f3ff', step.isSwift ? 18 : 11, false, cPos.x, cPos.y, { streak: true, speedScale: 1.05 });
          if (dPos) spawnBeam(cPos.x, cPos.y, dPos.x, dPos.y, step.isSwift ? '#ffd700' : '#00f3ff', step.isSwift ? 4.8 : 3.8);
        }
        if (step.isSwift) {
          if (plan.isSpectacleHand) {
            chainCount += 1;
            if (chainCount >= 2) spawnChainRing(cardEl, chainCount, '#ffd700');
          }
          playHitstopCrack(false);
          playMultSlash(comboEnergy, false);
          triggerHaptic(14);
          triggerShake('shake-micro', 150);
          kickTheaterBox('both', false);
        } else {
          playCascadeTick(comboEnergy, false);
          playIgnitionPulse(comboEnergy, 'card');
          kickTheaterBox('chips', false);
        }
      } else {
        playCascadeTick(comboEnergy, false);
        playIgnitionPulse(comboEnergy, 'card');
      }
      updateReadout(step.runningChips, step.runningMult, null, step.isSwift ? `⚡ 极速暴击！ ${step.badge}` : `${step.word} ${step.badge}`);
      stepTimerId = setTimeout(runNext, getStepDelay('card_base'));
      return;
    }

    if (step.type === 'joker_trigger') {
      comboEnergy += 1;
      chainCount += 1;
      const jokerEl = document.querySelector(`[data-joker-index="${step.jokerIndex}"]`);
      const sourceEl = step.sourceUid ? getTheaterCard(step.sourceUid) : null;
      const isChipsOnly = step.deltaChips > 0 && step.deltaMult === 0 && step.multFactor === 1;
      const isMegaMult = step.multFactor > 1;
      if (jokerEl) {
        jokerEl.classList.remove('joker-whip-spin');
        void jokerEl.offsetWidth;
        jokerEl.classList.add('joker-whip-spin');
        spawnTheaterStamp(jokerEl, `${step.jokerName} ${step.badge}`, isMegaMult ? '#fbbf24' : '#e879f9', true, isMegaMult);
        if (plan.isSpectacleHand && chainCount >= 2) spawnChainRing(jokerEl, chainCount, '#e879f9');

        const jPos = getElCenter(jokerEl);
        const sPos = getElCenter(sourceEl);
        const destBox = isChipsOnly ? theaterChipsBox : theaterMultBox;
        const dPos = getElCenter(destBox);
        if (jPos) {
          spawnBurst('#e879f9', 16, true, jPos.x, jPos.y, { streak: true, speedScale: 1.05 });
          if (sPos) {
            if (step.jokerId === 'j_bounty_relay') {
              spawnLightningArc(sPos.x, sPos.y, jPos.x, jPos.y, '#e879f9');
            } else {
              spawnBeam(sPos.x, sPos.y, jPos.x, jPos.y, '#e879f9', 4.5);
            }
          }
          if (dPos) spawnBeam(jPos.x, jPos.y, dPos.x, dPos.y, isMegaMult ? '#fbbf24' : '#d946ef', 5.5);
        }
      }
      playRelicSignature(step.jokerId, comboEnergy);
      playIgnitionPulse(comboEnergy, 'joker');
      if (isMegaMult) {
        playMultSlash(comboEnergy, false);
        kickTheaterBox('mult', true);
      } else {
        kickTheaterBox(isChipsOnly ? 'chips' : 'mult', false);
      }
      updateReadout(step.runningChips, step.runningMult, null, `🃏 触发遗物【${step.jokerName}】 ${step.badge}`);
      stepTimerId = setTimeout(runNext, getStepDelay('joker_trigger'));
      return;
    }

    if (step.type === 'card_bounty') {
      comboEnergy += 1;
      chainCount += 1;
      const cardEl = getTheaterCard(step.uid);
      const lvl = step.curseLevel || 1;
      const fxColor = step.color || '#fb7185';
      if (cardEl) {
        cardEl.classList.remove('burst-shatter');
        void cardEl.offsetWidth;
        cardEl.classList.add('burst-shatter');
        spawnTheaterStamp(cardEl, step.badge, fxColor, false, true);
        if (plan.isSpectacleHand && chainCount >= 2) spawnChainRing(cardEl, chainCount, fxColor);

        const cPos = getElCenter(cardEl);
        const mPos = getElCenter(theaterMultBox);
        const chPos = getElCenter(theaterChipsBox);
        if (cPos) {
          spawnBorderShatter(cPos.rect, lvl);
          spawnBurst(fxColor, lvl >= 3 ? 28 : 18, true, cPos.x, cPos.y, { streak: true, speedScale: lvl >= 3 ? 1.35 : 1.15 });
          if (mPos) spawnBeam(cPos.x, cPos.y, mPos.x, mPos.y, fxColor, lvl >= 3 ? 6.0 : 4.8);
          if (step.deltaChips > 0 && chPos) spawnBeam(cPos.x, cPos.y, chPos.x, chPos.y, '#00f3ff', 5.0);
        }
        triggerShake(lvl >= 3 ? 'shake-impact' : 'shake-micro', lvl >= 3 ? 230 : 160);
        triggerHaptic(lvl >= 3 ? [25, 25, 45] : [16, 18, 22]);
      }
      if (lvl >= 3) {
        duckBgm(200);
      }
      if (lvl >= 2) {
        playExorcismBell(lvl);
        spawnSlashCallout(lvl >= 3 ? '🔥 NEMESIS BREAK!' : '⚡ CURSE BREAK!', fxColor);
      }
      playCurseShatter(lvl);
      playMultSlash(comboEnergy, lvl >= 3);
      kickTheaterBox(step.deltaChips > 0 ? 'both' : 'mult', true);
      updateReadout(step.runningChips, step.runningMult, null, `💥 破咒爆发！ ${step.badge}`);
      const baseDelay = getStepDelay('card_bounty');
      stepTimerId = setTimeout(runNext, lvl >= 3 ? Math.max(baseDelay, 285) : baseDelay);
      return;
    }

    if (step.type === 'card_coating') {
      comboEnergy += 1;
      chainCount += 1;
      const cardEl = getTheaterCard(step.uid);
      const color = step.coating === 'holo' ? '#00f3ff' : step.coating === 'foil' ? '#fbbf24' : '#d946ef';
      const isPrism = step.coating === 'prism';
      if (cardEl) {
        triggerCoatingEffect(cardEl, step.coating);
        spawnTheaterStamp(cardEl, step.badge, color, false, isPrism);
        if (plan.isSpectacleHand && chainCount >= 2) spawnChainRing(cardEl, chainCount, color);
        const cPos = getElCenter(cardEl);
        const destBox = step.coating === 'holo' ? theaterChipsBox : theaterMultBox;
        const dPos = getElCenter(destBox);
        if (cPos && dPos) {
          if (isPrism) spawnLightningArc(cPos.x, cPos.y, dPos.x, dPos.y, color);
          else spawnBeam(cPos.x, cPos.y, dPos.x, dPos.y, color, 5.0);
        }
      } else {
        playCoatingBurst(step.coating);
      }
      if (isPrism) {
        playMultSlash(comboEnergy, false);
        kickTheaterBox('mult', true);
      } else {
        kickTheaterBox(step.coating === 'holo' ? 'chips' : 'mult', false);
      }
      updateReadout(step.runningChips, step.runningMult, null, `✨ 元素镀层触发 ${step.badge}`);
      stepTimerId = setTimeout(runNext, getStepDelay('card_coating'));
      return;
    }

    if (step.type === 'accuracy_ignite') {
      const tierColor = step.accuracyTier === 'high' ? '#34d399' : step.accuracyTier === 'low' ? '#fb7185' : '#fbbf24';
      [theaterAccBox, accBox].forEach(el => {
        if (!el) return;
        el.classList.remove('acc-ignite-pop');
        void el.offsetWidth;
        el.classList.add('acc-ignite-pop');
      });
      playIgnitionPulse(comboEnergy + 1, 'accuracy', step.accuracyTier);
      if (theaterAccBox) {
        spawnTheaterStamp(theaterAccBox, step.badge, tierColor, false, step.accuracyTier === 'high');
        if (step.accuracyTier === 'high') {
          const aPos = getElCenter(theaterAccBox);
          const mPos = getElCenter(theaterMultBox);
          if (aPos) {
            spawnBurst('#34d399', 14, true, aPos.x, aPos.y, { streak: true, speedScale: 1.05 });
            if (mPos) spawnBeam(aPos.x, aPos.y, mPos.x, mPos.y, '#34d399', 4.5);
          }
        }
      }
      updateReadout(step.runningChips, step.runningMult, null, `🎯 准度倍率点火 · ${step.badge}`);
      stepTimerId = setTimeout(runNext, plan.isSpectacleHand ? 195 : 145);
      return;
    }

    if (step.type === 'held_curse_penalty') {
      const cardEl = document.querySelector(`[data-card-uid="${step.uid}"]`);
      const pColor = step.color || '#fb7185';
      if (cardEl) {
        cardEl.classList.remove('hand-card-dimmed', 'held-penalty-pulse');
        void cardEl.offsetWidth;
        cardEl.classList.add('held-penalty-pulse');
        spawnTheaterStamp(theaterBoardEl || cardEl, `留手诅咒 -${step.penalty}`, '#fb7185', false, true);
        const cPos = getElCenter(cardEl);
        const bPos = getElCenter(theaterBoardEl);
        if (cPos) {
          spawnBurst('#fb7185', 14, false, cPos.x, cPos.y, { streak: true, speedScale: 0.9 });
          if (bPos) spawnBeam(cPos.x, cPos.y, bPos.x, bPos.y, pColor, 4.4);
        }
      }
      playCursePenaltyTick(step.curseLevel);
      triggerShake('shake-micro', 150);
      const msg = `💀 留手诅咒【${step.word}】扣除 ${step.penalty} 分`;
      if (comboDescEl) comboDescEl.textContent = msg;
      if (theaterBeatEl) theaterBeatEl.textContent = msg;
      stepTimerId = setTimeout(runNext, getStepDelay('held_curse_penalty'));
      return;
    }

    if (step.type === 'card_miss') {
      const cardEl = getTheaterCard(step.uid);
      if (cardEl) {
        cardEl.classList.add('card-scoring-miss');
        spawnTheaterStamp(cardEl, `${step.deltaChips}`, '#fb7185', false, false);
      }
      playCascadeTick(comboEnergy, true);
      updateReadout(step.runningChips, step.runningMult, null, `❌ ${step.word} 答错 (${step.deltaChips} 筹码)`);
      stepTimerId = setTimeout(runNext, 165);
      return;
    }

    if (step.type === 'final_explode') {
      triggerFinale(false);
      return;
    }

    stepTimerId = setTimeout(runNext, 100);
  };

  focusTimerId = setTimeout(runNext, 160);
}
