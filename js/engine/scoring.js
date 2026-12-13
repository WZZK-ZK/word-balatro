/**
 * Pure Multi-Dimensional Poker-Word Combo Evaluator & Step-by-Step Settlement Pipeline.
 * Supports:
 * - Multi-dim Combos (POS pairs/3/4/spectrum + Syllable resonance/straight + Gestures + Cross-Composites)
 * - Planet Card targeted combo upgrades
 * - Left-to-right Joker evaluation (+Chips, +Mult, xMult order matters!)
 * - Sliding-window Accuracy Multiplier + current-hand all-correct bonus (prevents blind-guessing clears)
 * - 3-Tier Curse rewards & held-in-hand penalties (clamped >= 0, never deducts accumulated HUD score)
 * - Restraint threshold (`isSpectacleHand`) for single-focus visuals
 */

import {
  TIER_BASE_CHIPS,
  BLIND_STAGES,
  COATING_TYPES,
  COMBO_DEFINITIONS,
  CURSE_TIERS,
  BOUNTY_LEDGER_MULT_PER_STACK,
  BOUNTY_RELAY_MULT_FACTOR
} from '../data/catalog.js';
import { resolveCurseLevel } from './srs.js';

export const ACCURACY_WINDOW_SIZE = 10;

export function getCardBaseChips(card) {
  const base = TIER_BASE_CHIPS[card.tier] || 8;
  return base + (card.syllables >= 3 ? 4 : 0);
}

/**
 * Compute independent Accuracy Multiplier from recent 10-question sliding window + current hand comeback bonus.
 */
export function computeAccuracyMultiplier(recentAnswers = [], currentHandCorrect = null, currentHandTotal = null) {
  const windowArr = Array.isArray(recentAnswers) ? recentAnswers.slice(-ACCURACY_WINDOW_SIZE) : [];
  const hasCurrent = Number.isFinite(currentHandTotal) && currentHandTotal > 0;
  if (windowArr.length === 0 && !hasCurrent) {
    return {
      mult: 1.0,
      windowRate: 100,
      sampleCount: 0,
      allCorrectBonus: 0,
      label: '基准准度',
      tier: 'mid'
    };
  }

  const windowRate = windowArr.length > 0
    ? windowArr.filter(Boolean).length / windowArr.length
    : Math.max(0, Number(currentHandCorrect || 0)) / currentHandTotal;
  const sampleCount = windowArr.length > 0 ? windowArr.length : Math.max(0, Number(currentHandTotal || 0));

  let baseFactor = 1.0;
  let label = '稳健节奏';
  if (windowRate >= 1.0) {
    baseFactor = 1.65;
    label = '全胜连击';
  } else if (windowRate >= 0.90) {
    baseFactor = 1.45;
    label = '高准蓄能';
  } else if (windowRate >= 0.80) {
    baseFactor = 1.20;
    label = '精准节奏';
  } else if (windowRate >= 0.65) {
    baseFactor = 1.00;
    label = '稳健节奏';
  } else if (windowRate >= 0.50) {
    baseFactor = 0.75;
    label = '状态波动';
  } else {
    baseFactor = 0.55;
    label = '失准警戒';
  }

  if (baseFactor > 1.0 && sampleCount < 5) {
    baseFactor = +(1.0 + (baseFactor - 1.0) * (sampleCount / 5)).toFixed(2);
    if (sampleCount < 4) label = '连击预热';
  }

  let mult = baseFactor;
  let allCorrectBonus = 0;
  if (hasCurrent) {
    if (currentHandCorrect === currentHandTotal) {
      if (windowRate >= 0.90 && sampleCount >= 5) {
        allCorrectBonus = 0.35;
        label = windowRate >= 1.0 ? '完美暴走' : '高准爆发';
      } else if (windowRate >= 0.80) {
        allCorrectBonus = 0.20;
        label = sampleCount >= 5 ? '精准全对' : '连击升温';
      } else if (windowRate >= 0.50) {
        allCorrectBonus = 0.15;
        label = '全对回升';
      } else {
        allCorrectBonus = 0.10;
        label = '止跌回升';
      }
      mult = +(baseFactor + allCorrectBonus).toFixed(2);
    } else {
      mult = Math.min(0.85, +(baseFactor * 0.75).toFixed(2));
      label = mult <= 0.60 ? '失准警戒' : '本手失误';
    }
  }

  mult = Math.max(0.55, Math.min(2.00, +mult.toFixed(2)));
  const tier = mult >= 1.35 ? 'high' : mult >= 0.90 ? 'mid' : 'low';
  return {
    mult,
    windowRate: Math.round(windowRate * 100),
    sampleCount,
    allCorrectBonus,
    label,
    tier
  };
}

function findLongestConsecutiveRun(sortedUniqueNums) {
  if (!sortedUniqueNums || sortedUniqueNums.length < 3) return [];
  let best = [];
  let cur = [sortedUniqueNums[0]];
  for (let i = 1; i < sortedUniqueNums.length; i++) {
    if (sortedUniqueNums[i] === sortedUniqueNums[i - 1] + 1) {
      cur.push(sortedUniqueNums[i]);
    } else {
      if (cur.length > best.length) best = cur;
      cur = [sortedUniqueNums[i]];
    }
  }
  if (cur.length > best.length) best = cur;
  return best.length >= 3 ? best : [];
}

/**
 * Multi-dimensional base combo evaluation (Highest-first, always valid fallback).
 */
export function evaluateBaseCombo(cards, blindIndex = 0, comboLevels = {}) {
  if (!cards || cards.length === 0) {
    return {
      id: 'none',
      level: 1,
      name: '选 1~5 张词牌出击',
      desc: '凑词性、音节或手势牌型',
      chips: 0,
      mult: 0,
      isHighTier: false,
      synergyType: 'none',
      synergyColor: null,
      synergyUids: []
    };
  }

  const n = cards.length;
  const posGroups = {};
  cards.forEach(c => {
    const p = c.pos || 'n.';
    if (!posGroups[p]) posGroups[p] = [];
    posGroups[p].push(c.uid);
  });

  const maxPosGroup = Object.values(posGroups).sort((a, b) => b.length - a.length)[0] || [];
  const hasAllFourPos = ['v.', 'n.', 'adj.', 'adv.'].every(p => posGroups[p] && posGroups[p].length > 0);

  const sylList = cards.map(c => Math.max(1, c.syllables || 1));
  const uniqueSyls = [...new Set(sylList)].sort((a, b) => a - b);
  const straightRun = findLongestConsecutiveRun(uniqueSyls);
  const straightSet = new Set(straightRun);
  const straightUids = straightRun.length >= 3
    ? cards.filter(c => straightSet.has(Math.max(1, c.syllables || 1))).map(c => c.uid)
    : [];

  let comboId = 'gesture_chain';
  let synergyType = 'none';
  let synergyColor = null;
  let synergyUids = [];

  if (hasAllFourPos && (uniqueSyls.length === 1 || straightRun.length >= 3)) {
    comboId = 'composite_spectrum';
    synergyType = 'spectrum';
    synergyColor = '#fbbf24';
    synergyUids = cards.map(c => c.uid);
  } else if (n >= 3 && maxPosGroup.length >= 3 && uniqueSyls.length === 1) {
    comboId = 'composite_harmony';
    synergyType = 'harmony';
    synergyColor = '#fde047';
    synergyUids = [...maxPosGroup];
  } else if (hasAllFourPos) {
    comboId = 'pos_spectrum';
    synergyType = 'spectrum';
    synergyColor = '#00ff9d';
    synergyUids = cards.map(c => c.uid);
  } else if (maxPosGroup.length >= 4) {
    comboId = 'pos_four';
    synergyType = 'pos';
    synergyColor = '#d946ef';
    synergyUids = [...maxPosGroup];
  } else if (straightRun.length >= 3) {
    comboId = 'syllable_straight';
    synergyType = 'straight';
    synergyColor = '#fbbf24';
    synergyUids = straightUids;
  } else if (maxPosGroup.length >= 3) {
    comboId = 'pos_three';
    synergyType = 'pos';
    synergyColor = '#d946ef';
    synergyUids = [...maxPosGroup];
  } else if (n >= 2 && uniqueSyls.length === 1) {
    comboId = 'syllable_resonance';
    synergyType = 'syllable';
    synergyColor = '#00f3ff';
    synergyUids = cards.map(c => c.uid);
  } else if (maxPosGroup.length >= 2) {
    comboId = 'pos_pair';
    synergyType = 'pos';
    synergyColor = '#d946ef';
    synergyUids = [...maxPosGroup];
  } else if (n === 5) {
    comboId = 'gesture_full';
  } else if (n === 2) {
    comboId = 'gesture_duo';
  } else if (n === 1) {
    comboId = 'gesture_solo';
  } else {
    comboId = 'gesture_chain';
  }

  const def = COMBO_DEFINITIONS[comboId] || COMBO_DEFINITIONS.gesture_chain;
  const upgradeCount = Math.max(0, Number(comboLevels?.[comboId]) || 0);
  const cardChipsSum = cards.reduce((sum, c) => sum + getCardBaseChips(c), 0);

  let baseChips = cardChipsSum + def.baseChips + upgradeCount * (def.planetChips || 20);
  let baseMult = def.baseMult + upgradeCount * (def.planetMult || 0.8);
  let comboName = upgradeCount > 0 ? `${def.name} Lv.${upgradeCount + 1}` : def.name;
  let comboDesc = def.desc;

  const blind = BLIND_STAGES[blindIndex] || BLIND_STAGES[0];
  if (blind.stage === 3 && n === 1) {
    baseMult = Math.max(1.0, +(baseMult * 0.5).toFixed(1));
    comboDesc = '⚠️ BOSS封印：单张出牌基础倍率减半！';
  }

  return {
    id: comboId,
    level: upgradeCount + 1,
    name: comboName,
    desc: comboDesc,
    chips: Math.round(baseChips),
    mult: +baseMult.toFixed(1),
    isHighTier: Boolean(def.isHighTier),
    synergyType,
    synergyColor,
    synergyUids
  };
}

const SYLLABLE_METRO_COMBOS = new Set([
  'syllable_resonance',
  'syllable_straight',
  'composite_harmony',
  'composite_spectrum'
]);

const HIGH_SYLLABLE_COMBOS = new Set([
  'syllable_straight',
  'composite_harmony',
  'composite_spectrum'
]);

/**
 * Evaluate a single passive Joker strictly in left-to-right order.
 * Shared by both live preview (`isPreview: true`) and actual settlement (`cardResults`).
 */
function evaluateOrderedJoker(joker, { base, playedCards, cardResults, brokenSet, newlyBrokenCount = 0, isPreview = false }) {
  let deltaChips = 0;
  let deltaMult = 0;
  let multFactor = 1;
  let badge = '';

  const totalPlayed = playedCards.length;
  const correctList = isPreview ? playedCards : cardResults.filter(r => r.isCorrect).map(r => r.card);
  const allCorrect = totalPlayed > 0 && correctList.length === totalPlayed;

  if (joker.id === 'j_solo_cannon') {
    if (totalPlayed <= 2 && allCorrect) {
      multFactor = totalPlayed === 1 ? 2.5 : 2.0;
      badge = totalPlayed === 1 ? '×2.5 独行核炮' : '×2.0 双子重炮';
    }
  } else if (joker.id === 'j_bounty_ledger') {
    const currentStacks = isPreview
      ? Math.max(joker.stacks || 0, brokenSet?.size || 0)
      : Math.max(brokenSet?.size || 0, (joker.stacks || 0) + newlyBrokenCount);
    if (currentStacks > 0) {
      deltaMult = +(currentStacks * BOUNTY_LEDGER_MULT_PER_STACK).toFixed(1);
      badge = newlyBrokenCount > 0
        ? `+${deltaMult.toFixed(1)}x (${currentStacks}层↑)`
        : `+${deltaMult.toFixed(1)}x (${currentStacks}层)`;
    }
  } else if (joker.id === 'j_syllable_metro') {
    if (SYLLABLE_METRO_COMBOS.has(base.id) && correctList.length > 0) {
      deltaChips = correctList.length * 18;
      deltaMult = +(correctList.length * 0.5).toFixed(1);
      if (allCorrect && HIGH_SYLLABLE_COMBOS.has(base.id)) {
        multFactor = 1.3;
      }
      badge = multFactor > 1
        ? `+${deltaChips} · +${deltaMult.toFixed(1)}x · ×1.3`
        : `+${deltaChips} · +${deltaMult.toFixed(1)}x`;
    }
  } else if (joker.id === 'j_spectrum_prism') {
    if (allCorrect) {
      const distinctPos = new Set(playedCards.map(c => c.pos)).size;
      if (distinctPos >= 4) {
        multFactor = 3.2;
        badge = '×3.2 四象核爆!';
      } else if (distinctPos >= 3) {
        multFactor = 2.0;
        badge = '×2.0 三象共振';
      }
    }
  } else if (joker.id === 'j_mastery_crown') {
    const qualifying = isPreview
      ? playedCards.filter(c => c.tier >= 3 || c.mastered)
      : cardResults.filter(r => r.isCorrect && ((r.preAnswerTier ?? r.card.tier) >= 3 || r.card.mastered));
    const apexCount = isPreview
      ? playedCards.filter(c => c.tier >= 5 || c.mastered).length
      : cardResults.filter(r => r.isCorrect && ((r.preAnswerTier ?? r.card.tier) >= 5 || r.card.mastered)).length;
    if (qualifying.length > 0) {
      deltaMult = +(qualifying.length * 1.2).toFixed(1);
      deltaChips = apexCount * 25;
      if (allCorrect && qualifying.length >= 2) {
        multFactor = 1.5;
      }
      const parts = [];
      if (deltaChips > 0) parts.push(`+${deltaChips}`);
      parts.push(`+${deltaMult.toFixed(1)}x`);
      if (multFactor > 1) parts.push('×1.5');
      badge = parts.join(' · ');
    }
  }

  return { deltaChips, deltaMult, multFactor, badge };
}

/**
 * Live preview evaluation for bottom Action Dock (reflects left-to-right Joker order & accuracy multiplier).
 */
export function evaluateSelectedCombo(cards, state) {
  const blindIndex = state?.blindIndex ?? 0;
  const jokers = state?.jokers ?? [];
  const comboLevels = state?.comboLevels ?? {};
  const recentAnswers = state?.recentAnswers ?? [];
  const base = evaluateBaseCombo(cards, blindIndex, comboLevels);
  const accInfo = computeAccuracyMultiplier(recentAnswers);

  if (!cards || cards.length === 0) {
    return {
      ...base,
      pureChips: 0,
      pureMult: 0,
      accuracyMult: accInfo.mult,
      accuracyRate: accInfo.windowRate,
      accuracySampleCount: accInfo.sampleCount,
      accuracyTier: accInfo.tier
    };
  }

  let previewChips = base.chips;
  let previewMult = base.mult;

  cards.forEach(c => {
    if (c.coating === 'holo') previewChips += 25;
    if (c.coating === 'foil') previewMult += 1.2;
    if (c.coating === 'prism') previewMult = +(previewMult * 1.5).toFixed(1);
  });

  const brokenSet = new Set((state?.runBrokenBountyWords || []).map(w => String(w).toLowerCase()));
  jokers.forEach(j => {
    const res = evaluateOrderedJoker(j, {
      base,
      playedCards: cards,
      cardResults: [],
      brokenSet,
      newlyBrokenCount: 0,
      isPreview: true
    });
    if (res.deltaChips || res.deltaMult || res.multFactor !== 1) {
      previewChips = Math.round(previewChips + res.deltaChips);
      previewMult = +((previewMult + res.deltaMult) * res.multFactor).toFixed(1);
    }
  });

  return {
    id: base.id,
    level: base.level,
    name: base.name,
    desc: base.desc,
    isHighTier: base.isHighTier,
    synergyType: base.synergyType,
    synergyColor: base.synergyColor,
    synergyUids: base.synergyUids,
    pureChips: base.chips,
    pureMult: base.mult,
    chips: Math.round(previewChips),
    mult: +previewMult.toFixed(1),
    accuracyMult: accInfo.mult,
    accuracyRate: accInfo.windowRate,
    accuracySampleCount: accInfo.sampleCount,
    accuracyTier: accInfo.tier
  };
}

/**
 * Compute Swift Crit bonus for a QTE answer.
 */
export function computeSwiftCritBonus(blindStage, hasSwiftJoker) {
  const baseCrit = 0.3 + (hasSwiftJoker ? 0.9 : 0);
  return blindStage === 6 ? +(baseCrit * 2).toFixed(1) : +baseCrit.toFixed(1);
}

/**
 * Build deterministic "One Card, Multiple Beats" settlement plan.
 * `recentAnswers` should be the post-hand sliding window array (if omitted, defaults cleanly).
 */
export function buildSettlementPlan({
  cardResults,
  heldCards = [],
  blindIndex = 0,
  jokers = [],
  preScore = 0,
  targetScore = 450,
  runBrokenBountyWords = [],
  comboLevels = {},
  recentAnswers = null
}) {
  const blind = BLIND_STAGES[blindIndex] || BLIND_STAGES[0];
  const swiftJokerIndex = jokers.findIndex(j => j.id === 'j_swift');
  const hasSwiftJoker = swiftJokerIndex >= 0;
  const swiftJokerObj = hasSwiftJoker ? jokers[swiftJokerIndex] : null;
  const ledgerJokerIndex = jokers.findIndex(j => j.id === 'j_bounty_ledger');
  const relayJokerIndex = jokers.findIndex(j => j.id === 'j_bounty_relay');
  const relayJokerObj = relayJokerIndex >= 0 ? jokers[relayJokerIndex] : null;

  const brokenSet = new Set(runBrokenBountyWords.map(w => String(w).toLowerCase()));
  const newlyBrokenWords = [];
  let relayConsumedThisHand = false;
  let relayArmedForNextCard = false;

  const playedCards = cardResults.map(r => r.card);
  const base = evaluateBaseCombo(playedCards, blindIndex, comboLevels);

  let runningChips = base.chips;
  let runningMult = base.mult;

  const steps = [
    {
      type: 'combo_base',
      label: base.name,
      chips: runningChips,
      mult: runningMult
    }
  ];

  const sourceAgg = new Map();
  const addSource = (key, iconLabel, deltaChips = 0, deltaMult = 0, multFactor = 1, customWeight = null) => {
    const prev = sourceAgg.get(key) || { key, iconLabel, chips: 0, mult: 0, factor: 1, weight: 0 };
    prev.chips += deltaChips;
    prev.mult = +(prev.mult + deltaMult).toFixed(1);
    prev.factor = +(prev.factor * multFactor).toFixed(2);
    const w = customWeight ?? (deltaChips * 0.9 + deltaMult * 24 + (multFactor > 1 ? multFactor * 48 : 0));
    prev.weight += w;
    sourceAgg.set(key, prev);
  };

  if (playedCards.length >= 2 || base.isHighTier) {
    addSource('combo', base.name, 0, 0, 1, base.chips * 0.25 + base.mult * 14);
  }

  let correctCount = 0;
  let maxBrokenCurse = 0;
  let multFactorCount = 0;
  let hasCoatingTriggered = false;
  let hasRelicTriggered = false;

  cardResults.forEach((res, cardIdx) => {
    const card = res.card;
    const preTier = res.preAnswerTier ?? card.tier;
    const relayAppliesToThisCard = relayArmedForNextCard;
    relayArmedForNextCard = false;

    if (!res.isCorrect) {
      const penalty = getCardBaseChips({ ...card, tier: preTier });
      const prevChips = runningChips;
      runningChips = Math.max(10, runningChips - penalty);
      steps.push({
        type: 'card_miss',
        uid: card.uid,
        word: card.word,
        deltaChips: runningChips - prevChips,
        deltaMult: 0,
        multFactor: 1,
        badge: '❌ 失误',
        runningChips,
        runningMult
      });
      return;
    }

    correctCount += 1;

    // Beat 1: Card base answer / Swift Crit / Lv.5 Master
    const baseSwiftCrit = res.isSwift
      ? (res.baseSwiftCrit ?? (blind.stage === 6 ? 0.6 : 0.3))
      : 0;
    const masterGain = preTier === 5 ? 1.2 : 0;
    const baseDeltaMult = +(0.2 + baseSwiftCrit + masterGain).toFixed(1);
    runningMult = +(runningMult + baseDeltaMult).toFixed(1);

    const baseBadges = [];
    if (res.isSwift) {
      baseBadges.push(blind.stage === 6 ? `⚡双倍暴击 +${(0.2 + baseSwiftCrit).toFixed(1)}x` : `⚡暴击 +${(0.2 + baseSwiftCrit).toFixed(1)}x`);
      addSource('swift_crit', '⚡ 极速暴击', 0, baseSwiftCrit, 1);
    } else {
      baseBadges.push('+0.2x');
    }
    if (masterGain > 0) {
      baseBadges.push('👑宗师 +1.2x');
      addSource('master_tier', '👑 Lv.5拼写', 0, masterGain, 1);
    }

    steps.push({
      type: 'card_base',
      uid: card.uid,
      word: card.word,
      isSwift: Boolean(res.isSwift),
      isMasterTier: preTier === 5,
      deltaChips: 0,
      deltaMult: baseDeltaMult,
      multFactor: 1,
      badge: baseBadges.join(' '),
      runningChips,
      runningMult
    });

    // Beat 2: Inline j_swift trigger
    const swiftJokerGain = res.isSwift && hasSwiftJoker
      ? (res.swiftJokerGain ?? (blind.stage === 6 ? 1.8 : 0.9))
      : 0;
    if (swiftJokerGain > 0 && swiftJokerObj) {
      hasRelicTriggered = true;
      runningMult = +(runningMult + swiftJokerGain).toFixed(1);
      addSource('j_swift', `${swiftJokerObj.icon} ${swiftJokerObj.name}`, 0, swiftJokerGain, 1);
      steps.push({
        type: 'joker_trigger',
        jokerIndex: swiftJokerIndex,
        jokerId: swiftJokerObj.id,
        jokerName: swiftJokerObj.name,
        sourceUid: card.uid,
        deltaChips: 0,
        deltaMult: swiftJokerGain,
        multFactor: 1,
        badge: `+${swiftJokerGain.toFixed(1)}x`,
        runningChips,
        runningMult
      });
    }

    // Beat 3: 3-Tier Curse Break
    const preCurseLevel = res.preCurseLevel !== undefined
      ? res.preCurseLevel
      : (res.bountyBroken ? 1 : 0);
    if (preCurseLevel > 0) {
      const tierInfo = CURSE_TIERS[Math.min(3, preCurseLevel)];
      const cBonusChips = tierInfo.bonusChips || 0;
      const cMultFactor = tierInfo.multFactor;
      runningChips = Math.round(runningChips + cBonusChips);
      runningMult = +(runningMult * cMultFactor).toFixed(1);

      maxBrokenCurse = Math.max(maxBrokenCurse, tierInfo.level);
      multFactorCount += 1;

      const curseBadge = cBonusChips > 0
        ? `${tierInfo.icon}破${tierInfo.shortName} +${cBonusChips} ×${cMultFactor}`
        : `${tierInfo.icon}破${tierInfo.shortName} ×${cMultFactor}`;
      addSource(`curse_${tierInfo.level}`, `${tierInfo.icon} ${tierInfo.name}`, cBonusChips, 0, cMultFactor);

      steps.push({
        type: 'card_bounty',
        uid: card.uid,
        word: card.word,
        curseLevel: tierInfo.level,
        afterCurseLevel: Math.max(0, tierInfo.level - 1),
        color: tierInfo.color,
        deltaChips: cBonusChips,
        deltaMult: 0,
        multFactor: cMultFactor,
        badge: curseBadge,
        runningChips,
        runningMult
      });

      if (ledgerJokerIndex >= 0) {
        const wKey = card.word.toLowerCase();
        if (!brokenSet.has(wKey)) {
          brokenSet.add(wKey);
          newlyBrokenWords.push(wKey);
        }
      }

      if (relayJokerIndex >= 0 && !relayConsumedThisHand) {
        relayConsumedThisHand = true;
        if (cardIdx < cardResults.length - 1) {
          relayArmedForNextCard = true;
        }
      }
    }

    // Beat 4: Element Coating
    if (card.coating && COATING_TYPES[card.coating]) {
      hasCoatingTriggered = true;
      const coat = COATING_TYPES[card.coating];
      let cChips = 0;
      let cMult = 0;
      let cFactor = 1;
      let badge = '';

      if (card.coating === 'holo') {
        cChips = 25;
        runningChips = Math.round(runningChips + cChips);
        badge = `${coat.icon}${coat.shortName} +25`;
      } else if (card.coating === 'foil') {
        cMult = 1.2;
        runningMult = +(runningMult + cMult).toFixed(1);
        badge = `${coat.icon}${coat.shortName} +1.2x`;
      } else if (card.coating === 'prism') {
        cFactor = 1.5;
        multFactorCount += 1;
        runningMult = +(runningMult * cFactor).toFixed(1);
        badge = `${coat.icon}${coat.shortName} ×1.5`;
      }

      addSource(`coat_${card.coating}`, `${coat.icon} ${coat.name}`, cChips, cMult, cFactor);
      steps.push({
        type: 'card_coating',
        uid: card.uid,
        word: card.word,
        coating: card.coating,
        deltaChips: cChips,
        deltaMult: cMult,
        multFactor: cFactor,
        badge,
        runningChips,
        runningMult
      });
    }

    // Beat 5: Bounty Relay
    if (relayAppliesToThisCard && relayJokerObj) {
      hasRelicTriggered = true;
      multFactorCount += 1;
      runningMult = +(runningMult * BOUNTY_RELAY_MULT_FACTOR).toFixed(1);
      addSource('j_bounty_relay', `${relayJokerObj.icon} ${relayJokerObj.name}`, 0, 0, BOUNTY_RELAY_MULT_FACTOR);
      steps.push({
        type: 'joker_trigger',
        jokerIndex: relayJokerIndex,
        jokerId: relayJokerObj.id,
        jokerName: relayJokerObj.name,
        sourceUid: card.uid,
        deltaChips: 0,
        deltaMult: 0,
        multFactor: BOUNTY_RELAY_MULT_FACTOR,
        badge: `×${BOUNTY_RELAY_MULT_FACTOR} → ${card.word}`,
        runningChips,
        runningMult
      });
    }
  });

  // Left-to-Right Ordered Joker Triggers
  jokers.forEach((j, jokerIndex) => {
    if (j.id === 'j_swift' || j.id === 'j_bounty_relay') return;
    const jRes = evaluateOrderedJoker(j, {
      base,
      playedCards,
      cardResults,
      brokenSet,
      newlyBrokenCount: newlyBrokenWords.length,
      isPreview: false
    });

    if (jRes.deltaChips > 0 || jRes.deltaMult > 0 || jRes.multFactor !== 1) {
      hasRelicTriggered = true;
      if (jRes.multFactor > 1) multFactorCount += 1;
      runningChips = Math.round(runningChips + jRes.deltaChips);
      runningMult = +((runningMult + jRes.deltaMult) * jRes.multFactor).toFixed(1);
      addSource(j.id, `${j.icon} ${j.name}`, jRes.deltaChips, jRes.deltaMult, jRes.multFactor);
      steps.push({
        type: 'joker_trigger',
        jokerIndex,
        jokerId: j.id,
        jokerName: j.name,
        deltaChips: jRes.deltaChips,
        deltaMult: jRes.deltaMult,
        multFactor: jRes.multFactor,
        badge: jRes.badge,
        runningChips,
        runningMult
      });
    }
  });

  // Accuracy Multiplier (sliding window + current hand bonus)
  const effectiveWindow = recentAnswers !== null
    ? recentAnswers
    : cardResults.map(r => Boolean(r.isCorrect));
  const accInfo = computeAccuracyMultiplier(effectiveWindow, correctCount, playedCards.length);
  steps.push({
    type: 'accuracy_ignite',
    accuracyMult: accInfo.mult,
    accuracyRate: accInfo.windowRate,
    accuracyLabel: accInfo.label,
    accuracyTier: accInfo.tier,
    badge: `×${accInfo.mult.toFixed(2)} ${accInfo.label}`,
    runningChips,
    runningMult
  });
  const rawScore = Math.round(runningChips * runningMult * accInfo.mult);

  // Held-in-hand curse penalties (moderate trim up to 35% of rawScore, never negative, never deducts preScore)
  const rawHeldPenalty = heldCards.reduce((sum, hCard) => {
    const lvl = resolveCurseLevel(hCard);
    return sum + (lvl > 0 ? CURSE_TIERS[lvl].holdPenalty : 0);
  }, 0);
  const maxAllowedPenalty = Math.floor(rawScore * 0.35);
  let remainingPenaltyBudget = Math.min(rawHeldPenalty, maxAllowedPenalty);
  let totalHeldPenalty = 0;
  heldCards.forEach(hCard => {
    const lvl = resolveCurseLevel(hCard);
    if (lvl > 0) {
      const tierInfo = CURSE_TIERS[lvl];
      const appliedPenalty = Math.min(tierInfo.holdPenalty, remainingPenaltyBudget);
      remainingPenaltyBudget = Math.max(0, remainingPenaltyBudget - appliedPenalty);
      totalHeldPenalty += appliedPenalty;
      if (appliedPenalty > 0) {
        steps.push({
          type: 'held_curse_penalty',
          uid: hCard.uid,
          word: hCard.word,
          curseLevel: lvl,
          penalty: appliedPenalty,
          color: tierInfo.color,
          badge: `💀留手 -${appliedPenalty}`,
          runningChips,
          runningMult
        });
      }
    }
  });

  const totalScore = Math.max(0, rawScore - totalHeldPenalty);
  const postScore = preScore + totalScore;
  const clearsBlind = postScore >= targetScore;
  const ratio = totalScore / Math.max(1, targetScore);

  let impactTier = 'normal';
  if (maxBrokenCurse >= 3 || multFactorCount >= 2 || (clearsBlind && preScore < targetScore * 0.5 && totalScore >= 400)) {
    impactTier = 'nuke';
  } else if (clearsBlind && preScore >= targetScore * 0.7) {
    impactTier = 'finish_tap';
  } else if (maxBrokenCurse >= 1 || hasCoatingTriggered || hasRelicTriggered || base.isHighTier || ratio >= 0.5) {
    impactTier = 'surge';
  }

  const isSpectacleHand = Boolean(
    base.isHighTier ||
    hasRelicTriggered ||
    maxBrokenCurse > 0 ||
    hasCoatingTriggered ||
    impactTier === 'nuke' ||
    impactTier === 'surge'
  );

  const topSources = Array.from(sourceAgg.values())
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 2)
    .map(src => {
      const parts = [];
      if (src.chips > 0) parts.push(`+${src.chips}`);
      if (src.mult > 0) parts.push(`+${src.mult.toFixed(1)}x`);
      if (src.factor > 1) parts.push(`×${src.factor}`);
      return parts.length > 0 ? `${src.iconLabel} ${parts.join(' ')}` : src.iconLabel;
    });

  const formulaText = totalHeldPenalty > 0
    ? `${runningChips} × ${runningMult.toFixed(1)} × ${accInfo.mult.toFixed(2)} - ${totalHeldPenalty} = ${totalScore} 分`
    : `${runningChips} × ${runningMult.toFixed(1)} × ${accInfo.mult.toFixed(2)} = ${totalScore} 分`;

  const isMegaHit = impactTier === 'nuke' || impactTier === 'surge';

  steps.push({
    type: 'final_explode',
    finalChips: runningChips,
    finalMult: runningMult,
    accuracyMult: accInfo.mult,
    rawScore,
    totalHeldPenalty,
    totalScore,
    impactTier,
    clearsBlind,
    isMegaHit,
    isSpectacleHand
  });

  return {
    base,
    steps,
    finalChips: runningChips,
    finalMult: runningMult,
    accuracyMult: accInfo.mult,
    accuracyRate: accInfo.windowRate,
    accuracySampleCount: accInfo.sampleCount,
    accuracyLabel: accInfo.label,
    accuracyTier: accInfo.tier,
    rawScore,
    totalHeldPenalty,
    totalScore,
    correctCount,
    maxBrokenCurse,
    impactTier,
    clearsBlind,
    isMegaHit,
    isSpectacleHand,
    formulaText,
    topSources,
    newlyBrokenWords,
    ledgerStacksAfter: ledgerJokerIndex >= 0 ? brokenSet.size : 0
  };
}
