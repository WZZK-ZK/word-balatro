/**
 * Readable Indie-Game Spotlight Coach Walkthrough & Just-In-Time Mechanism Tips:
 * - Zero popups for returning/veteran saves (`tutorialCompleted`, `totalCorrect > 0`, or existing `wordProgress`)
 * - Pure first-time visitors see a clean one-time Welcome Choice card (`带我上手` vs `我熟，直接开打`)
 * - Mistake-proof interactive guidance: subtle top-right Skip link, bold non-clickable action prompts,
 *   and bouncing target pointer beacon (`#tut-target-beacon`) aimed at exact cards / Play button / blackened cards
 * - Guaranteed Just-In-Time Curse Event A whenever a real red/purple/black-gold card enters hand
 */

import { resolveCurseLevel } from '../engine/srs.js';
import {
  gameState,
  isCurseTipSeen,
  isShopTipSeen,
  isTutorialCompleted,
  markCurseTipSeen,
  markShopTipSeen,
  resetTutorialEventTips,
  setTutorialCompleted
} from '../engine/state.js';

const COACH_STEPS = {
  1: {
    eyebrow: '新手引导 1 / 4 · 认识词牌',
    title: '每张牌，都是一个会升级的单词',
    body: '右上角 <span class="tut-em">+分</span> 是基础分。答对后卡牌会从 <span class="tut-em">Lv.1</span> 升级，基础分越来越高！左下角是词性，右下圆点是音节数。',
    placement: 'above-hand',
    blocking: true,
    nextLabel: '下一步 ➔',
    beaconText: '👇 看这张词牌'
  },
  2: {
    eyebrow: '新手引导 2 / 4 · 选牌算分',
    title: '点选 1~5 张牌，凑齐特征能翻倍',
    body: '先点选下面 <span class="tut-em">正在发光的词牌</span>！底部会实时算出：<span class="tut-em">基础分(CHIPS) × 牌型倍率(MULT) × 答题准度(ACC)</span>。',
    placement: 'above-hand',
    blocking: false,
    actionHint: '👇 请直接点击下方发光的词牌（点完自动继续）',
    beaconText: '👇 点我选牌！'
  },
  3: {
    eyebrow: '新手引导 3 / 4 · 出牌过关',
    title: '点「出牌」答题，轰破顶部目标血条',
    body: '牌已选好！现在直接点击左下角高亮的 <span class="tut-em">出牌</span> 按钮，答对中文意思就能把分数砸进顶部 <span class="tut-em">TARGET</span>！',
    placement: 'center',
    blocking: false,
    actionHint: '👇 请直接点击左下角发光的「出牌」按钮！',
    beaconText: '👇 点这里出牌！'
  },
  4: {
    eyebrow: '新手引导 4 / 4 · 认识小丑牌',
    title: '小丑牌是你的“永久被动外挂”',
    body: '它不用点出，满足条件就会自动帮你翻倍！比如 <span class="tut-em">独行重炮</span>：只出 1~2 张且全对时倍率直接 ×2 以上，过关还能进黑市买更多。',
    placement: 'below-jokers',
    blocking: true,
    nextLabel: '我懂了，开始自由出牌！',
    beaconText: '👆 这就是小丑外挂',
    beaconUp: true
  },
  curse: {
    eyebrow: '新机制提示 · 错题变红/黑化',
    title: '发现「变红/黑化」的错题牌！',
    body: '答错的词会逐层变红、变紫甚至变成黑金。留在手里不打会扣点小分，但打出去并答对直接触发 <span class="tut-em">2倍~6倍</span> 超高暴击！生词也可先点 <span class="tut-em">不认识</span> 偷看或 <span class="tut-em">弃牌</span> 换掉。',
    placement: 'center',
    blocking: true,
    nextLabel: '知道了！',
    beaconText: '🔥 就是这张黑化牌！',
    beaconCurse: true
  },
  shop: {
    eyebrow: '新机制提示 · 黑市淘宝',
    title: '欢迎来到黑市！摆对位置伤害暴涨',
    body: '用过关金币买小丑牌和牌型升级卡。顶部小丑 <span class="tut-em">从左往右</span> 依次生效：记住把 <span class="tut-em">+倍率</span> 放左边，<span class="tut-em">×乘算</span> 放右边！',
    placement: 'shop-top',
    blocking: true,
    nextLabel: '开始淘宝！'
  }
};

let mode = 'idle'; // 'idle' | 'guided' | 'manual'
let activeStep = 0; // 0 | 1 | 2 | 3 | 4 | 'curse' | 'shop'
let waitingForStep4 = false;
let welcomeTimerId = null;
let stepDelayTimerId = null;
let curseCheckTimerId = null;
let resizeBound = false;

function clearTimers() {
  if (welcomeTimerId) {
    clearTimeout(welcomeTimerId);
    welcomeTimerId = null;
  }
  if (stepDelayTimerId) {
    clearTimeout(stepDelayTimerId);
    stepDelayTimerId = null;
  }
  if (curseCheckTimerId) {
    clearTimeout(curseCheckTimerId);
    curseCheckTimerId = null;
  }
}

function hasBlockingModal(ignoreShop = false) {
  const ids = ['qte-modal', 'cashout-modal', 'grimoire-modal', 'lobby-modal', 'endgame-modal', 'quickref-modal', 'tut-welcome-modal'];
  if (!ignoreShop) ids.push('shop-modal');
  for (let i = 0; i < ids.length; i++) {
    const el = document.getElementById(ids[i]);
    if (el && !el.classList.contains('hidden')) return true;
  }
  return Boolean(document.getElementById('desk-spotlight-veil') || document.getElementById('settlement-theater'));
}

function clearHighlights() {
  document.querySelectorAll('.tut-card-pulse').forEach(el => el.classList.remove('tut-card-pulse'));
  document.querySelectorAll('.tut-btn-pulse').forEach(el => el.classList.remove('tut-btn-pulse'));
  document.querySelectorAll('.tut-spotlight-lift').forEach(el => el.classList.remove('tut-spotlight-lift'));
}

function pickSuggestedComboCardUids() {
  const hand = Array.isArray(gameState.hand) ? gameState.hand : [];
  if (hand.length < 2) return hand.map(c => c.uid);

  const byPos = new Map();
  for (let i = 0; i < hand.length; i++) {
    const c = hand[i];
    const list = byPos.get(c.pos) || [];
    list.push(c.uid);
    byPos.set(c.pos, list);
    if (list.length >= 2) return list.slice(0, 2);
  }

  const bySyl = new Map();
  for (let i = 0; i < hand.length; i++) {
    const c = hand[i];
    const k = Math.min(3, c.syllables || 1);
    const list = bySyl.get(k) || [];
    list.push(c.uid);
    bySyl.set(k, list);
    if (list.length >= 2) return list.slice(0, 2);
  }

  return [hand[0].uid, hand[1].uid];
}

function pickSpotlightCardUid() {
  const hand = Array.isArray(gameState.hand) ? gameState.hand : [];
  if (!hand.length) return null;
  const cleanCard = hand.find(c => resolveCurseLevel(c) === 0);
  return (cleanCard || hand[0]).uid;
}

function findPrimaryCurseCardEl() {
  const cursedCard = (gameState.hand || []).find(c => resolveCurseLevel(c) > 0);
  if (!cursedCard) return null;
  return document.querySelector(`#hand-container [data-card-uid="${cursedCard.uid}"]`);
}

function getBeaconAnchorEl(stepKey) {
  if (stepKey === 1) {
    const uid = pickSpotlightCardUid();
    return uid ? document.querySelector(`#hand-container [data-card-uid="${uid}"]`) : null;
  }
  if (stepKey === 2) {
    const uids = pickSuggestedComboCardUids();
    return uids.length ? document.querySelector(`#hand-container [data-card-uid="${uids[0]}"]`) : null;
  }
  if (stepKey === 3) {
    return document.getElementById('btn-play-hand');
  }
  if (stepKey === 4) {
    return document.querySelector('#joker-slots [data-joker-index="0"]') || document.getElementById('joker-slots');
  }
  if (stepKey === 'curse') {
    return findPrimaryCurseCardEl();
  }
  return null;
}

function positionTargetBeacon(stepKey) {
  const beacon = document.getElementById('tut-target-beacon');
  const spec = COACH_STEPS[stepKey];
  if (!beacon || !spec || !spec.beaconText) {
    beacon?.classList.add('hidden');
    return;
  }

  const targetEl = getBeaconAnchorEl(stepKey);
  if (!targetEl) {
    beacon.classList.add('hidden');
    return;
  }

  const r = targetEl.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) {
    beacon.classList.add('hidden');
    return;
  }

  beacon.textContent = spec.beaconText;
  beacon.classList.toggle('tut-beacon-up', Boolean(spec.beaconUp));
  beacon.classList.toggle('tut-beacon-curse', Boolean(spec.beaconCurse));
  beacon.classList.remove('hidden');

  const br = beacon.getBoundingClientRect();
  const bw = br.width || 130;
  const bh = br.height || 28;
  const rawCenter = r.left + r.width / 2;
  const minCenter = Math.round(bw / 2 + 10);
  const maxCenter = Math.max(minCenter, Math.round(window.innerWidth - bw / 2 - 10));
  const cx = Math.max(minCenter, Math.min(maxCenter, Math.round(rawCenter)));

  let useUp = Boolean(spec.beaconUp);
  let topPx = useUp
    ? Math.min(window.innerHeight - bh - 12, Math.round(r.bottom + 10))
    : Math.max(10, Math.round(r.top - bh - 10));

  // Collision guard: never overlap #tut-coach-card text/buttons
  const coachCard = document.getElementById('tut-coach-card');
  if (coachCard && !coachCard.classList.contains('hidden')) {
    const cr = coachCard.getBoundingClientRect();
    const hOverlap = cx + bw / 2 > cr.left - 6 && cx - bw / 2 < cr.right + 6;
    const vOverlap = topPx + bh > cr.top - 6 && topPx < cr.bottom + 6;
    if (hOverlap && vOverlap) {
      const altTop = useUp
        ? Math.max(10, Math.round(r.top - bh - 10))
        : Math.min(window.innerHeight - bh - 12, Math.round(r.bottom + 10));
      const altVOverlap = altTop + bh > cr.top - 6 && altTop < cr.bottom + 6;
      if (!altVOverlap) {
        topPx = altTop;
        useUp = !useUp;
        beacon.classList.toggle('tut-beacon-up', useUp);
      }
    }
  }

  beacon.style.left = `${cx}px`;
  beacon.style.top = `${topPx}px`;
}

function positionCoachCard(stepKey) {
  const cardEl = document.getElementById('tut-coach-card');
  const spec = COACH_STEPS[stepKey];
  if (!cardEl || !spec) return;

  const vh = window.innerHeight;
  const headerRect = document.querySelector('header')?.getBoundingClientRect();
  const safeTop = Math.max(12, Math.round((headerRect ? headerRect.bottom : 84) + 8));
  const cardRect = cardEl.getBoundingClientRect();
  const cardH = cardRect.height || 185;

  if (spec.placement === 'shop-top') {
    cardEl.style.top = `${Math.max(12, Math.round(vh * 0.06))}px`;
    return;
  }

  if (spec.placement === 'below-jokers') {
    const jokerRect = document.getElementById('joker-slots')?.getBoundingClientRect();
    const minBelow = jokerRect && jokerRect.bottom > 0 ? Math.round(jokerRect.bottom + 42) : safeTop + 90;
    const maxTop = Math.max(safeTop, vh - cardH - 16);
    cardEl.style.top = `${Math.min(maxTop, Math.max(safeTop, minBelow))}px`;
    return;
  }

  if (spec.placement === 'above-hand') {
    const handRect = document.getElementById('hand-container')?.getBoundingClientRect();
    if (handRect && handRect.top - cardH - 36 >= safeTop) {
      cardEl.style.top = `${Math.round(handRect.top - cardH - 34)}px`;
      return;
    }
    cardEl.style.top = `${Math.min(Math.max(12, vh - cardH - 16), safeTop)}px`;
    return;
  }

  // 'center': cleanly centered above dock, avoiding both top TARGET and lower beacon/card area
  const dockRect = document.getElementById('dock-section')?.getBoundingClientRect();
  const availableBottom = dockRect && dockRect.top > safeTop ? dockRect.top - 42 : vh - 16;
  const centered = Math.round((safeTop + availableBottom - cardH) / 2);
  const clamped = Math.max(safeTop, Math.min(availableBottom - cardH, centered));
  cardEl.style.top = `${Math.max(12, Math.min(vh - cardH - 12, clamped))}px`;
}

function applyStepSpotlight(stepKey) {
  clearHighlights();
  if (stepKey === 1) {
    const uid = pickSpotlightCardUid();
    if (uid) {
      const cardEl = document.querySelector(`#hand-container [data-card-uid="${uid}"]`);
      if (cardEl) {
        cardEl.classList.add('tut-card-pulse', 'tut-spotlight-lift');
      }
    }
  } else if (stepKey === 2) {
    const uids = pickSuggestedComboCardUids();
    uids.forEach(uid => {
      const cardEl = document.querySelector(`#hand-container [data-card-uid="${uid}"]`);
      if (cardEl) {
        cardEl.classList.add('tut-card-pulse', 'tut-spotlight-lift');
      }
    });
    document.getElementById('dock-section')?.classList.add('tut-spotlight-lift');
  } else if (stepKey === 3) {
    const playBtn = document.getElementById('btn-play-hand');
    if (playBtn) playBtn.classList.add('tut-btn-pulse');
    document.getElementById('hand-container')?.classList.add('tut-spotlight-lift');
    document.getElementById('dock-section')?.classList.add('tut-spotlight-lift');
    document.getElementById('target-bar-row')?.classList.add('tut-spotlight-lift', 'tut-btn-pulse');
  } else if (stepKey === 4) {
    const firstJoker = document.querySelector('#joker-slots [data-joker-index="0"]');
    if (firstJoker) {
      firstJoker.classList.add('tut-card-pulse', 'tut-spotlight-lift');
    } else {
      document.getElementById('joker-slots')?.classList.add('tut-btn-pulse', 'tut-spotlight-lift');
    }
  } else if (stepKey === 'curse') {
    const cursedEl = findPrimaryCurseCardEl();
    if (cursedEl) {
      cursedEl.classList.add('tut-card-pulse', 'tut-spotlight-lift');
    }
    document.getElementById('btn-hint-word')?.classList.add('tut-btn-pulse');
    document.getElementById('btn-discard-hand')?.classList.add('tut-btn-pulse');
    document.getElementById('dock-section')?.classList.add('tut-spotlight-lift');
  } else if (stepKey === 'shop') {
    document.getElementById('shop-grid')?.classList.add('tut-btn-pulse');
  }
}

function bindResizeSync() {
  if (resizeBound || typeof window === 'undefined') return;
  resizeBound = true;
  window.addEventListener('resize', () => {
    if (activeStep) {
      positionCoachCard(activeStep);
      positionTargetBeacon(activeStep);
    }
  }, { passive: true });
}

function hideCoachOverlayOnly() {
  activeStep = 0;
  clearHighlights();
  document.getElementById('tut-coach-veil')?.classList.add('hidden');
  document.getElementById('tut-coach-card')?.classList.add('hidden');
  document.getElementById('tut-target-beacon')?.classList.add('hidden');
}

function showCoachStep(stepKey) {
  const veil = document.getElementById('tut-coach-veil');
  const card = document.getElementById('tut-coach-card');
  const spec = COACH_STEPS[stepKey];
  if (!veil || !card || !spec) return;

  bindResizeSync();
  activeStep = stepKey;

  const canSkipTop = stepKey === 1 || stepKey === 2 || stepKey === 3;
  const skipTopHtml = canSkipTop
    ? `<button type="button" id="tut-coach-skip-btn" class="tut-coach-skip-link">跳过引导</button>`
    : '';

  let footerHtml = '';
  if (spec.nextLabel) {
    footerHtml = `<div class="tut-coach-footer"><button type="button" id="tut-coach-next-btn" class="tut-coach-btn-next">${spec.nextLabel}</button></div>`;
  } else if (spec.actionHint) {
    const extraContinue = stepKey === 2 && gameState.selectedIds.length > 0
      ? `<button type="button" id="tut-coach-next-btn" class="tut-coach-btn-next">继续 ➔</button>`
      : '';
    footerHtml = extraContinue
      ? `<div class="tut-coach-footer"><div class="tut-coach-action-hint">${spec.actionHint}</div>${extraContinue}</div>`
      : `<div class="tut-coach-footer"><div class="tut-coach-action-hint">${spec.actionHint}</div></div>`;
  }

  card.innerHTML = `
    <div class="tut-coach-top-row">
      <span class="tut-coach-eyebrow">${spec.eyebrow}</span>
      ${skipTopHtml}
    </div>
    <h3 class="tut-coach-title">${spec.title}</h3>
    <p class="tut-coach-body">${spec.body}</p>
    ${footerHtml}
  `;

  veil.classList.toggle('tut-veil-blocking', Boolean(spec.blocking));
  veil.classList.remove('hidden');
  card.classList.remove('hidden');

  applyStepSpotlight(stepKey);
  positionCoachCard(stepKey);
  positionTargetBeacon(stepKey);

  const nextBtn = document.getElementById('tut-coach-next-btn');
  if (nextBtn) {
    nextBtn.onclick = (e) => {
      e.stopPropagation();
      if (stepKey === 1) {
        if (gameState.selectedIds.length > 0) {
          showCoachStep(3);
        } else {
          showCoachStep(2);
        }
      } else if (stepKey === 2) {
        showCoachStep(3);
      } else if (stepKey === 4) {
        hideCoachOverlayOnly();
        setTutorialCompleted(true, { markEventsToo: false });
        scheduleCurseTipCheck(120);
      } else if (stepKey === 'curse') {
        markCurseTipSeen();
        hideCoachOverlayOnly();
      } else if (stepKey === 'shop') {
        markShopTipSeen();
        hideCoachOverlayOnly();
      }
    };
  }

  const skipBtn = document.getElementById('tut-coach-skip-btn');
  if (skipBtn) {
    skipBtn.onclick = (e) => {
      e.stopPropagation();
      dismissTutorial(true);
    };
  }
}

export function dismissTutorial(markDone = true) {
  clearTimers();
  mode = 'idle';
  waitingForStep4 = false;
  hideCoachOverlayOnly();
  document.getElementById('tut-welcome-modal')?.classList.add('hidden');
  if (markDone) {
    setTutorialCompleted(true, { markEventsToo: true });
  }
}

export function armAutoTutorialIfNeeded() {
  if (typeof window === 'undefined') return;
  if (isTutorialCompleted() || mode !== 'idle') return;
  clearTimers();
  welcomeTimerId = setTimeout(() => {
    welcomeTimerId = null;
    if (isTutorialCompleted() || mode !== 'idle' || hasBlockingModal()) return;
    document.getElementById('tut-welcome-modal')?.classList.remove('hidden');
  }, 260);
}

export function handleWelcomeStart() {
  clearTimers();
  document.getElementById('tut-welcome-modal')?.classList.add('hidden');
  mode = 'guided';
  waitingForStep4 = true;
  setTutorialCompleted(true, { markEventsToo: false });
  showCoachStep(1);
}

export function handleWelcomeSkip() {
  dismissTutorial(true);
}

export function startManualTutorial() {
  clearTimers();
  document.getElementById('tut-welcome-modal')?.classList.add('hidden');
  resetTutorialEventTips();
  mode = 'manual';

  const shopModal = document.getElementById('shop-modal');
  if (shopModal && !shopModal.classList.contains('hidden')) {
    waitingForStep4 = false;
    showCoachStep('shop');
    return;
  }

  waitingForStep4 = true;
  showCoachStep(1);
}

export function maybeTriggerCurseEventTip() {
  if (isCurseTipSeen()) return false;
  if (activeStep || waitingForStep4 || hasBlockingModal()) return false;
  const cardDom = findPrimaryCurseCardEl();
  if (!cardDom) return false;

  showCoachStep('curse');
  return true;
}

export function scheduleCurseTipCheck(delayMs = 420) {
  if (curseCheckTimerId) {
    clearTimeout(curseCheckTimerId);
    curseCheckTimerId = null;
  }
  if (isCurseTipSeen() || activeStep || waitingForStep4 || hasBlockingModal()) return;
  const hasCursed = (gameState.hand || []).some(c => resolveCurseLevel(c) > 0);
  if (!hasCursed) return;

  curseCheckTimerId = setTimeout(() => {
    curseCheckTimerId = null;
    maybeTriggerCurseEventTip();
  }, delayMs);
}

export function notifyTutorialCardToggle(selectedCount) {
  if (activeStep === 2 && selectedCount > 0) {
    showCoachStep(3);
  } else if (activeStep === 3 && selectedCount === 0) {
    showCoachStep(2);
  } else if (activeStep === 3 && selectedCount > 0) {
    positionTargetBeacon(3);
  }
}

export function notifyTutorialAction(actionName) {
  if (actionName === 'lobby' || actionName === 'grimoire') {
    if (activeStep && activeStep !== 'shop') {
      hideCoachOverlayOnly();
    }
  }
}

export function notifyTutorialPlayHand() {
  clearTimers();
  hideCoachOverlayOnly();
}

export function notifyTutorialSettlementStart() {
  clearTimers();
  hideCoachOverlayOnly();
}

export function notifyTutorialHandSettled(blindCleared) {
  if (stepDelayTimerId) {
    clearTimeout(stepDelayTimerId);
    stepDelayTimerId = null;
  }
  if (!blindCleared && waitingForStep4) {
    waitingForStep4 = false;
    stepDelayTimerId = setTimeout(() => {
      stepDelayTimerId = null;
      if (!hasBlockingModal()) {
        showCoachStep(4);
      }
    }, 320);
    return;
  }
  if (blindCleared) {
    waitingForStep4 = false;
    return;
  }
  scheduleCurseTipCheck(360);
}

export function notifyTutorialShopOpened() {
  if (!isShopTipSeen()) {
    showCoachStep('shop');
  }
}

export function notifyTutorialShopAction() {
  if (activeStep === 'shop') {
    markShopTipSeen();
    hideCoachOverlayOnly();
  }
}

export function syncTutorialHighlightsAfterRender() {
  if (!activeStep) {
    scheduleCurseTipCheck(440);
    return;
  }
  if (activeStep === 'shop') {
    const shopOpen = !document.getElementById('shop-modal')?.classList.contains('hidden');
    if (!shopOpen) {
      hideCoachOverlayOnly();
      return;
    }
  } else if (hasBlockingModal()) {
    hideCoachOverlayOnly();
    return;
  }
  applyStepSpotlight(activeStep);
  positionCoachCard(activeStep);
  positionTargetBeacon(activeStep);
}
