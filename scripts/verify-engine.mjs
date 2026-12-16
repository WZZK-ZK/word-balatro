import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  BLIND_STAGES,
  CONSUMABLE_POOL,
  CURSE_TIERS,
  JOKER_POOL,
  PLANET_POOL,
  POS_STYLES,
  TIER_STYLES
} from '../js/data/catalog.js';
import { PRESET_DECKS, normalizeWordEntry } from '../js/data/decks.js';
import {
  SFX_CATALOG,
  duckBgm,
  getSfxStatus,
  isBgmEnabled,
  playCardDeselectSound,
  playCardHoverTick,
  playCardSelectSound,
  playCascadeTick,
  playCashoutTick,
  playCoinCascade,
  playDealShuffleSound,
  playExorcismBell,
  playFoleySample,
  playIgnitionPulse,
  playImpactRiser,
  playJokerPing,
  playMultSlash,
  playQteComboHit,
  playQteHeartbeat,
  playRelicSignature,
  playScoreBombHit,
  playShopPurchaseClink,
  playShopRefreshFlip,
  preloadSfxSamples,
  registerSfxBuffer,
  setBgmEnabled,
  setBgmMode,
  unregisterSfxBuffer
} from '../js/engine/audio.js';
import {
  ACCURACY_WINDOW_SIZE,
  buildSettlementPlan,
  computeAccuracyMultiplier,
  computeSwiftCritBonus,
  evaluateBaseCombo,
  evaluateSelectedCombo
} from '../js/engine/scoring.js';
import {
  assignGraduatedDrawTier,
  getRequiredXp,
  recordCardAnswer
} from '../js/engine/srs.js';
import {
  ACTIVE_RUN_DECK_SIZE,
  DAILY_WORD_CAP,
  applyPlanetCard,
  buildActiveRunDeck,
  createDefaultSave,
  gameState,
  isCurseTipSeen,
  isShopTipSeen,
  isTutorialCompleted,
  moveJokerSlot,
  saveData,
  setTutorialCompleted
} from '../js/engine/state.js';

// 1. Verify decks/cet4.json loading & normalization (150 entries)
const cet4Raw = JSON.parse(
  await readFile(new URL('../decks/cet4.json', import.meta.url), 'utf8')
);
assert.equal(cet4Raw.length, 150);
const normalizedCet4 = cet4Raw.map(w => normalizeWordEntry(w, 1));
normalizedCet4.forEach(card => {
  assert.ok(card.word && card.meaning && card.sentence.includes('______') && card.mnemonic);
});

// 2. Daily 25-word cap + POS & syllable anti-brick floor
assert.equal(DAILY_WORD_CAP, 25);
assert.equal(ACTIVE_RUN_DECK_SIZE, 25);
const active25 = buildActiveRunDeck(normalizedCet4.map((w, i) => ({ ...w, uid: `c_${i}` })), 25);
assert.equal(active25.length, 25);
assert.equal(new Set(active25.map(c => c.pos)).size, 4);
assert.equal(new Set(active25.map(c => Math.min(3, c.syllables || 1))).size, 3);

// 3. Lv.5 Graduation & Random Tier Cycle
const pMap = {};
const lv5 = { ...normalizedCet4[0], tier: 5, mastered: false, uid: 'g1' };
const grad = recordCardAnswer(pMap, 'cet4', lv5, true, false, 1);
assert.equal(grad.graduated, true);
assert.equal(lv5.mastered, true);
assert.equal(assignGraduatedDrawTier(lv5, () => 0.25), 2);
const missGrad = recordCardAnswer(pMap, 'cet4', lv5, false, false, 2);
assert.equal(missGrad.curseLevel, 1);

// 4. Multi-dim Combos + Planet Card Upgrades
const cV1 = { uid: 'v1', word: 'act', pos: 'v.', syllables: 1, tier: 1 };
const cN1 = { uid: 'n1', word: 'cat', pos: 'n.', syllables: 1, tier: 1 };
const cN2 = { uid: 'n2', word: 'beacon', pos: 'n.', syllables: 2, tier: 1 };
const cAdj3 = { uid: 'a3', word: 'beautiful', pos: 'adj.', syllables: 3, tier: 1 };
const cAdv2 = { uid: 'd2', word: 'quickly', pos: 'adv.', syllables: 2, tier: 1 };
assert.equal(evaluateBaseCombo([cV1]).id, 'gesture_solo');
assert.equal(evaluateBaseCombo([cV1, cN1]).id, 'syllable_resonance');
assert.equal(evaluateBaseCombo([cV1, cN2, cAdj3]).id, 'syllable_straight');
assert.equal(evaluateBaseCombo([cV1, cN2, cAdj3, cAdv2]).id, 'composite_spectrum');

// 5. Left-to-right Joker Order, Accuracy Mult, White-board Restraint & Late Explosion
assert.deepEqual(BLIND_STAGES.map(b => b.target), [450, 1250, 2800, 5800, 11500, 22000]);
assert.equal(computeSwiftCritBonus(1, false), 0.3);
assert.equal(computeSwiftCritBonus(6, true), 2.4);

const upgBase = evaluateBaseCombo([cV1, cN1], 0, {});
const upgAfter = evaluateBaseCombo([cV1, cN1], 0, { syllable_resonance: 2 });
assert.equal(upgAfter.chips, upgBase.chips + 32);
assert.equal(upgAfter.mult, +(upgBase.mult + 1.2).toFixed(1));

const ledger = { ...JOKER_POOL.find(j => j.id === 'j_bounty_ledger'), stacks: 3 };
const cannon = { ...JOKER_POOL.find(j => j.id === 'j_solo_cannon') };
const pA = buildSettlementPlan({
  cardResults: [{ card: cV1, preAnswerTier: 1, isCorrect: true, isSwift: false, preCurseLevel: 0 }],
  jokers: [ledger, cannon],
  recentAnswers: [true, true]
});
const pB = buildSettlementPlan({
  cardResults: [{ card: cV1, preAnswerTier: 1, isCorrect: true, isSwift: false, preCurseLevel: 0 }],
  jokers: [cannon, ledger],
  recentAnswers: [true, true]
});
assert.ok(pA.finalMult > pB.finalMult && pA.totalScore > pB.totalScore);
assert.equal(ACCURACY_WINDOW_SIZE, 10);
assert.equal(computeAccuracyMultiplier([]).mult, 1.0);
assert.equal(computeAccuracyMultiplier(Array(10).fill(false), 0, 2).mult, 0.55);
assert.equal(computeAccuracyMultiplier([false, false, false, false, false, false, true, true, true, true], 2, 2).mult, 0.65);
assert.equal(computeAccuracyMultiplier([true, true, true, true, true, true, true, false, false, false]).mult, 1.0);
assert.equal(computeAccuracyMultiplier([true, true, true, true, true, true, true, true, true, false]).mult, 1.45);
assert.equal(computeAccuracyMultiplier([true, true, true, true, true, true, true, true, true, false], 2, 2).mult, 1.8);
assert.equal(computeAccuracyMultiplier(Array(10).fill(true)).mult, 1.65);
assert.equal(computeAccuracyMultiplier(Array(10).fill(true), 2, 2).mult, 2.0);
assert.ok(computeAccuracyMultiplier([true, true, true, true, true, true, true, true, true, false], 1, 2).mult <= 0.85);
assert.ok(computeAccuracyMultiplier([true, true], 2, 2).mult < 1.65);

const earlyWhitePlan = buildSettlementPlan({
  cardResults: [
    { card: cV1, preAnswerTier: 1, isCorrect: true, isSwift: false, preCurseLevel: 0 },
    { card: cN1, preAnswerTier: 1, isCorrect: true, isSwift: false, preCurseLevel: 0 }
  ],
  jokers: [],
  recentAnswers: [true, true]
});
assert.ok(earlyWhitePlan.totalScore < 200, `Expected early white hand < 200, got ${earlyWhitePlan.totalScore}`);

const crown = { ...JOKER_POOL.find(j => j.id === 'j_mastery_crown') };
const prism = { ...JOKER_POOL.find(j => j.id === 'j_spectrum_prism') };
const lateExplosionPlan = buildSettlementPlan({
  cardResults: [
    { card: { ...cV1, tier: 3 }, preAnswerTier: 3, isCorrect: true, isSwift: false, preCurseLevel: 0 },
    { card: { ...cN2, tier: 3 }, preAnswerTier: 3, isCorrect: true, isSwift: false, preCurseLevel: 0 },
    { card: { ...cAdj3, tier: 3 }, preAnswerTier: 3, isCorrect: true, isSwift: false, preCurseLevel: 0 },
    { card: { ...cAdv2, tier: 3 }, preAnswerTier: 3, isCorrect: true, isSwift: false, preCurseLevel: 0 }
  ],
  blindIndex: 5,
  targetScore: 22000,
  jokers: [ledger, crown, prism],
  recentAnswers: Array(10).fill(true)
});
assert.ok(lateExplosionPlan.totalScore > 3000, `Expected late multiplicative build > 3000, got ${lateExplosionPlan.totalScore}`);

// 6. Catalog & Audio sanity
assert.equal(JOKER_POOL.length, 7);
assert.equal(PLANET_POOL.length, 6);
assert.equal(CONSUMABLE_POOL.length, 5);
assert.equal(typeof playScoreBombHit, 'function');
const accIdx = pA.steps.findIndex(s => s.type === 'accuracy_ignite');
assert.ok(accIdx > 0 && pA.steps.findIndex(s => s.type === 'final_explode') > accIdx);
assert.equal(typeof playIgnitionPulse, 'function');
assert.equal(typeof playShopRefreshFlip, 'function');
assert.equal(typeof playShopPurchaseClink, 'function');
assert.equal(typeof playCardHoverTick, 'function');
assert.equal(typeof isBgmEnabled, 'function');

// 7. M1 Hybrid Foley manifest & Audio exports
const sfxKeys = Object.keys(SFX_CATALOG);
assert.equal(sfxKeys.length, 15);
const sfxManifest = JSON.parse(
  await readFile(new URL('../assets/sfx/manifest.json', import.meta.url), 'utf8')
);
assert.ok(Array.isArray(sfxManifest.installed));
sfxKeys.forEach(k => assert.ok(typeof sfxManifest.samples?.[k] === 'string' && sfxManifest.samples[k].length > 0));
assert.equal(playFoleySample('chip_thock'), false);
assert.equal(getSfxStatus().totalSlots, 15);
assert.equal(typeof preloadSfxSamples, 'function');
assert.equal(typeof registerSfxBuffer, 'function');
assert.equal(typeof unregisterSfxBuffer, 'function');
assert.equal(createDefaultSave().settings.tutorialCompleted, false);
assert.equal(createDefaultSave().settings.tutorialCurseTipSeen, false);
assert.equal(createDefaultSave().settings.tutorialShopTipSeen, false);
saveData.stats.totalCorrect = 3;
assert.equal(isTutorialCompleted(), true);
saveData.stats.totalCorrect = 0;
setTutorialCompleted(true, { markEventsToo: true });
assert.equal(isCurseTipSeen(), true);
assert.equal(isShopTipSeen(), true);

console.log('ALL SYSTEM UPGRADE VERIFY CHECKS PASSED!');
