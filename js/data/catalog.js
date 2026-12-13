/**
 * Static game catalog: Multi-dim Combos, Archetype Jokers, Planet Cards,
 * Consumables, Element Coatings, Translucent Tier/POS Styles & Stepped Blinds.
 */

export const TIER_LABELS = {
  1: 'Lv.1 初见',
  2: 'Lv.2 熟悉',
  3: 'Lv.3 掌握',
  4: 'Lv.4 语境',
  5: 'Lv.5 宗师'
};

export const TIER_STYLES = {
  1: { bar: 'rgba(148, 163, 184, 0.35)', badgeBg: 'rgba(51, 65, 85, 0.55)', badgeText: '#e2e8f0', badgeBorder: 'rgba(148, 163, 184, 0.25)' },
  2: { bar: 'rgba(56, 189, 248, 0.45)', badgeBg: 'rgba(3, 105, 161, 0.52)', badgeText: '#bae6fd', badgeBorder: 'rgba(56, 189, 248, 0.35)' },
  3: { bar: 'rgba(34, 211, 238, 0.48)', badgeBg: 'rgba(14, 116, 144, 0.55)', badgeText: '#a5f3fc', badgeBorder: 'rgba(34, 211, 238, 0.38)' },
  4: { bar: 'rgba(99, 102, 241, 0.48)', badgeBg: 'rgba(55, 48, 163, 0.55)', badgeText: '#c7d2fe', badgeBorder: 'rgba(129, 140, 248, 0.38)' },
  5: { bar: 'linear-gradient(90deg, rgba(253,224,71,0.7), rgba(56,189,248,0.65))', badgeBg: 'rgba(250, 204, 21, 0.24)', badgeText: '#fef08a', badgeBorder: 'rgba(253, 224, 71, 0.45)' }
};

export const TIER_BASE_CHIPS = {
  1: 8,
  2: 15,
  3: 26,
  4: 42,
  5: 70
};

export const DIFFICULTY_CONFIG = {
  casual: { id: 'casual', label: '轻松', fullName: '轻松入门', targetMult: 0.75, color: '#00ff9d' },
  normal: { id: 'normal', label: '霓虹', fullName: '霓虹牌手', targetMult: 1.0, color: '#00f3ff' },
  hard: { id: 'hard', label: '地狱', fullName: '地狱词王', targetMult: 1.35, color: '#ff007f' }
};

export const POS_STYLES = {
  'v.': { label: 'v.', symbol: '◆', name: '动词', bg: 'rgba(3, 105, 161, 0.62)', border: 'rgba(56, 189, 248, 0.42)', text: '#e0f2fe' },
  'n.': { label: 'n.', symbol: '♠', name: '名词', bg: 'rgba(67, 56, 202, 0.62)', border: 'rgba(165, 180, 252, 0.42)', text: '#e0e7ff' },
  'adj.': { label: 'adj.', symbol: '♥', name: '形容词', bg: 'rgba(190, 24, 93, 0.62)', border: 'rgba(249, 168, 212, 0.42)', text: '#fce7f3' },
  'adv.': { label: 'adv.', symbol: '♣', name: '副词', bg: 'rgba(4, 120, 87, 0.62)', border: 'rgba(110, 231, 183, 0.42)', text: '#d1fae5' }
};

export const COATING_TYPES = {
  holo: {
    id: 'holo',
    name: '全息镀层',
    shortName: '全息',
    icon: '💎',
    badgeColor: '#00f3ff',
    effectText: '+25 筹码',
    desc: '答对结算时该词牌额外 +25 筹码，卡面呈现斜向霓虹全息扫光。'
  },
  foil: {
    id: 'foil',
    name: '金箔镀层',
    shortName: '金箔',
    icon: '✨',
    badgeColor: '#fbbf24',
    effectText: '+1.2x 倍率',
    desc: '答对结算时额外 +1.2x 倍率，卡面流转暖金边光。'
  },
  prism: {
    id: 'prism',
    name: '电弧棱镜',
    shortName: '棱镜',
    icon: '🔮',
    badgeColor: '#d946ef',
    effectText: '×1.5 倍率',
    desc: '答对结算时使当前总倍率乘以 ×1.5，卡面附着紫青棱镜高光。'
  }
};

export const CURSE_TIERS = {
  1: { level: 1, name: '猩红诅咒', shortName: '1层猩红', icon: '🩸', holdPenalty: 15, multFactor: 2.0, bonusChips: 0, drawWeight: 2.5, color: '#fb7185' },
  2: { level: 2, name: '暗紫深渊', shortName: '2层暗紫', icon: '🟣', holdPenalty: 25, multFactor: 3.5, bonusChips: 0, drawWeight: 3.5, color: '#c084fc' },
  3: { level: 3, name: '黑金宿敌', shortName: '3层宿敌', icon: '🔥', holdPenalty: 40, multFactor: 6.0, bonusChips: 150, drawWeight: 5.0, color: '#fbbf24' }
};

export const BOUNTY_LEDGER_MULT_PER_STACK = 1.0;
export const BOUNTY_RELAY_MULT_FACTOR = 1.8;

export const COMBO_DEFINITIONS = {
  composite_spectrum: {
    id: 'composite_spectrum',
    name: '🌟 终焉全谱交响',
    desc: '四词性+音节复合',
    baseChips: 85,
    baseMult: 5.0,
    isHighTier: true,
    planetChips: 28,
    planetMult: 1.2
  },
  composite_harmony: {
    id: 'composite_harmony',
    name: '💫 同频词阵共振',
    desc: '3+同词性同音节',
    baseChips: 70,
    baseMult: 4.0,
    isHighTier: true,
    planetChips: 24,
    planetMult: 1.0
  },
  pos_spectrum: {
    id: 'pos_spectrum',
    name: '🌈 四词性全谱系',
    desc: '四词性齐聚',
    baseChips: 60,
    baseMult: 3.4,
    isHighTier: true,
    planetChips: 22,
    planetMult: 0.9
  },
  pos_four: {
    id: 'pos_four',
    name: '🔷 四同词性重阵',
    desc: '4张同词性',
    baseChips: 52,
    baseMult: 3.0,
    isHighTier: true,
    planetChips: 20,
    planetMult: 0.8
  },
  syllable_straight: {
    id: 'syllable_straight',
    name: '📶 音节阶梯顺子',
    desc: '3+连续音节顺子',
    baseChips: 45,
    baseMult: 2.8,
    isHighTier: true,
    planetChips: 20,
    planetMult: 0.8
  },
  pos_three: {
    id: 'pos_three',
    name: '📚 同词性三条',
    desc: '3张同词性',
    baseChips: 28,
    baseMult: 2.0,
    isHighTier: false,
    planetChips: 18,
    planetMult: 0.7
  },
  syllable_resonance: {
    id: 'syllable_resonance',
    name: '🎵 音节共鸣',
    desc: '2+张同音节',
    baseChips: 20,
    baseMult: 1.6,
    isHighTier: false,
    planetChips: 16,
    planetMult: 0.6
  },
  pos_pair: {
    id: 'pos_pair',
    name: '🔗 同词性对子',
    desc: '2张同词性',
    baseChips: 14,
    baseMult: 1.4,
    isHighTier: false,
    planetChips: 15,
    planetMult: 0.6
  },
  gesture_full: {
    id: 'gesture_full',
    name: '🚀 五卡满载齐发',
    desc: '5张满载齐发',
    baseChips: 24,
    baseMult: 1.6,
    isHighTier: false,
    planetChips: 16,
    planetMult: 0.6
  },
  gesture_duo: {
    id: 'gesture_duo',
    name: '⚔️ 双子精炼',
    desc: '2张精炼出击',
    baseChips: 10,
    baseMult: 1.2,
    isHighTier: false,
    planetChips: 14,
    planetMult: 0.5
  },
  gesture_solo: {
    id: 'gesture_solo',
    name: '🎯 单张重炮',
    desc: '单张重炮出击',
    baseChips: 6,
    baseMult: 1.0,
    isHighTier: false,
    planetChips: 14,
    planetMult: 0.5
  },
  gesture_chain: {
    id: 'gesture_chain',
    name: '🔥 多词连携',
    desc: '3~4张连携出击',
    baseChips: 12,
    baseMult: 1.2,
    isHighTier: false,
    planetChips: 14,
    planetMult: 0.5
  }
};

export const JOKER_POOL = [
  { id: 'j_solo_cannon', name: '独行重炮', icon: '🎯', art: './assets/art/j_solo_cannon.webp', rarity: '稀有', archetype: '极简重炮', orderTag: '×倍', cost: 5, desc: '仅打出 1 张全对时总倍率 ×2.5；打出 2 张且全对时总倍率 ×2.0（放右侧吃满叠乘）！' },
  { id: 'j_bounty_ledger', name: '错题账本', icon: '📓', art: './assets/art/j_bounty_ledger.svg', rarity: '稀有', archetype: '深渊猎魔', orderTag: '+倍', cost: 6, desc: `本局每首次击破一个不同黑化词成长 1 层，每层 +${BOUNTY_LEDGER_MULT_PER_STACK}x 倍率（建议放左侧先加再乘）。` },
  { id: 'j_bounty_relay', name: '破盾接力棒', icon: '🔗', art: './assets/art/j_bounty_relay.webp', rarity: '稀有', archetype: '深渊猎魔', orderTag: '×倍', cost: 5, desc: `每手首次击破黑化词时，使紧接着结算的下一张答对词牌倍率 ×${BOUNTY_RELAY_MULT_FACTOR}。` },
  { id: 'j_syllable_metro', name: '节拍器大师', icon: '🥁', art: './assets/art/j_syllable_metro.svg', rarity: '普通', archetype: '音节律动', orderTag: '+筹/+倍/×倍', cost: 4, desc: '打出音节或全谱复合时，每张牌 +18 筹码与 +0.5x 倍率；若为顺子/高阶复合且全对，额外 ×1.3！' },
  { id: 'j_spectrum_prism', name: '四象调色盘', icon: '🌈', art: './assets/art/j_spectrum_prism.webp', rarity: '史诗', archetype: '四象混编', orderTag: '×倍', cost: 7, desc: '打出含 3 种不同词性且全对时总倍率 ×2.0；集齐四词性全对时 ×3.2！' },
  { id: 'j_mastery_crown', name: '宗师传承', icon: '👑', art: './assets/art/j_mastery_crown.webp', rarity: '稀有', archetype: '宗师传承', orderTag: '+倍/×倍', cost: 6, desc: '每张 Lv.3+ 或毕业词牌 +1.2x 倍率（Lv.5/毕业再 +25 筹码）；打出 2+ 张符合条件且全对时额外 ×1.5！' },
  { id: 'j_swift', name: '秒表幽灵', icon: '⏱️', art: './assets/art/j_swift.webp', rarity: '普通', archetype: '极速暴击', orderTag: '+倍', cost: 4, desc: '每次触发【极速暴击 SWIFT CRIT】，额外 +0.9x 倍率（建议放左侧喂给乘算小丑）！' }
];

export const PLANET_POOL = [
  { id: 'p_syllable_res', name: '韵律星图', shortName: '韵律星', icon: '🪐', art: './assets/art/p_syllable_res.webp', cost: 4, comboIds: ['syllable_resonance'], desc: '永久升级【🎵 音节共鸣】：+16 筹码，+0.6x 倍率。' },
  { id: 'p_syllable_str', name: '阶梯流星', shortName: '阶梯星', icon: '☄️', art: './assets/art/p_syllable_str.svg', cost: 4, comboIds: ['syllable_straight'], desc: '永久升级【📶 音节阶梯顺子】：+20 筹码，+0.8x 倍率。' },
  { id: 'p_pos_group', name: '词性星云', shortName: '词性星', icon: '🌙', art: './assets/art/p_pos_group.webp', cost: 4, comboIds: ['pos_pair', 'pos_three', 'pos_four'], desc: '永久升级全系【同词性组】(对子/三条/四条)：+15~20 筹码，+0.6~0.8x 倍率。' },
  { id: 'p_spectrum', name: '全谱星域', shortName: '全谱星', icon: '🌌', art: './assets/art/p_spectrum.webp', cost: 5, comboIds: ['pos_spectrum', 'composite_harmony', 'composite_spectrum'], desc: '永久升级【四象全谱/同频复合】高阶牌型：+22~28 筹码，+0.9~1.2x 倍率。' },
  { id: 'p_solo_duo', name: '重炮红矮星', shortName: '重炮星', icon: '🔴', art: './assets/art/p_solo_duo.webp', cost: 4, comboIds: ['gesture_solo', 'gesture_duo'], desc: '永久升级【单张重炮 / 双子精炼】：+14 筹码，+0.5x 倍率。' },
  { id: 'p_full_load', name: '齐发脉冲星', shortName: '齐发星', icon: '⚡', art: './assets/art/p_full_load.svg', cost: 4, comboIds: ['gesture_full', 'gesture_chain'], desc: '永久升级【五卡满载齐发 / 多词连携】：+14~16 筹码，+0.5~0.6x 倍率。' }
];

export const CONSUMABLE_POOL = [
  { id: 'c_shift_pos', name: '变性面具', shortName: '变性面具', icon: '🎭', art: './assets/art/c_shift_pos.webp', kind: 'utility', cost: 3, desc: '将选中的 1 张手牌词性在本局内顺位转换 (v.→n.→adj.→adv.)，轻松凑齐四象或三条！' },
  { id: 'c_corrupt_ink', name: '深渊墨水', shortName: '深渊墨水', icon: '🖤', art: './assets/art/c_corrupt_ink.svg', kind: 'utility', cost: 3, desc: '主动使选中的 1 张手牌加深 1 层黑化诅咒（最高 3 层黑金宿敌），高风险博取 ×6.0 破咒爆发！' },
  { id: 'c_upgrade', name: '荧光升阶笔', shortName: '升阶笔', icon: '🖍️', art: './assets/art/c_upgrade.svg', kind: 'utility', cost: 3, desc: '使当前选中的 1~2 张词牌熟练度直接 +1 级（最高 Lv.5）！' },
  { id: 'c_coat_holo', name: '全息镀层喷雾', shortName: '全息喷雾', icon: '💎', art: './assets/art/c_coat_holo.webp', kind: 'coating', coatingId: 'holo', cost: 3, desc: '为选中的 1 张词牌永久镀上【全息镀层】（答对 +25 筹码）。' },
  { id: 'c_coat_prism', name: '电弧棱镜涂装', shortName: '棱镜涂装', icon: '🔮', art: './assets/art/c_coat_prism.svg', kind: 'coating', coatingId: 'prism', cost: 4, desc: '为选中的 1 张词牌永久镀上【电弧棱镜】（答对倍率 ×1.5）。' }
];

export const BLIND_STAGES = [
  { stage: 1, name: 'S1 · 小盲注', target: 450, reward: 4, bossRule: null },
  { stage: 2, name: 'S1 · 大盲注', target: 1250, reward: 5, bossRule: null },
  { stage: 3, name: 'S1 · 词渊BOSS', target: 2800, reward: 8, bossRule: '【单核封印】单张出牌基础倍率减半，建议凑多词或双子组合！' },
  { stage: 4, name: 'S2 · 小盲注', target: 5800, reward: 6, bossRule: null },
  { stage: 5, name: 'S2 · 大盲注', target: 11500, reward: 7, bossRule: null },
  { stage: 6, name: 'S2 · 终焉词王', target: 22000, reward: 12, bossRule: '【极速高压】阅读时间缩短 20%，答对暴击翻倍！' }
];

export const COMBO_CHEATSHEET = [
  { name: '🎯 单张 / 双子', rule: '1~2张手势 ×1.0 / ×1.2', border: 'border-slate-700', color: 'text-cyan-300' },
  { name: '🎵 音节共鸣', rule: '2+张同音节数 ×1.6+', border: 'border-cyan-500/40', color: 'text-cyan-300' },
  { name: '📚 词性对子/三条/四条', rule: '2/3/4张同词性 ×1.4~3.0', border: 'border-purple-500/40', color: 'text-purple-300' },
  { name: '📶 音节阶梯顺子', rule: '含3+连续音节 ×2.8（绝招）', border: 'border-amber-400/50', color: 'text-amber-300' },
  { name: '🌈 四词性全谱系', rule: 'v./n./adj./adv.齐聚 ×3.4', border: 'border-emerald-400/50', color: 'text-emerald-300' },
  { name: '🌟 复合频谱交响', rule: '同词同拍或全谱+音节 ×4.0~5.0', border: 'border-pink-500/50', color: 'text-pink-400' }
];
