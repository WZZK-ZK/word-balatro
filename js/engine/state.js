/**
 * Central Game State Machine & Versioned localStorage Persistence (`word_balatro_save_v1`).
 */

import {
  BLIND_STAGES,
  CONSUMABLE_POOL,
  DIFFICULTY_CONFIG,
  JOKER_POOL,
  PLANET_POOL
} from '../data/catalog.js';
import { PRESET_DECKS, loadDeckWords } from '../data/decks.js';
import {
  applyUpgradePen,
  assignGraduatedDrawTier,
  drawWeightedFromPile,
  getOrInitWordProgress,
  hydrateCardFromProgress,
  recordCardAnswer
} from './srs.js';
import { ACCURACY_WINDOW_SIZE } from './scoring.js';
import { setBgmEnabled, setSoundEnabled } from './audio.js';

export const SAVE_STORAGE_KEY = 'word_balatro_save_v1';

export function createDefaultSave() {
  return {
    version: 1,
    settings: {
      soundEnabled: true,
      bgmEnabled: true,
      autoExpandNewWords: false,
      tutorialCompleted: false,
      tutorialCurseTipSeen: false,
      tutorialShopTipSeen: false,
      difficulty: 'normal',
      activeDeckId: 'trial'
    },
    stats: {
      bestRunScore: 0,
      totalCorrect: 0,
      clearedRuns: 0
    },
    wordProgress: {}
  };
}

export function loadSaveData() {
  try {
    if (typeof localStorage === 'undefined') return createDefaultSave();
    const raw = localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return createDefaultSave();
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.version !== 1) return createDefaultSave();
    return {
      version: 1,
      settings: { ...createDefaultSave().settings, ...(parsed.settings || {}) },
      stats: { ...createDefaultSave().stats, ...(parsed.stats || {}) },
      wordProgress: parsed.wordProgress && typeof parsed.wordProgress === 'object' ? parsed.wordProgress : {}
    };
  } catch (_) {
    return createDefaultSave();
  }
}

export function persistSaveData(saveData) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(saveData));
  } catch (_) {}
}

export function shuffleArray(arr, rng = Math.random) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export const DAILY_WORD_CAP = 25;
export const ACTIVE_RUN_DECK_SIZE = DAILY_WORD_CAP;

/**
 * Curate a tight 25-card active daily deck from large vocabularies (e.g. 150-word CET-4).
 * Ensures balanced POS (v./n./adj./adv.) & syllable (1/2/3+) distribution to prevent hand bricking,
 * while prioritizing Bounty & progressed words without pushing past the daily 25-word cap.
 */
export function buildActiveRunDeck(fullDeck, targetSize = ACTIVE_RUN_DECK_SIZE, rng = Math.random) {
  if (!Array.isArray(fullDeck) || fullDeck.length <= targetSize) {
    return fullDeck ? [...fullDeck] : [];
  }

  const picked = [];
  const pickedUids = new Set();
  const addCard = (c) => {
    if (!c || pickedUids.has(c.uid) || picked.length >= targetSize) return false;
    pickedUids.add(c.uid);
    picked.push(c);
    return true;
  };

  const prioritized = (list) => {
    const shuffled = shuffleArray(list, rng);
    return shuffled.sort((a, b) => {
      const scoreA = (a.isBounty ? 4 : 0) + (a.tier >= 2 || (a.xp || 0) > 0 ? 2 : 0);
      const scoreB = (b.isBounty ? 4 : 0) + (b.tier >= 2 || (b.xp || 0) > 0 ? 2 : 0);
      return scoreB - scoreA;
    });
  };

  // 1. Reserve POS distribution floor (v., n., adj., adv. up to 3 each if available)
  ['v.', 'n.', 'adj.', 'adv.'].forEach(pos => {
    const bucket = prioritized(fullDeck.filter(c => !pickedUids.has(c.uid) && c.pos === pos));
    bucket.slice(0, 3).forEach(addCard);
  });

  // 2. Reserve Syllable distribution floor (1, 2, 3+ up to 3 each if needed)
  [1, 2, 3].forEach(sylKey => {
    const currentCount = picked.filter(c => (sylKey === 3 ? (c.syllables || 1) >= 3 : (c.syllables || 1) === sylKey)).length;
    const needed = Math.max(0, 3 - currentCount);
    if (needed > 0) {
      const bucket = prioritized(fullDeck.filter(c => !pickedUids.has(c.uid) && (sylKey === 3 ? (c.syllables || 1) >= 3 : (c.syllables || 1) === sylKey)));
      bucket.slice(0, needed).forEach(addCard);
    }
  });

  // 3. Active Bounty words
  prioritized(fullDeck.filter(c => !pickedUids.has(c.uid) && c.isBounty)).slice(0, 6).forEach(addCard);

  // 4. Fill remaining slots up to targetSize (25)
  const remainder = prioritized(fullDeck.filter(c => !pickedUids.has(c.uid)));
  for (const c of remainder) {
    if (picked.length >= targetSize) break;
    addCard(c);
  }

  return picked;
}

export const saveData = loadSaveData();

export const gameState = {
  deckId: saveData.settings.activeDeckId || 'trial',
  difficulty: saveData.settings.difficulty || 'normal',
  blindIndex: 0,
  roundCounter: 0,
  score: 0,
  totalRunScore: 0,
  wordsMasteredCount: 0,
  handsLeft: 4,
  discardsLeft: 3,
  coins: 6,
  handSize: 7,
  fullDeck: [],
  masterDeck: [],
  drawPile: [],
  hand: [],
  selectedIds: [],
  jokers: [],
  consumables: [],
  shopItems: [],
  comboLevels: {},
  recentAnswers: [],
  runBrokenBountyWords: [],
  lastDrawnUids: [],
  lastSettlementSummary: null
};

export function getSelectedCardsOrdered() {
  const byUid = new Map(gameState.hand.map(c => [c.uid, c]));
  return gameState.selectedIds.map(id => byUid.get(id)).filter(Boolean);
}

export function initSettingsFromSave() {
  setSoundEnabled(saveData.settings.soundEnabled);
  setBgmEnabled(saveData.settings.bgmEnabled !== false);
}

export function isTutorialCompleted() {
  if (saveData.settings.tutorialCompleted) return true;
  // Veteran saves from prior versions with existing word or run history stay undisturbed
  if ((saveData.stats?.totalCorrect || 0) > 0) return true;
  if (saveData.wordProgress && Object.keys(saveData.wordProgress).length > 0) return true;
  return false;
}

export function setTutorialCompleted(done = true, { markEventsToo = true } = {}) {
  saveData.settings.tutorialCompleted = Boolean(done);
  if (done && markEventsToo) {
    saveData.settings.tutorialCurseTipSeen = true;
    saveData.settings.tutorialShopTipSeen = true;
  } else if (!done) {
    saveData.settings.tutorialCurseTipSeen = false;
    saveData.settings.tutorialShopTipSeen = false;
  }
  persistSaveData(saveData);
}

export function isCurseTipSeen() {
  return Boolean(saveData.settings.tutorialCurseTipSeen);
}

export function markCurseTipSeen() {
  saveData.settings.tutorialCurseTipSeen = true;
  persistSaveData(saveData);
}

export function isShopTipSeen() {
  return Boolean(saveData.settings.tutorialShopTipSeen);
}

export function markShopTipSeen() {
  saveData.settings.tutorialShopTipSeen = true;
  persistSaveData(saveData);
}

export function resetTutorialEventTips() {
  saveData.settings.tutorialCurseTipSeen = false;
  saveData.settings.tutorialShopTipSeen = false;
  persistSaveData(saveData);
}

export function getTargetScoreForBlind(blindIndex = gameState.blindIndex, difficulty = gameState.difficulty) {
  const blind = BLIND_STAGES[blindIndex] || BLIND_STAGES[0];
  const diffMult = DIFFICULTY_CONFIG[difficulty]?.targetMult ?? 1.0;
  return Math.round(blind.target * diffMult);
}

export function isTrialDeck() {
  return gameState.deckId === 'trial';
}

export async function startNewGame(deckId = 'trial') {
  const deckMeta = PRESET_DECKS[deckId] || PRESET_DECKS.trial;
  const { words, usedFallback } = await loadDeckWords(deckMeta.id);

  gameState.deckId = deckMeta.id;
  gameState.blindIndex = 0;
  gameState.roundCounter = 0;
  gameState.score = 0;
  gameState.totalRunScore = 0;
  gameState.wordsMasteredCount = 0;
  gameState.coins = deckMeta.id === 'trial' ? 8 : 6;
  gameState.selectedIds = [];
  gameState.jokers = [];
  gameState.consumables = [];
  gameState.comboLevels = {};
  gameState.recentAnswers = [];
  gameState.runBrokenBountyWords = [];
  gameState.lastDrawnUids = [];
  gameState.lastSettlementSummary = null;

  saveData.settings.activeDeckId = deckMeta.id;

  const trial = deckMeta.id === 'trial';
  if (trial) {
    // Trial mode grants starter Joker + Shift POS Mask + Upgrade Pen
    gameState.jokers.push({ ...JOKER_POOL[0] });
    gameState.consumables.push({ ...CONSUMABLE_POOL[0] });
    gameState.consumables.push({ ...CONSUMABLE_POOL[2] });
  }

  gameState.fullDeck = words.map((w, idx) => {
    const hydrated = hydrateCardFromProgress(saveData.wordProgress, deckMeta.id, w, trial);
    return {
      ...hydrated,
      coating: hydrated.coating || null,
      uid: `${deckMeta.id}_${idx}_${Math.random().toString(36).slice(2, 6)}`
    };
  });
  gameState.masterDeck = buildActiveRunDeck(gameState.fullDeck, ACTIVE_RUN_DECK_SIZE);

  persistSaveData(saveData);
  startBlind(0);

  if (trial && gameState.hand.length > 0) {
    gameState.hand[0].coating = 'holo';
    const masterRef = gameState.masterDeck.find(m => m.uid === gameState.hand[0].uid);
    if (masterRef) masterRef.coating = 'holo';
  }

  return { deckMeta, usedFallback };
}

/**
 * Guaranteed playtest preset: Trial deck with both Bounty Ledger & Bounty Relay relics equipped,
 * zeroed run growth, and 1-tier / 2-tier / 3-tier cursed cards + clean holo card in opening hand.
 */
export async function startBountyRelicDemo() {
  // Clear only trial demo entries so the 3-tier curse demo is always deterministic (never touches formal decks)
  Object.keys(saveData.wordProgress).forEach(k => {
    if (k.startsWith('trial:')) delete saveData.wordProgress[k];
  });

  const result = await startNewGame('trial');
  const ledger = JOKER_POOL.find(j => j.id === 'j_bounty_ledger');
  const relay = JOKER_POOL.find(j => j.id === 'j_bounty_relay');
  const cannon = JOKER_POOL.find(j => j.id === 'j_solo_cannon');
  gameState.runBrokenBountyWords = [];
  gameState.comboLevels = {};
  gameState.recentAnswers = [];
  gameState.jokers = [
    { ...ledger, stacks: 0 },
    { ...relay },
    { ...cannon }
  ];

  // Clear prior trial curse states first so the 3-tier sample hand is crisp and deterministic
  gameState.hand.forEach((c, idx) => {
    c.curseLevel = 0;
    c.isBounty = false;
    c.wrongCount = 0;
    c.coating = idx === 3 ? 'holo' : null;
  });

  const presetLevels = [1, 2, 3];
  presetLevels.forEach((lvl, idx) => {
    const card = gameState.hand[idx];
    if (!card) return;
    card.curseLevel = lvl;
    card.isBounty = true;
    card.wrongCount = lvl;
    const entry = getOrInitWordProgress(saveData.wordProgress, gameState.deckId, card);
    entry.curseLevel = lvl;
    entry.isBounty = true;
    entry.wrongCount = lvl;
  });

  gameState.hand.forEach(card => {
    [gameState.masterDeck, gameState.fullDeck].forEach(deck => {
      const ref = deck.find(m => m.uid === card.uid);
      if (ref) {
        ref.curseLevel = card.curseLevel;
        ref.isBounty = card.isBounty;
        ref.wrongCount = card.wrongCount;
        ref.coating = card.coating;
      }
    });
  });

  persistSaveData(saveData);
  return result;
}

export function commitBountyLedgerGrowth(newlyBrokenWords = []) {
  const existing = new Set(gameState.runBrokenBountyWords.map(w => String(w).toLowerCase()));
  newlyBrokenWords.forEach(w => {
    const key = String(w).toLowerCase();
    if (key && !existing.has(key)) {
      existing.add(key);
      gameState.runBrokenBountyWords.push(key);
    }
  });
  gameState.jokers.forEach(j => {
    if (j.id === 'j_bounty_ledger') {
      j.stacks = gameState.runBrokenBountyWords.length;
    }
  });
}

export function startBlind(blindIdx) {
  gameState.blindIndex = blindIdx;
  gameState.score = 0;
  gameState.handsLeft = 4;
  gameState.discardsLeft = 3;
  gameState.selectedIds = [];
  gameState.lastDrawnUids = [];
  gameState.lastSettlementSummary = null;
  gameState.drawPile = shuffleArray(gameState.masterDeck.map(c => ({ ...c })));
  gameState.hand = [];
  drawToFullHand();
}

export function drawToFullHand() {
  gameState.lastDrawnUids = [];
  while (gameState.hand.length < gameState.handSize) {
    if (gameState.drawPile.length === 0) {
      const inHandUids = new Set(gameState.hand.map(c => c.uid));
      const refill = gameState.masterDeck
        .filter(c => !inHandUids.has(c.uid))
        .map(c => ({ ...c }));
      if (refill.length === 0) break;
      gameState.drawPile = shuffleArray(refill);
    }
    const nextCard = drawWeightedFromPile(gameState.drawPile);
    if (nextCard) {
      if (nextCard.mastered) {
        assignGraduatedDrawTier(nextCard);
      }
      gameState.hand.push(nextCard);
      gameState.lastDrawnUids.push(nextCard.uid);
    }
  }
}

export function moveJokerSlot(fromIndex, toIndex) {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= gameState.jokers.length ||
    toIndex >= gameState.jokers.length ||
    fromIndex === toIndex
  ) {
    return false;
  }
  const [moved] = gameState.jokers.splice(fromIndex, 1);
  gameState.jokers.splice(toIndex, 0, moved);
  return true;
}

export function applyPlanetCard(planetItem) {
  if (!planetItem || !Array.isArray(planetItem.comboIds)) return [];
  planetItem.comboIds.forEach(cid => {
    gameState.comboLevels[cid] = (gameState.comboLevels[cid] || 0) + 1;
  });
  return planetItem.comboIds;
}

export function setDifficulty(val) {
  if (!DIFFICULTY_CONFIG[val]) return;
  gameState.difficulty = val;
  saveData.settings.difficulty = val;
  persistSaveData(saveData);
}

export function toggleSoundSetting() {
  const next = !saveData.settings.soundEnabled;
  saveData.settings.soundEnabled = next;
  setSoundEnabled(next);
  persistSaveData(saveData);
  return next;
}

export function toggleBgmSetting() {
  const next = !(saveData.settings.bgmEnabled !== false);
  saveData.settings.bgmEnabled = next;
  setBgmEnabled(next);
  persistSaveData(saveData);
  return next;
}

export function recordQteOutcome(card, isCorrect) {
  gameState.roundCounter += 1;
  gameState.recentAnswers.push(Boolean(isCorrect));
  if (gameState.recentAnswers.length > ACCURACY_WINDOW_SIZE) {
    gameState.recentAnswers.shift();
  }
  if (isCorrect) {
    gameState.wordsMasteredCount += 1;
    saveData.stats.totalCorrect += 1;
  }

  const outcome = recordCardAnswer(
    saveData.wordProgress,
    gameState.deckId,
    card,
    isCorrect,
    isTrialDeck(),
    gameState.roundCounter
  );

  // Sync updated fields back to masterDeck & fullDeck references
  [gameState.masterDeck, gameState.fullDeck].forEach(deck => {
    const ref = deck.find(m => m.uid === card.uid);
    if (ref) {
      ref.tier = card.tier;
      ref.xp = card.xp;
      ref.mastered = Boolean(card.mastered);
      ref.wrongCount = card.wrongCount;
      ref.correctCount = card.correctCount;
      ref.curseLevel = card.curseLevel;
      ref.isBounty = card.isBounty;
    }
  });

  persistSaveData(saveData);
  return outcome;
}

export function applyScoreToRun(totalScore) {
  gameState.score += totalScore;
  gameState.totalRunScore += totalScore;
  if (gameState.totalRunScore > saveData.stats.bestRunScore) {
    saveData.stats.bestRunScore = gameState.totalRunScore;
  }
  persistSaveData(saveData);
}

export function markRunCleared() {
  saveData.stats.clearedRuns += 1;
  persistSaveData(saveData);
}

export function resetCurrentDeckProgress() {
  const prefix = `${gameState.deckId}:`;
  Object.keys(saveData.wordProgress).forEach(k => {
    if (k.startsWith(prefix)) delete saveData.wordProgress[k];
  });
  const targetDeck = gameState.fullDeck.length ? gameState.fullDeck : gameState.masterDeck;
  targetDeck.forEach((c, idx) => {
    const baseTier = isTrialDeck() ? (PRESET_DECKS.trial.words[idx]?.tier || 1) : 1;
    c.tier = baseTier;
    c.xp = 0;
    c.mastered = false;
    c.wrongCount = 0;
    c.correctCount = 0;
    c.curseLevel = 0;
    c.isBounty = false;
  });
  gameState.hand.forEach(h => {
    const m = gameState.masterDeck.find(x => x.uid === h.uid);
    if (m) {
      h.tier = m.tier;
      h.xp = 0;
      h.mastered = false;
      h.wrongCount = 0;
      h.correctCount = 0;
      h.curseLevel = 0;
      h.isBounty = false;
    }
  });
  persistSaveData(saveData);
}

export function applyConsumableEffect(index) {
  const item = gameState.consumables[index];
  if (!item) return { ok: false, message: '道具不存在' };
  const selectedCards = getSelectedCardsOrdered();

  if (item.id === 'c_shift_pos') {
    if (selectedCards.length !== 1) {
      return { ok: false, message: '请先选中恰好 1 张手牌使用【变性面具】！', color: '#00f3ff' };
    }
    const target = selectedCards[0];
    const order = ['v.', 'n.', 'adj.', 'adv.'];
    const curIdx = order.indexOf(target.pos);
    const nextPos = order[(curIdx + 1) % order.length];
    target.pos = nextPos;
    [gameState.masterDeck, gameState.fullDeck].forEach(deck => {
      const ref = deck.find(m => m.uid === target.uid);
      if (ref) ref.pos = nextPos;
    });
    gameState.consumables.splice(index, 1);
    return { ok: true, kind: 'shift_pos', message: `🎭 【${target.word}】词性已临时转换为 ${nextPos}！`, color: '#38bdf8' };
  }

  if (item.id === 'c_corrupt_ink') {
    if (selectedCards.length !== 1) {
      return { ok: false, message: '请先选中恰好 1 张手牌施加【深渊墨水】！', color: '#c084fc' };
    }
    const target = selectedCards[0];
    const nextCurse = Math.min(3, (target.curseLevel || 0) + 1);
    target.curseLevel = nextCurse;
    target.isBounty = true;
    const entry = getOrInitWordProgress(saveData.wordProgress, gameState.deckId, target);
    entry.curseLevel = nextCurse;
    entry.isBounty = true;
    [gameState.masterDeck, gameState.fullDeck].forEach(deck => {
      const ref = deck.find(m => m.uid === target.uid);
      if (ref) {
        ref.curseLevel = nextCurse;
        ref.isBounty = true;
      }
    });
    gameState.consumables.splice(index, 1);
    persistSaveData(saveData);
    return { ok: true, kind: 'corrupt', message: `🖤 【${target.word}】已深染至 ${nextCurse} 层黑化！`, color: '#c084fc' };
  }

  if (item.id === 'c_upgrade') {
    if (selectedCards.length === 0 || selectedCards.length > 2) {
      return { ok: false, message: '请先选中 1~2 张手牌再使用【荧光升阶笔】！', color: '#00f3ff' };
    }
    selectedCards.forEach(c => {
      const nextTier = applyUpgradePen(saveData.wordProgress, gameState.deckId, c);
      [gameState.masterDeck, gameState.fullDeck].forEach(deck => {
        const ref = deck.find(m => m.uid === c.uid);
        if (ref) {
          ref.tier = nextTier;
          ref.xp = 0;
        }
      });
    });
    gameState.consumables.splice(index, 1);
    persistSaveData(saveData);
    return { ok: true, kind: 'upgrade', message: '✨ 选中的词牌已升阶！', color: '#00ff9d' };
  }

  if (item.kind === 'coating' && item.coatingId) {
    if (selectedCards.length !== 1) {
      return { ok: false, message: `请先选中恰好 1 张手牌施加【${item.shortName}】！`, color: '#d946ef' };
    }
    const target = selectedCards[0];
    target.coating = item.coatingId;
    [gameState.masterDeck, gameState.fullDeck].forEach(deck => {
      const ref = deck.find(m => m.uid === target.uid);
      if (ref) ref.coating = item.coatingId;
    });
    gameState.consumables.splice(index, 1);
    return {
      ok: true,
      kind: 'coating',
      coatingId: item.coatingId,
      message: `✨ 【${target.word}】已永久镀上 ${item.shortName}！`,
      color: '#d946ef'
    };
  }

  return { ok: false, message: '未知文具效果' };
}

export function generateShopItems() {
  const ownedIds = new Set(gameState.jokers.map(j => j.id));
  const availJokers = shuffleArray(JOKER_POOL.filter(j => !ownedIds.has(j.id))).slice(0, 2);
  const pickedPlanet = shuffleArray(PLANET_POOL).slice(0, 1);
  const pickedConsumable = shuffleArray(CONSUMABLE_POOL).slice(0, 1);
  gameState.shopItems = [
    ...availJokers.map(j => ({ ...j, itemType: 'joker', sold: false })),
    ...pickedPlanet.map(p => ({ ...p, itemType: 'planet', sold: false })),
    ...pickedConsumable.map(c => ({ ...c, itemType: 'consumable', sold: false }))
  ];
  return gameState.shopItems;
}
