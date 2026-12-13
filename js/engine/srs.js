/**
 * Proposal A + 3-Tier Curse System (Proposal C1: 3 -> 2 -> 1 -> 0 gradual cleansing).
 * - Trial mode retains 1-hit level-up for snappy onboarding.
 * - Formal decks use tiered mastery thresholds [1, 2, 2, 3].
 * - Missed/timed-out words accumulate Curse Levels (1..3):
 *     Lv.1 Crimson (-30 held, x2.0 break)
 *     Lv.2 Abyss   (-50 held, x3.5 break, 2 answers to cleanse)
 *     Lv.3 Nemesis (-80 held, +150 chips & x6.0 break, 3 answers to cleanse)
 */

import { CURSE_TIERS } from '../data/catalog.js';

export const THRESHOLDS_TRIAL = { 1: 1, 2: 1, 3: 1, 4: 1 };
export const THRESHOLDS_FORMAL = { 1: 1, 2: 2, 3: 2, 4: 3 };
export const BOUNTY_BREAK_MULT_BONUS = 1.0;

export function getWordProgressKey(deckId, word) {
  return `${deckId}:${String(word || '').toLowerCase()}`;
}

export function getRequiredXp(tier, isTrial = false) {
  if (tier >= 5) return 0;
  const table = isTrial ? THRESHOLDS_TRIAL : THRESHOLDS_FORMAL;
  return table[tier] || 1;
}

export function resolveCurseLevel(entryOrCard) {
  if (!entryOrCard) return 0;
  if (entryOrCard.curseLevel !== undefined && entryOrCard.curseLevel !== null) {
    return Math.min(3, Math.max(0, Number(entryOrCard.curseLevel) || 0));
  }
  return entryOrCard.isBounty ? Math.min(3, Math.max(1, Number(entryOrCard.wrongCount) || 1)) : 0;
}

export function getOrInitWordProgress(wordProgressMap, deckId, card) {
  const key = getWordProgressKey(deckId, card.word);
  if (!wordProgressMap[key]) {
    const initialCurse = resolveCurseLevel(card);
    wordProgressMap[key] = {
      word: card.word,
      deckId,
      tier: card.tier || 1,
      xp: 0,
      wrongCount: 0,
      correctCount: 0,
      streak: 0,
      mastered: Boolean(card.mastered),
      curseLevel: initialCurse,
      isBounty: initialCurse > 0,
      lastSeenRound: 0
    };
  } else {
    // Seamless migration for legacy saves with `isBounty` only
    const migrated = resolveCurseLevel(wordProgressMap[key]);
    wordProgressMap[key].curseLevel = migrated;
    wordProgressMap[key].isBounty = migrated > 0;
    if (wordProgressMap[key].mastered === undefined) {
      wordProgressMap[key].mastered = false;
    }
  }
  return wordProgressMap[key];
}

/**
 * Assign a random tier (1..5) whenever a graduated (mastered) card is drawn,
 * preventing endgame runs from turning exclusively into Tier 5 spelling drills.
 */
export function assignGraduatedDrawTier(card, rng = Math.random) {
  if (!card || !card.mastered) return card?.tier ?? 1;
  const randomTier = Math.floor(rng() * 5) + 1;
  card.tier = randomTier;
  return randomTier;
}

/**
 * Sync an in-memory deck card with persisted SRS & Curse progress.
 */
export function hydrateCardFromProgress(wordProgressMap, deckId, card, isTrial = false) {
  if (isTrial) {
    const key = getWordProgressKey(deckId, card.word);
    const existing = wordProgressMap[key];
    const curseLevel = existing ? resolveCurseLevel(existing) : resolveCurseLevel(card);
    return {
      ...card,
      tier: existing ? existing.tier : (card.tier || 1),
      xp: existing ? existing.xp : 0,
      wrongCount: existing ? existing.wrongCount : 0,
      correctCount: existing ? existing.correctCount : 0,
      mastered: existing ? Boolean(existing.mastered) : Boolean(card.mastered),
      curseLevel,
      isBounty: curseLevel > 0
    };
  }
  const entry = getOrInitWordProgress(wordProgressMap, deckId, card);
  const curseLevel = resolveCurseLevel(entry);
  return {
    ...card,
    tier: Math.min(5, Math.max(1, entry.tier || 1)),
    xp: entry.xp || 0,
    wrongCount: entry.wrongCount || 0,
    correctCount: entry.correctCount || 0,
    mastered: Boolean(entry.mastered),
    curseLevel,
    isBounty: curseLevel > 0
  };
}

/**
 * Record a QTE outcome for a single card and update SRS + 3-Tier Curse state.
 * Proposal C1: Gradual cleansing (3 -> 2 -> 1 -> 0).
 */
export function recordCardAnswer(wordProgressMap, deckId, card, isCorrect, isTrial = false, roundIndex = 0) {
  const entry = getOrInitWordProgress(wordProgressMap, deckId, card);
  entry.lastSeenRound = roundIndex;

  if (!isCorrect) {
    entry.wrongCount += 1;
    entry.streak = 0;
    entry.curseLevel = Math.min(3, (entry.curseLevel || 0) + 1);
    entry.isBounty = true;

    card.wrongCount = entry.wrongCount;
    card.curseLevel = entry.curseLevel;
    card.isBounty = true;

    return {
      leveledUp: false,
      graduated: false,
      isMastered: Boolean(entry.mastered),
      previousTier: entry.tier,
      newTier: entry.tier,
      xp: entry.xp,
      xpNeeded: getRequiredXp(entry.tier, isTrial),
      preCurseLevel: entry.curseLevel - 1,
      curseLevel: entry.curseLevel,
      curseBroken: false,
      bountyBroken: false,
      fullyCleansed: false,
      bountyMultBonus: 0,
      isBounty: true,
      wrongCount: entry.wrongCount
    };
  }

  const preCurseLevel = resolveCurseLevel(entry);
  const curseBroken = preCurseLevel > 0;
  if (curseBroken) {
    entry.curseLevel = Math.max(0, preCurseLevel - 1);
    entry.isBounty = entry.curseLevel > 0;
  } else {
    entry.curseLevel = 0;
    entry.isBounty = false;
  }

  entry.correctCount += 1;
  entry.streak += 1;

  const previousTier = card.tier || entry.tier;
  let leveledUp = false;
  let graduated = false;

  if (entry.mastered) {
    // Already graduated: stays mastered while retaining whatever random tier was drawn
    entry.tier = 5;
  } else if (previousTier >= 5 || entry.tier >= 5) {
    entry.tier = 5;
    entry.xp = 0;
    entry.mastered = true;
    graduated = true;
    card.mastered = true;
  } else {
    entry.xp += 1;
    const needed = getRequiredXp(entry.tier, isTrial);
    if (entry.xp >= needed) {
      entry.tier += 1;
      entry.xp = 0;
      leveledUp = true;
    }
    card.tier = entry.tier;
  }

  card.xp = entry.xp;
  card.correctCount = entry.correctCount;
  card.curseLevel = entry.curseLevel;
  card.isBounty = entry.isBounty;
  card.mastered = Boolean(entry.mastered);

  const tierInfo = curseBroken ? CURSE_TIERS[Math.min(3, preCurseLevel)] : null;

  return {
    leveledUp,
    graduated,
    isMastered: Boolean(entry.mastered),
    previousTier,
    newTier: card.tier,
    xp: entry.xp,
    xpNeeded: getRequiredXp(entry.tier, isTrial),
    preCurseLevel,
    curseLevel: entry.curseLevel,
    curseBroken,
    bountyBroken: curseBroken,
    fullyCleansed: curseBroken && entry.curseLevel === 0,
    bountyMultBonus: tierInfo ? tierInfo.multFactor : 0,
    isBounty: entry.isBounty,
    wrongCount: entry.wrongCount
  };
}

/**
 * Apply Fluorescent Upgrade Pen (+1 Tier immediately, resets XP at new tier).
 */
export function applyUpgradePen(wordProgressMap, deckId, card) {
  const entry = getOrInitWordProgress(wordProgressMap, deckId, card);
  const nextTier = Math.min(5, (entry.tier || card.tier || 1) + 1);
  entry.tier = nextTier;
  entry.xp = 0;
  card.tier = nextTier;
  card.xp = 0;
  return nextTier;
}

/**
 * Weighted draw from drawPile: Curse tiers scale draw weight (2.5x / 3.5x / 5.0x).
 */
export function drawWeightedFromPile(drawPile, rng = Math.random) {
  if (!drawPile || drawPile.length === 0) return null;
  const getWeight = (c) => {
    const lvl = resolveCurseLevel(c);
    return lvl > 0 ? (CURSE_TIERS[lvl]?.drawWeight ?? 2.5) : 1;
  };
  let totalWeight = 0;
  for (let i = 0; i < drawPile.length; i++) {
    totalWeight += getWeight(drawPile[i]);
  }
  let roll = rng() * totalWeight;
  for (let i = 0; i < drawPile.length; i++) {
    roll -= getWeight(drawPile[i]);
    if (roll <= 0) {
      const [picked] = drawPile.splice(i, 1);
      return picked;
    }
  }
  return drawPile.pop();
}
