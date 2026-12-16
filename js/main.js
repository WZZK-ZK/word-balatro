/**
 * Main Application Entry & Flow Orchestrator (QTE, Shop, Lobby, Grimoire, Settlement).
 */

import { BLIND_STAGES, CURSE_TIERS } from './data/catalog.js';
import { PRESET_DECKS, parseCustomWords } from './data/decks.js';
import {
  initAudio,
  playCardDeselectSound,
  playCardSelectSound,
  playCashoutTick,
  playCoinCascade,
  playDealShuffleSound,
  playErrorBuzz,
  playQteComboHit,
  playQteHeartbeat,
  playScoreExplosion,
  playShopPurchaseClink,
  playShopRefreshFlip,
  playTone,
  setBgmMode
} from './engine/audio.js';
import {
  buildSettlementPlan,
  computeSwiftCritBonus,
  evaluateSelectedCombo
} from './engine/scoring.js';
import { resolveCurseLevel } from './engine/srs.js';
import {
  applyConsumableEffect,
  applyPlanetCard,
  applyScoreToRun,
  commitBountyLedgerGrowth,
  drawToFullHand,
  gameState,
  generateShopItems,
  getSelectedCardsOrdered,
  getTargetScoreForBlind,
  initSettingsFromSave,
  markRunCleared,
  moveJokerSlot,
  recordQteOutcome,
  resetCurrentDeckProgress,
  setDifficulty,
  shuffleArray,
  startBlind,
  startBountyRelicDemo,
  startNewGame,
  toggleBgmSetting,
  toggleSoundSetting
} from './engine/state.js';
import {
  cleanupActiveSettlement,
  clearSelectionSynergyArc,
  initFxCanvas,
  runSettlementSequence,
  showToast,
  spawnBurst,
  spawnFlyingCoins,
  triggerHaptic
} from './ui/fx.js';
import {
  getTierLabel,
  renderAll,
  renderGrimoire,
  renderHand,
  renderPresetDecksGrid,
  renderShopGrid,
  setGrimoireState,
  updateComboPreview
} from './ui/render.js';
import { hideTooltip } from './ui/tooltip.js';
import {
  armAutoTutorialIfNeeded,
  handleWelcomeSkip,
  handleWelcomeStart,
  maybeTriggerCurseEventTip,
  notifyTutorialAction,
  notifyTutorialCardToggle,
  notifyTutorialHandSettled,
  notifyTutorialPlayHand,
  notifyTutorialSettlementStart,
  notifyTutorialShopAction,
  notifyTutorialShopOpened,
  startManualTutorial,
  syncTutorialHighlightsAfterRender
} from './ui/tutorial.js';

let qteContext = null;
let qteRafId = null;
let qteTransitionTimer = null;
let cashoutTimers = [];
let isSettling = false;
let isDiscarding = false;
let blindClearedStage = -1;

function clearCashoutTimers() {
  cashoutTimers.forEach(id => clearTimeout(id));
  cashoutTimers = [];
}

function syncIdleBgmMode() {
  const hasNemesis = gameState.hand.some(c => resolveCurseLevel(c) >= 3);
  setBgmMode(hasNemesis ? 'nemesis' : 'idle');
}

const uiHandlers = {
  onDifficultyChange: handleChangeDifficulty,
  onSellJoker: handleSellJoker,
  onReorderJoker: handleReorderJoker,
  onUseConsumable: handleUseConsumable,
  onToggleCard: handleToggleSelectCard
};

function clearQteTimers() {
  if (qteRafId) {
    cancelAnimationFrame(qteRafId);
    qteRafId = null;
  }
  if (qteTransitionTimer) {
    clearTimeout(qteTransitionTimer);
    qteTransitionTimer = null;
  }
}

async function bootOrSwitchDeck(deckId, showWelcomeToast = false) {
  clearQteTimers();
  clearCashoutTimers();
  cleanupActiveSettlement();
  document.getElementById('cashout-modal')?.classList.add('hidden');
  qteContext = null;
  isSettling = false;
  blindClearedStage = -1;
  hideTooltip();
  const { deckMeta, usedFallback } = await startNewGame(deckId);
  renderAll(uiHandlers);
  syncIdleBgmMode();
  armAutoTutorialIfNeeded();
  if (showWelcomeToast) {
    const isCuratedSubset = gameState.fullDeck.length > gameState.masterDeck.length;
    showToast(
      usedFallback
        ? `📚 已切换【${deckMeta.name}】（离线回退词表）`
        : isCuratedSubset
          ? `📚 已从【${deckMeta.name}】(${gameState.fullDeck.length} 词) 精选 ${gameState.masterDeck.length} 词组成当前局牌组`
          : `📚 已加载【${deckMeta.name}】(${gameState.masterDeck.length} 词)`,
      '#00f3ff'
    );
  }
}

function handleChangeDifficulty(val) {
  setDifficulty(val);
  renderAll(uiHandlers);
  const labels = { casual: '轻松入门', normal: '霓虹牌手', hard: '地狱词王' };
  showToast(`已切换难度：${labels[val] || val}`);
}

function handleToggleSelectCard(uid) {
  if (isSettling || isDiscarding) return;
  initAudio();
  gameState.lastSettlementSummary = null;
  const idx = gameState.selectedIds.indexOf(uid);
  if (idx >= 0) {
    gameState.selectedIds.splice(idx, 1);
    playCardDeselectSound();
  } else {
    if (gameState.selectedIds.length >= 5) {
      showToast('每次最多选择 5 张词牌！', '#ff007f');
      return;
    }
    gameState.selectedIds.push(uid);
    playCardSelectSound(gameState.selectedIds.length);
    triggerHaptic(8);
  }
  renderHand(handleToggleSelectCard);
  updateComboPreview();
  notifyTutorialCardToggle(gameState.selectedIds.length);
}

function handleSellJoker(index) {
  const joker = gameState.jokers[index];
  if (!joker) return;
  const refund = Math.max(1, Math.floor(joker.cost / 2));
  gameState.coins += refund;
  gameState.jokers.splice(index, 1);
  playTone(660, 'sine', 0.12, 0.18);
  showToast(`已出售【${joker.name}】，获得 +$${refund}`, '#ffd700');
  renderAll(uiHandlers);
}

function handleReorderJoker(fromIndex, toIndex) {
  if (moveJokerSlot(fromIndex, toIndex)) {
    playCardSelectSound(2);
    renderAll(uiHandlers);
  }
}

function handleUseConsumable(index) {
  const res = applyConsumableEffect(index);
  if (!res.ok) {
    showToast(res.message, res.color || '#00f3ff');
    return;
  }
  if (res.kind === 'upgrade' || res.kind === 'coating') {
    spawnBurst(res.color || '#00ff9d', 22, true);
    playScoreExplosion(false);
  } else if (res.kind === 'shift_pos' || res.kind === 'corrupt') {
    spawnBurst(res.color || '#c084fc', 20, true);
    playTone(res.kind === 'corrupt' ? 196 : 659.25, 'triangle', 0.18, 0.2);
    syncIdleBgmMode();
  } else {
    playTone(520, 'sine', 0.14, 0.18);
  }
  showToast(res.message, res.color);
  renderAll(uiHandlers);
}

function discardSelected() {
  if (isSettling || isDiscarding) return;
  if (gameState.selectedIds.length === 0 || gameState.discardsLeft <= 0) return;
  hideTooltip();
  notifyTutorialAction('discard');

  const selIds = [...gameState.selectedIds];
  const selSet = new Set(selIds);
  const selEls = selIds
    .map(uid => document.querySelector(`[data-card-uid="${uid}"]`))
    .filter(Boolean);

  const commitDiscard = () => {
    isDiscarding = false;
    gameState.lastSettlementSummary = null;
    gameState.hand = gameState.hand.filter(c => !selSet.has(c.uid));
    gameState.selectedIds = [];
    gameState.discardsLeft -= 1;
    drawToFullHand();
    renderAll(uiHandlers);
    syncIdleBgmMode();
    maybeTriggerCurseEventTip();
  };

  playDealShuffleSound();
  if (selEls.length > 0) {
    isDiscarding = true;
    selEls.forEach((el, idx) => {
      el.style.setProperty('--discard-delay', `${idx * 28}ms`);
      el.classList.add('card-discard-fling');
    });
    const waitMs = 220 + Math.max(0, selEls.length - 1) * 24;
    setTimeout(commitDiscard, waitMs);
  } else {
    commitDiscard();
  }
}

function peekSelectedMeaning() {
  notifyTutorialAction('hint');
  const selectedCards = getSelectedCardsOrdered();
  if (selectedCards.length === 0) return;
  const summary = selectedCards.map(c => `${c.word}: ${c.meaning}`).join(' ｜ ');
  showToast(`💡 ${summary}`, '#ffd700');
}

function sortHandByTier() {
  gameState.hand.sort((a, b) => b.tier - a.tier || a.word.localeCompare(b.word));
  renderHand(handleToggleSelectCard);
  updateComboPreview();
  notifyTutorialCardToggle(gameState.selectedIds.length);
}

function sortHandByAlpha() {
  gameState.hand.sort((a, b) => a.word.localeCompare(b.word));
  renderHand(handleToggleSelectCard);
  updateComboPreview();
  notifyTutorialCardToggle(gameState.selectedIds.length);
}

// ============================================================================
// FEVER QTE COMBAT FLOW
// ============================================================================
function initiatePlayHand() {
  if (qteContext || isSettling || isDiscarding) return;
  const selectedCards = getSelectedCardsOrdered();
  if (selectedCards.length === 0 || gameState.handsLeft <= 0) return;

  initAudio();
  clearQteTimers();
  clearSelectionSynergyArc();
  hideTooltip();
  notifyTutorialPlayHand();
  setBgmMode('qte');
  gameState.handsLeft -= 1;

  const combo = evaluateSelectedCombo(selectedCards, gameState);

  qteContext = {
    playedCards: selectedCards,
    currentIndex: 0,
    liveMult: combo.mult,
    correctCount: 0,
    cardResults: [],
    questionStartTime: 0,
    durationMs: 6500,
    critWindowSec: 3.2,
    locked: false
  };

  document.getElementById('qte-modal').classList.remove('hidden');
  renderNextQteQuestion();
}

function renderNextQteQuestion() {
  if (!qteContext) return;
  if (qteContext.currentIndex >= qteContext.playedCards.length) {
    finalizePlayedHand();
    return;
  }

  qteContext.locked = false;
  const card = qteContext.playedCards[qteContext.currentIndex];
  const total = qteContext.playedCards.length;
  const blind = BLIND_STAGES[gameState.blindIndex] || BLIND_STAGES[0];
  const isBossSpeed = blind.stage === 6;
  const isLongSentenceOrSpell = card.tier >= 4;
  const speedFactor = isBossSpeed ? 0.8 : 1.0;

  qteContext.durationMs = (isLongSentenceOrSpell ? 10500 : 6500) * speedFactor;
  qteContext.critWindowSec = +((isLongSentenceOrSpell ? 5.5 : 3.2) * speedFactor).toFixed(1);

  const hasSwiftJoker = gameState.jokers.some(j => j.id === 'j_swift');
  const critBonus = computeSwiftCritBonus(blind.stage, hasSwiftJoker);

  document.getElementById('qte-progress-text').textContent = `${qteContext.currentIndex + 1} / ${total}`;
  document.getElementById('qte-live-mult').textContent = `×${qteContext.liveMult.toFixed(1)}`;
  document.getElementById('qte-crit-hint').textContent = isBossSpeed
    ? `⚡ BOSS 双倍暴击：前 ${qteContext.critWindowSec}s 答对 +${critBonus}x`
    : `⚡ 前 ${qteContext.critWindowSec}s 内答对触发 SWIFT CRIT (+${critBonus}x)`;
  const curseLvl = resolveCurseLevel(card);
  const curseTagText = curseLvl > 0 ? ` · ${CURSE_TIERS[curseLvl].icon}${CURSE_TIERS[curseLvl].shortName}` : '';
  document.getElementById('qte-pos-tag').textContent = `${card.pos} / ${card.syllables} syllables${curseTagText}`;

  const feedbackEl = document.getElementById('qte-feedback-overlay');
  feedbackEl.classList.add('hidden');

  const wordDisplay = document.getElementById('qte-word-display');
  const phoneticDisplay = document.getElementById('qte-phonetic-display');
  const sentenceEl = document.getElementById('qte-context-sentence');
  const optionsGrid = document.getElementById('qte-options-grid');
  const spellingBox = document.getElementById('qte-spelling-box');

  if (card.tier === 5) {
    document.getElementById('qte-tier-badge').textContent = '👑 Lv.5 宗师 · 拼写考验';
    wordDisplay.textContent = card.meaning;
    phoneticDisplay.textContent = `${card.phonetic} (${card.word[0]}___${card.word.slice(-1)})`;
    sentenceEl.classList.remove('hidden');
    sentenceEl.textContent = card.sentence;
    optionsGrid.classList.add('hidden');
    spellingBox.classList.remove('hidden');
    const input = document.getElementById('qte-spelling-input');
    input.value = '';
    setTimeout(() => input.focus(), 60);
  } else if (card.tier === 4) {
    document.getElementById('qte-tier-badge').textContent = '🔥 Lv.4 语境 · 长句完形';
    wordDisplay.textContent = '语境选词填空';
    phoneticDisplay.textContent = `释义提示：${card.meaning}`;
    sentenceEl.classList.remove('hidden');
    sentenceEl.textContent = card.sentence;
    optionsGrid.classList.remove('hidden');
    spellingBox.classList.add('hidden');

    const poolWords = gameState.masterDeck.filter(w => w.word !== card.word).map(w => w.word);
    const otherWords = shuffleArray(poolWords).slice(0, 3);
    const choices = shuffleArray([card.word, ...otherWords]);
    renderQteChoiceButtons(choices, card.word, true);
  } else {
    document.getElementById('qte-tier-badge').textContent = `${getTierLabel(card.tier)} · 词义速判`;
    wordDisplay.textContent = card.word;
    phoneticDisplay.textContent = card.phonetic;
    sentenceEl.classList.add('hidden');
    optionsGrid.classList.remove('hidden');
    spellingBox.classList.add('hidden');

    const choices = shuffleArray([card.meaning, ...card.distractors.slice(0, 3)]);
    renderQteChoiceButtons(choices, card.meaning, false);
  }

  startQteTimer();
}

function renderQteChoiceButtons(choices, correctAnswer, isEnglishOption) {
  const grid = document.getElementById('qte-options-grid');
  grid.innerHTML = '';
  choices.forEach((optText, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.optValue = optText;
    btn.className = 'p-3 sm:p-3.5 rounded-2xl bg-[#150b30] hover:bg-cyan-950/80 border border-purple-400/40 hover:border-cyan-400 text-left transition flex items-center gap-2.5 active:scale-95';
    btn.onclick = () => handleQteAnswer(optText === correctAnswer, btn, correctAnswer, false);
    btn.innerHTML = `
      <span class="w-6 h-6 rounded-lg bg-purple-500/25 text-purple-200 font-mono-num text-xs font-black flex items-center justify-center shrink-0">${['A', 'B', 'C', 'D'][idx]}</span>
      <span class="${isEnglishOption ? 'font-mono-num text-base font-extrabold text-cyan-200' : 'text-sm font-bold text-slate-100'}">${optText}</span>
    `;
    grid.appendChild(btn);
  });
}

function startQteTimer() {
  clearQteTimers();
  qteContext.questionStartTime = performance.now();
  const bar = document.getElementById('qte-timer-bar');
  let lastHeartbeatAt = 0;

  function tick(now) {
    if (!qteContext || qteContext.locked) return;
    const elapsed = now - qteContext.questionStartTime;
    const remainingMs = Math.max(0, qteContext.durationMs - elapsed);
    const pct = Math.max(0, (remainingMs / qteContext.durationMs) * 100);
    bar.style.width = `${pct}%`;
    if (remainingMs > 0 && remainingMs < 1500 && now - lastHeartbeatAt >= 480) {
      lastHeartbeatAt = now;
      playQteHeartbeat();
    }
    if (pct > 0) {
      qteRafId = requestAnimationFrame(tick);
    } else {
      handleQteAnswer(false, null, null, true);
    }
  }
  qteRafId = requestAnimationFrame(tick);
}

function handleQteAnswer(isCorrect, clickedBtn, correctAnswer, isTimeout = false) {
  if (!qteContext || qteContext.locked) return;
  qteContext.locked = true;
  clearQteTimers();

  const card = qteContext.playedCards[qteContext.currentIndex];
  const preAnswerTier = card.tier;
  const elapsedSec = (performance.now() - qteContext.questionStartTime) / 1000;
  const feedbackEl = document.getElementById('qte-feedback-overlay');
  feedbackEl.classList.remove('hidden');

  const srsResult = recordQteOutcome(card, isCorrect);
  const blind = BLIND_STAGES[gameState.blindIndex] || BLIND_STAGES[0];
  const hasSwiftJoker = gameState.jokers.some(j => j.id === 'j_swift');

  if (isCorrect) {
    qteContext.correctCount += 1;
    const isSwift = elapsedSec <= qteContext.critWindowSec;
    const baseSwiftCrit = isSwift ? (blind.stage === 6 ? 0.6 : 0.3) : 0;
    const swiftJokerGain = (isSwift && hasSwiftJoker) ? (blind.stage === 6 ? 1.8 : 0.9) : 0;
    const additiveStep = +(0.2 + baseSwiftCrit + swiftJokerGain + (preAnswerTier === 5 ? 1.2 : 0)).toFixed(1);

    qteContext.liveMult = +(qteContext.liveMult + additiveStep).toFixed(1);
    if (srsResult.curseBroken && srsResult.bountyMultBonus > 0) {
      qteContext.liveMult = +(qteContext.liveMult * srsResult.bountyMultBonus).toFixed(1);
    }
    document.getElementById('qte-live-mult').textContent = `×${qteContext.liveMult.toFixed(1)}`;

    qteContext.cardResults.push({
      card,
      preAnswerTier,
      isCorrect: true,
      isSwift,
      baseSwiftCrit,
      swiftJokerGain,
      preCurseLevel: srsResult.preCurseLevel,
      bountyBroken: srsResult.bountyBroken,
      bountyMultBonus: srsResult.bountyMultBonus
    });

    playQteComboHit(qteContext.correctCount, isSwift);
    if (clickedBtn) {
      const r = clickedBtn.getBoundingClientRect();
      spawnBurst(isSwift ? '#ffd700' : '#00ff9d', isSwift ? 22 : 14, isSwift, r.left + r.width / 2, r.top + r.height / 2, { streak: true, speedScale: 1.05 });
    } else {
      spawnBurst(isSwift ? '#ffd700' : '#00ff9d', isSwift ? 20 : 12, isSwift);
    }
    const qteBox = document.getElementById('qte-card-box');
    if (qteBox) {
      qteBox.classList.remove('qte-card-kick');
      void qteBox.offsetWidth;
      qteBox.classList.add('qte-card-kick');
    }
    const progressMsg = srsResult.graduated
      ? '🎓 精通毕业！后续将随机定级巩固'
      : srsResult.leveledUp
        ? `升至 ${getTierLabel(srsResult.newTier)}`
        : srsResult.isMastered
          ? '✦已毕业巩固'
          : srsResult.newTier >= 5
            ? 'Lv.5 宗师'
            : `熟练度 ${srsResult.xp}/${srsResult.xpNeeded}`;
    const curseMsg = srsResult.curseBroken
      ? (srsResult.fullyCleansed
        ? ` · ✨ ${srsResult.preCurseLevel}层诅咒洗白(×${srsResult.bountyMultBonus})`
        : ` · 💥 破${srsResult.preCurseLevel}层诅咒(×${srsResult.bountyMultBonus} · 剩${srsResult.curseLevel}层)`)
      : '';

    feedbackEl.className = 'mt-3 rounded-xl p-2.5 text-center text-xs sm:text-sm font-black border border-emerald-400 bg-emerald-950/80 text-emerald-200';
    feedbackEl.innerHTML = `${isSwift ? '⚡ SWIFT CRIT 极速暴击！' : '✅ 回答正确！'} +${additiveStep.toFixed(1)}x · ${progressMsg}${curseMsg}`;

    qteTransitionTimer = setTimeout(() => {
      advanceQteNext();
    }, 420);
  } else {
    qteContext.cardResults.push({
      card,
      preAnswerTier,
      isCorrect: false,
      isSwift: false,
      bountyBroken: false,
      bountyMultBonus: 0
    });

    if (clickedBtn) clickedBtn.classList.add('!border-pink-500', '!bg-pink-950/90');
    if (correctAnswer) {
      document.querySelectorAll('#qte-options-grid button').forEach(b => {
        if (b.dataset.optValue === correctAnswer) {
          b.classList.add('!border-emerald-400', '!bg-emerald-950/85');
        }
      });
    }
    playErrorBuzz();

    feedbackEl.className = 'mt-3 rounded-2xl p-3.5 text-left text-xs sm:text-sm font-bold border-2 border-pink-500/80 bg-[#1a0818] text-pink-100 shadow-lg';
    feedbackEl.innerHTML = `
      <div class="flex items-center justify-between gap-2 mb-1">
        <span class="text-pink-400 font-black">${isTimeout ? '⏰ 思考超时' : '❌ 记混啦'} · 已加入错题悬赏本：</span>
        <span class="text-[11px] font-mono-num text-slate-400">${card.phonetic}</span>
      </div>
      <div class="text-base sm:text-lg font-black text-amber-300 mb-1">${card.word} — ${card.meaning}</div>
      ${card.mnemonic ? `<div class="text-xs text-cyan-300/90 mb-1.5">💡 助记：${card.mnemonic}</div>` : ''}
      <div class="text-xs text-slate-200 bg-black/40 rounded-xl p-2.5 border border-white/10 leading-relaxed font-normal mb-3">
        📖 ${card.sentence}
      </div>
      <button type="button" id="btn-qte-next" class="w-full py-2.5 sm:py-3 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 text-slate-950 font-black text-xs sm:text-sm tracking-wider shadow-[0_0_16px_rgba(0,243,255,0.4)] hover:brightness-110 active:scale-95 transition">
        记住了，进入下一题 ➔
      </button>
    `;
    feedbackEl.querySelector('#btn-qte-next').onclick = advanceQteNext;
  }
}

function advanceQteNext() {
  if (!qteContext) return;
  clearQteTimers();
  qteContext.currentIndex += 1;
  renderNextQteQuestion();
}

function submitSpellingAnswer() {
  if (!qteContext || qteContext.locked) return;
  const card = qteContext.playedCards[qteContext.currentIndex];
  const val = document.getElementById('qte-spelling-input').value.trim().toLowerCase();
  handleQteAnswer(val === card.word.toLowerCase(), null, card.word, false);
}

function finalizePlayedHand() {
  document.getElementById('qte-modal').classList.add('hidden');
  if (!qteContext || isSettling) return;

  isSettling = true;
  const preScore = gameState.score;
  const targetVal = getTargetScoreForBlind();
  const playedUids = qteContext.playedCards.map(c => c.uid);
  const playedSet = new Set(playedUids);
  const heldCards = gameState.hand.filter(c => !playedSet.has(c.uid));

  const plan = buildSettlementPlan({
    cardResults: qteContext.cardResults,
    heldCards,
    blindIndex: gameState.blindIndex,
    jokers: gameState.jokers,
    preScore,
    targetScore: targetVal,
    runBrokenBountyWords: gameState.runBrokenBountyWords,
    comboLevels: gameState.comboLevels,
    recentAnswers: gameState.recentAnswers
  });
  qteContext = null;

  // Apply score, relic growth & summary strictly once per played hand
  applyScoreToRun(plan.totalScore);
  commitBountyLedgerGrowth(plan.newlyBrokenWords);
  gameState.lastSettlementSummary = {
    formulaText: plan.formulaText,
    topSources: plan.topSources,
    finalChips: plan.finalChips,
    finalMult: plan.finalMult,
    accuracyMult: plan.accuracyMult,
    accuracyRate: plan.accuracyRate,
    accuracySampleCount: plan.accuracySampleCount,
    accuracyTier: plan.accuracyTier
  };

  const blindMeta = BLIND_STAGES[gameState.blindIndex] || BLIND_STAGES[0];
  notifyTutorialSettlementStart();
  runSettlementSequence(plan, {
    playedUids,
    preScore,
    targetScore: targetVal,
    isBossBlind: Boolean(blindMeta.bossRule),
    onComplete: () => {
      isSettling = false;
      const playedSet = new Set(playedUids);
      gameState.hand = gameState.hand.filter(c => !playedSet.has(c.uid));
      gameState.selectedIds = [];
      drawToFullHand();
      renderAll(uiHandlers);
      syncIdleBgmMode();

      const cleared = gameState.score >= targetVal;
      notifyTutorialHandSettled(cleared);
      if (cleared) {
        setTimeout(() => handleBlindCleared(), 260);
      } else if (gameState.handsLeft <= 0) {
        setTimeout(() => triggerGameOver('手牌次数耗尽，未能达到本关目标分！'), 260);
      }
    }
  });
}

// ============================================================================
// SHOP, GRIMOIRE, LOBBY & ENDGAME FLOWS
// ============================================================================
function handleBlindCleared() {
  if (blindClearedStage === gameState.blindIndex) return;
  blindClearedStage = gameState.blindIndex;
  const blind = BLIND_STAGES[gameState.blindIndex] || BLIND_STAGES[0];
  const handBonus = gameState.handsLeft * 1;
  const totalGain = blind.reward + handBonus;
  gameState.coins += totalGain;
  const coinsEl = document.getElementById('coins-count');
  if (coinsEl) coinsEl.textContent = `$${gameState.coins}`;

  // Wait briefly after score bomb before opening Cashout
  const isFinalStage = gameState.blindIndex >= BLIND_STAGES.length - 1;
  openCashoutModal({ blind, handBonus, totalGain, isFinalStage });
}

function openCashoutModal({ blind, handBonus, totalGain, isFinalStage }) {
  hideTooltip();
  clearCashoutTimers();
  const modal = document.getElementById('cashout-modal');
  const stageBadge = document.getElementById('cashout-stage-badge');
  const scoreLine = document.getElementById('cashout-score-line');
  const rowsEl = document.getElementById('cashout-rows');
  const totalGainEl = document.getElementById('cashout-total-gain');
  const collectBtn = document.getElementById('btn-cashout-collect');

  if (!modal || !rowsEl || !totalGainEl || !collectBtn) {
    if (isFinalStage) {
      markRunCleared();
      triggerVictory();
    } else {
      openShop();
    }
    return;
  }

  const targetVal = getTargetScoreForBlind();
  if (stageBadge) stageBadge.textContent = `STAGE CLEAR · ${blind.name}`;
  if (scoreLine) scoreLine.textContent = `${gameState.score.toLocaleString()} / ${targetVal.toLocaleString()} 分`;
  rowsEl.innerHTML = '';
  totalGainEl.textContent = '+$0';
  collectBtn.textContent = isFinalStage ? '👑 查看通关战绩 ➔' : '💰 领赏并进入霓虹黑市 ➔';

  const entries = [
    {
      label: `🏆 盲注击破赏金 (${blind.name})`,
      amount: blind.reward,
      colorClass: 'text-amber-300'
    },
    {
      label: `🃏 剩余出牌利息 (${gameState.handsLeft} 手 × $1)`,
      amount: handBonus,
      colorClass: handBonus > 0 ? 'text-cyan-300' : 'text-slate-400'
    }
  ];

  let revealedAll = false;
  let collected = false;
  let runningTotal = 0;

  const pulseGain = () => {
    totalGainEl.classList.remove('cashout-gain-pop');
    void totalGainEl.offsetWidth;
    totalGainEl.classList.add('cashout-gain-pop');
  };

  const makeRowEl = (entry) => {
    const row = document.createElement('div');
    row.className = 'flex items-center justify-between bg-white/[0.045] rounded-xl px-3 py-2 text-xs sm:text-sm font-bold';
    row.innerHTML = `
      <span class="text-slate-200">${entry.label}</span>
      <span class="font-mono-num font-black text-sm sm:text-base ${entry.colorClass}">+$${entry.amount}</span>
    `;
    return row;
  };

  const appendRow = (entry, idx) => {
    rowsEl.appendChild(makeRowEl(entry));
    runningTotal += entry.amount;
    totalGainEl.textContent = `+$${runningTotal}`;
    pulseGain();
    playCashoutTick(idx);
  };

  const snapFinishReveal = () => {
    if (revealedAll) return;
    revealedAll = true;
    clearCashoutTimers();
    rowsEl.innerHTML = '';
    entries.forEach((entry) => rowsEl.appendChild(makeRowEl(entry)));
    totalGainEl.textContent = `+$${totalGain}`;
    pulseGain();
  };

  const proceedToNext = () => {
    if (collected) return;
    collected = true;
    clearCashoutTimers();
    modal.classList.add('hidden');
    modal.onclick = null;
    playCoinCascade(4);
    const coinsTarget = document.getElementById('coins-count');
    if (coinsTarget) {
      spawnFlyingCoins(totalGainEl, coinsTarget, Math.min(7, Math.max(3, totalGain)), null);
    }
    if (isFinalStage) {
      markRunCleared();
      triggerVictory();
    } else {
      openShop();
    }
  };

  modal.onclick = (e) => {
    if (e.target === collectBtn || collectBtn.contains(e.target)) return;
    if (!revealedAll) {
      snapFinishReveal();
      return;
    }
    proceedToNext();
  };

  collectBtn.onclick = () => {
    proceedToNext();
  };

  modal.classList.remove('hidden');

  entries.forEach((entry, idx) => {
    const tid = setTimeout(() => {
      if (revealedAll) return;
      appendRow(entry, idx);
      if (idx === entries.length - 1) {
        revealedAll = true;
        playCoinCascade(Math.min(6, totalGain));
        const r = totalGainEl.getBoundingClientRect();
        spawnBurst('#fbbf24', 18, false, r.left + r.width / 2, r.top + r.height / 2, { square: true, speedScale: 1.0 });
        const coinsTarget = document.getElementById('coins-count');
        if (coinsTarget) {
          spawnFlyingCoins(totalGainEl, coinsTarget, Math.min(7, Math.max(3, totalGain)), (coinIdx) => {
            playCashoutTick(coinIdx);
          });
        }
      }
    }, 160 + idx * 230);
    cashoutTimers.push(tid);
  });
}

function openShop() {
  hideTooltip();
  document.getElementById('shop-modal').classList.remove('hidden');
  generateShopItems();
  renderShopGrid(buyShopItem, { animateDeal: true });
  playShopRefreshFlip();
  notifyTutorialShopOpened();
}

function buyShopItem(idx) {
  const item = gameState.shopItems[idx];
  if (!item || item.sold) return;
  if (gameState.coins < item.cost) {
    showToast('金币不足！', '#ff007f');
    return;
  }
  if (item.itemType === 'joker' && gameState.jokers.length >= 4) {
    showToast('小丑牌槽位已满 (4/4)，可先点击顶部小丑出售！', '#ff007f');
    return;
  }
  if (item.itemType === 'consumable' && gameState.consumables.length >= 2) {
    showToast('消耗品槽位已满 (2/2)！', '#ff007f');
    return;
  }

  const cardRect = document.querySelector(`[data-shop-card="${idx}"]`)?.getBoundingClientRect();
  const burstColor = item.itemType === 'planet' ? '#38bdf8' : item.itemType === 'joker' ? '#e879f9' : '#fbbf24';

  gameState.coins -= item.cost;
  item.sold = true;
  if (item.itemType === 'joker') {
    const jokerEntry = item.id === 'j_bounty_ledger'
      ? { ...item, stacks: gameState.runBrokenBountyWords.length }
      : { ...item };
    gameState.jokers.push(jokerEntry);
    playShopPurchaseClink('joker');
  } else if (item.itemType === 'planet') {
    applyPlanetCard(item);
    playShopPurchaseClink('planet');
    showToast(`🪐 已永久升级【${item.shortName}】对应牌型！`, '#38bdf8');
  } else {
    gameState.consumables.push({ ...item });
    playShopPurchaseClink('consumable');
  }

  if (cardRect && cardRect.width > 0) {
    spawnBurst(burstColor, 18, true, cardRect.left + cardRect.width / 2, cardRect.top + cardRect.height / 2, { streak: true, speedScale: 1.05 });
  } else {
    spawnBurst(burstColor, 18, true);
  }

  renderShopGrid(buyShopItem);
  renderAll(uiHandlers);
  notifyTutorialShopAction();

  if (item.itemType === 'joker') {
    const acquiredEl = document.querySelector(`[data-joker-index="${gameState.jokers.length - 1}"]`);
    if (acquiredEl) acquiredEl.classList.add('slot-acquired-pop');
  } else if (item.itemType === 'consumable') {
    const acquiredEl = document.querySelector(`#consumable-slots > div:nth-child(${gameState.consumables.length})`);
    if (acquiredEl) acquiredEl.classList.add('slot-acquired-pop');
  }
}

function rerollShop() {
  if (gameState.coins < 2) {
    showToast('刷新需要 $2 金币！', '#ff007f');
    return;
  }
  gameState.coins -= 2;
  playShopRefreshFlip();
  generateShopItems();
  renderShopGrid(buyShopItem, { animateDeal: true });
  renderAll(uiHandlers);
}

function proceedToNextBlind() {
  notifyTutorialShopAction();
  document.getElementById('shop-modal').classList.add('hidden');
  blindClearedStage = -1;
  startBlind(gameState.blindIndex + 1);
  renderAll(uiHandlers);
  syncIdleBgmMode();
  armAutoTutorialIfNeeded();
}

function openGrimoire(tab = 'deck') {
  hideTooltip();
  notifyTutorialAction('grimoire');
  setGrimoireState({ tab });
  document.getElementById('grimoire-modal').classList.remove('hidden');
  renderGrimoire(() => {
    resetCurrentDeckProgress();
    renderAll(uiHandlers);
    renderGrimoire(() => {});
    showToast('🧹 当前词库熟练度与错题记录已重置', '#00f3ff');
  });
}

function closeGrimoire() {
  document.getElementById('grimoire-modal').classList.add('hidden');
}

function triggerGameOver(reason) {
  const blind = BLIND_STAGES[gameState.blindIndex] || BLIND_STAGES[0];
  document.getElementById('endgame-emoji').textContent = '💀';
  document.getElementById('endgame-title').textContent = '盲注挑战失败';
  document.getElementById('endgame-subtitle').textContent = reason;
  document.getElementById('endgame-stage').textContent = blind.name;
  document.getElementById('endgame-words').textContent = `${gameState.wordsMasteredCount} 词`;
  document.getElementById('endgame-total-score').textContent = gameState.totalRunScore.toLocaleString();
  document.getElementById('endgame-modal').classList.remove('hidden');
}

function triggerVictory() {
  document.getElementById('endgame-emoji').textContent = '👑';
  document.getElementById('endgame-title').textContent = 'WORD BALATRO · 全盲注制霸！';
  document.getElementById('endgame-subtitle').textContent = '恭喜你击败终焉词王，完成了本轮所有词牌构筑试炼！';
  document.getElementById('endgame-stage').textContent = 'ALL CLEAR';
  document.getElementById('endgame-words').textContent = `${gameState.wordsMasteredCount} 词`;
  document.getElementById('endgame-total-score').textContent = gameState.totalRunScore.toLocaleString();
  document.getElementById('endgame-modal').classList.remove('hidden');
}

function openDeckLobby() {
  hideTooltip();
  notifyTutorialAction('lobby');
  document.getElementById('lobby-modal').classList.remove('hidden');
  renderPresetDecksGrid(async (deckId) => {
    closeDeckLobby();
    await bootOrSwitchDeck(deckId, true);
  });
}

function closeDeckLobby() {
  document.getElementById('lobby-modal').classList.add('hidden');
}

function openQuickRefModal() {
  hideTooltip();
  document.getElementById('quickref-modal')?.classList.remove('hidden');
  syncTutorialHighlightsAfterRender();
}

function closeQuickRefModal() {
  document.getElementById('quickref-modal')?.classList.add('hidden');
  syncTutorialHighlightsAfterRender();
}

function switchLobbyTab(tab) {
  ['trial', 'decks', 'custom'].forEach(t => {
    const btn = document.getElementById(`tab-${t}-mode`);
    const panel = document.getElementById(`lobby-panel-${t}`);
    if (t === tab) {
      btn.className = 'px-3.5 py-2 rounded-xl bg-emerald-500/25 border border-emerald-400 text-emerald-200 text-xs font-black transition';
      panel.classList.remove('hidden');
    } else {
      btn.className = 'px-3.5 py-2 rounded-xl bg-slate-800/80 border border-slate-700 text-slate-300 text-xs font-bold transition';
      panel.classList.add('hidden');
    }
  });
}

function fillSampleCustomWords() {
  document.getElementById('custom-words-textarea').value = [
    'resilient - 有弹性的；适应力强的 - adj.',
    'scrutinize - 仔细检查；详细审查 - v.',
    'ambiguous - 模棱两可的；含糊的 - adj.',
    'mitigate - 缓和；减轻 - v.',
    'catalyst - 催化剂；促进因素 - n.',
    'pragmatic - 务实的；实用主义的 - adj.',
    'ubiquitous - 无处不在的 - adj.',
    'ephemeral - 短暂的；转瞬即逝的 - adj.',
    'consensus - 共识；一致意见 - n.',
    'advocate - 提倡；拥护 - v.'
  ].join('\n');
}

// ============================================================================
// DOM EVENT WIRING & BOOTSTRAP
// ============================================================================
function wireStaticEvents() {
  document.getElementById('btn-open-lobby').onclick = openDeckLobby;
  document.getElementById('btn-close-lobby').onclick = closeDeckLobby;
  document.getElementById('btn-open-grimoire').onclick = () => openGrimoire('deck');
  document.getElementById('btn-close-grimoire').onclick = closeGrimoire;
  document.getElementById('btn-open-quickref')?.addEventListener('click', openQuickRefModal);
  document.getElementById('btn-close-quickref')?.addEventListener('click', closeQuickRefModal);
  document.getElementById('btn-dismiss-quickref')?.addEventListener('click', closeQuickRefModal);
  document.getElementById('btn-start-tutorial')?.addEventListener('click', () => {
    closeQuickRefModal();
    startManualTutorial();
  });
  const quickrefModal = document.getElementById('quickref-modal');
  if (quickrefModal) {
    quickrefModal.addEventListener('click', (e) => {
      if (e.target === quickrefModal) closeQuickRefModal();
    });
  }
  document.getElementById('btn-tut-welcome-start')?.addEventListener('click', handleWelcomeStart);
  document.getElementById('btn-tut-welcome-skip')?.addEventListener('click', handleWelcomeSkip);
  const welcomeModal = document.getElementById('tut-welcome-modal');
  if (welcomeModal) {
    welcomeModal.addEventListener('click', (e) => {
      if (e.target === welcomeModal) handleWelcomeSkip();
    });
  }
  const bgmBtn = document.getElementById('bgm-toggle-btn');
  if (bgmBtn) {
    bgmBtn.onclick = () => {
      initAudio();
      const enabled = toggleBgmSetting();
      if (enabled) syncIdleBgmMode();
      renderAll(uiHandlers);
      showToast(enabled ? '🎵 Synthwave 动态律动已开启' : '🎶 动态背景音乐已关闭', '#d946ef');
    };
  }
  document.getElementById('sound-toggle-btn').onclick = () => {
    const enabled = toggleSoundSetting();
    if (enabled) {
      initAudio();
      syncIdleBgmMode();
      playTone(523.25, 'sine', 0.08, 0.15);
    }
    renderAll(uiHandlers);
  };

  document.getElementById('btn-sort-tier').onclick = sortHandByTier;
  document.getElementById('btn-sort-alpha').onclick = sortHandByAlpha;
  const drawPileBtn = document.getElementById('physical-draw-pile');
  if (drawPileBtn) drawPileBtn.onclick = () => openGrimoire('deck');
  document.getElementById('btn-play-hand').onclick = initiatePlayHand;
  document.getElementById('btn-discard-hand').onclick = discardSelected;
  document.getElementById('btn-hint-word').onclick = peekSelectedMeaning;

  document.getElementById('btn-submit-spelling').onclick = submitSpellingAnswer;
  document.getElementById('qte-spelling-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') submitSpellingAnswer();
  });

  document.getElementById('btn-reroll-shop').onclick = rerollShop;
  document.getElementById('btn-next-blind').onclick = proceedToNextBlind;

  document.getElementById('btn-restart-game').onclick = async () => {
    document.getElementById('endgame-modal').classList.add('hidden');
    await bootOrSwitchDeck(gameState.deckId, false);
  };

  document.getElementById('tab-trial-mode').onclick = () => switchLobbyTab('trial');
  document.getElementById('tab-decks-mode').onclick = () => switchLobbyTab('decks');
  document.getElementById('tab-custom-mode').onclick = () => switchLobbyTab('custom');

  document.getElementById('btn-launch-trial').onclick = async () => {
    closeDeckLobby();
    await bootOrSwitchDeck('trial', true);
  };

  const bountyDemoBtn = document.getElementById('btn-launch-bounty-demo');
  if (bountyDemoBtn) {
    bountyDemoBtn.onclick = async () => {
      closeDeckLobby();
      clearQteTimers();
      clearCashoutTimers();
      cleanupActiveSettlement();
      document.getElementById('cashout-modal')?.classList.add('hidden');
      qteContext = null;
      isSettling = false;
      blindClearedStage = -1;
      hideTooltip();
      await startBountyRelicDemo();
      renderAll(uiHandlers);
      syncIdleBgmMode();
      showToast('🔥 已开启【三阶诅咒 + 双遗物构筑试玩】！按点击顺序 #1→#5 结算', '#fbbf24');
    };
  }

  document.getElementById('btn-fill-sample-custom').onclick = fillSampleCustomWords;
  document.getElementById('btn-import-custom').onclick = async () => {
    const parsed = parseCustomWords(document.getElementById('custom-words-textarea').value);
    if (!parsed) {
      showToast('请至少输入 8 个单词再生成牌组！', '#ff007f');
      return;
    }
    closeDeckLobby();
    await bootOrSwitchDeck('custom', true);
  };

  ['rules', 'deck', 'jokers', 'bounty'].forEach(tab => {
    document.getElementById(`grimoire-tab-${tab}`).onclick = () => openGrimoire(tab);
  });

  const searchInput = document.getElementById('grimoire-search');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      setGrimoireState({ search: e.target.value });
      renderGrimoire(() => {});
    });
  }

  document.querySelectorAll('[data-grimoire-filter]').forEach(btn => {
    btn.onclick = () => {
      const f = btn.dataset.grimoireFilter;
      setGrimoireState({ tierFilter: f });
      document.querySelectorAll('[data-grimoire-filter]').forEach(b => {
        b.className = b.dataset.grimoireFilter === f
          ? 'px-2.5 py-1 rounded-lg bg-cyan-500/25 border border-cyan-400 text-cyan-200 text-[11px] font-black'
          : 'px-2.5 py-1 rounded-lg bg-slate-800/80 border border-slate-700 text-slate-400 text-[11px] font-bold hover:text-white';
      });
      renderGrimoire(() => {});
    };
  });
}

window.addEventListener('DOMContentLoaded', async () => {
  initFxCanvas();
  initSettingsFromSave();
  wireStaticEvents();
  const initialDeck = PRESET_DECKS[gameState.deckId] ? gameState.deckId : 'trial';
  await bootOrSwitchDeck(initialDeck, false);
});
