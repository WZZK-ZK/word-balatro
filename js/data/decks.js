/**
 * Vocabulary decks catalog, cet4.json async loader, schema normalizer, and custom importer.
 */

const PREFIXES = ['pre', 'pro', 'dis', 'mis', 'sub', 'con', 'com', 're', 'de', 'ex', 'in', 'im', 'un', 'ab', 'ac', 'ad', 'ap', 'en'];
const SUFFIXES = ['tion', 'sion', 'ment', 'ible', 'able', 'ous', 'ate', 'ize', 'ise', 'al', 'ic', 'ly', 'er', 'or'];

export function inferAffix(word) {
  const lower = String(word || '').toLowerCase();
  for (const suf of SUFFIXES) {
    if (lower.length > suf.length + 2 && lower.endsWith(suf)) {
      return `-${suf}`;
    }
  }
  for (const pre of PREFIXES) {
    if (lower.length > pre.length + 2 && lower.startsWith(pre)) {
      return `${pre}-`;
    }
  }
  return lower.length >= 4 ? `${lower.slice(0, 2)}-` : '';
}

export function estimateSyllables(word) {
  const m = String(word || '').toLowerCase().match(/[aeiouy]{1,2}/g);
  return m ? Math.max(1, m.length) : 1;
}

export function normalizePos(pos) {
  const raw = String(pos || 'v.').trim().toLowerCase();
  const base = raw.endsWith('.') ? raw : `${raw}.`;
  if (['v.', 'n.', 'adj.', 'adv.'].includes(base)) return base;
  if (base.startsWith('vi') || base.startsWith('vt')) return 'v.';
  return 'n.';
}

export function normalizeWordEntry(raw, fallbackTier = 1) {
  const word = String(raw.word || '').trim();
  const sentenceRaw = raw.sentence || raw.cloze || `The word "${word}" is essential in daily and academic contexts.`;
  const sentence = sentenceRaw.replace('_____', '______');
  return {
    word,
    phonetic: raw.phonetic || `/${word.toLowerCase()}/`,
    pos: normalizePos(raw.pos),
    syllables: Number.isInteger(raw.syllables) && raw.syllables >= 1 ? raw.syllables : estimateSyllables(word),
    affix: raw.affix || inferAffix(word),
    meaning: String(raw.meaning || '').trim(),
    distractors: Array.isArray(raw.distractors) ? raw.distractors.slice(0, 3) : ['其他含义 A', '其他含义 B', '其他含义 C'],
    mnemonic: raw.mnemonic ? String(raw.mnemonic).trim() : '',
    sentence,
    tier: Number(raw.tier) || fallbackTier,
    coating: raw.coating || null
  };
}

const TRIAL_WORDS = [
  { word: 'return', phonetic: '/rɪˈtɜːrn/', pos: 'v.', syllables: 2, affix: 're-', meaning: '返回；归还', distractors: ['重复；重说', '记住；想起', '拒绝；回绝'], sentence: 'Please ______ the library books before the due date.', tier: 1 },
  { word: 'repeat', phonetic: '/rɪˈpiːt/', pos: 'v.', syllables: 2, affix: 're-', meaning: '重复；重做', distractors: ['修理；修补', '报告；汇报', '替换；取代'], sentence: 'Could you please ______ that question a little more slowly?', tier: 1 },
  { word: 'review', phonetic: '/rɪˈvjuː/', pos: 'v.', syllables: 2, affix: 're-', meaning: '复习；回顾；评论', distractors: ['移除；去掉', '揭示；透露', '恢复；康复'], sentence: 'It is a great habit to ______ new words before going to sleep.', tier: 2 },
  { word: 'remind', phonetic: '/rɪˈmaɪnd/', pos: 'v.', syllables: 2, affix: 're-', meaning: '提醒；使想起', distractors: ['保持；剩余', '放松；休息', '回应；回答'], sentence: 'This song always ______ me of our summer trip.', tier: 2 },
  { word: 'prepare', phonetic: '/prɪˈper/', pos: 'v.', syllables: 2, affix: 'pre-', meaning: '准备；预备', distractors: ['假装；装作', '偏爱；更喜欢', '保护；守卫'], sentence: 'We need to ______ well for tomorrow’s presentation.', tier: 1 },
  { word: 'preview', phonetic: '/ˈpriːvjuː/', pos: 'v.', syllables: 2, affix: 'pre-', meaning: '预览；预告；预习', distractors: ['阻止；预防', '提供；供应', '证明；证实'], sentence: 'You can ______ the first chapter of the book for free.', tier: 2 },
  { word: 'prevent', phonetic: '/prɪˈvent/', pos: 'v.', syllables: 2, affix: 'pre-', meaning: '预防；阻止；防止', distractors: ['预测；预言', '呈现；赠送', '按压；催促'], sentence: 'Wearing a helmet helps ______ serious head injuries.', tier: 2 },
  { word: 'present', phonetic: '/ˈpreznt/', pos: 'n.', syllables: 2, affix: 'pre-', meaning: '礼物；现在', distractors: ['总统；校长', '压力；压强', '价格；代价'], sentence: 'She wrapped the birthday ______ in shiny golden paper.', tier: 1 },
  { word: 'action', phonetic: '/ˈækʃn/', pos: 'n.', syllables: 2, affix: '-tion', meaning: '行动；动作；情节', distractors: ['演员；男演员', '活动；活跃', '注意；注意力'], sentence: 'Quick ______ saved the team from missing the deadline.', tier: 1 },
  { word: 'option', phonetic: '/ˈɑːpʃn/', pos: 'n.', syllables: 2, affix: '-tion', meaning: '选项；选择权', distractors: ['观点；意见', '操作；手术', '机会；时机'], sentence: 'Going by subway is the fastest ______ during rush hour.', tier: 2 },
  { word: 'station', phonetic: '/ˈsteɪʃn/', pos: 'n.', syllables: 2, affix: '-tion', meaning: '车站；站；台', distractors: ['状态；国家', '雕像；塑像', '标准；水准'], sentence: 'Let’s meet at the central train ______ at nine o’clock.', tier: 1 },
  { word: 'question', phonetic: '/ˈkwestʃən/', pos: 'n.', syllables: 2, affix: '-tion', meaning: '问题；疑问', distractors: ['质量；品质', '四分之一；一刻钟', '安静；平静'], sentence: 'That is a very clever ______ that nobody expected.', tier: 1 },
  { word: 'player', phonetic: '/ˈpleɪər/', pos: 'n.', syllables: 2, affix: '-er', meaning: '玩家；选手；演奏者', distractors: ['祈祷；祈祷者', '计划；规划师', '盘子；碟子'], sentence: 'Every ______ in the tournament gave their best performance.', tier: 1 },
  { word: 'leader', phonetic: '/ˈliːdər/', pos: 'n.', syllables: 2, affix: '-er', meaning: '领导者；领袖', distractors: ['读者；读物', '学习者；初学者', '梯子；阶梯'], sentence: 'A good ______ always listens carefully to the whole team.', tier: 2 },
  { word: 'speaker', phonetic: '/ˈspiːkər/', pos: 'n.', syllables: 2, affix: '-er', meaning: '演讲者；扬声器', distractors: ['作家；作者', '工人；职员', '老师；教师'], sentence: 'The keynote ______ inspired everyone in the hall.', tier: 2 },
  { word: 'worker', phonetic: '/ˈwɜːrkər/', pos: 'n.', syllables: 2, affix: '-er', meaning: '工人；工作者', distractors: ['奇迹；奇观', '世界；地球', '作家；作者'], sentence: 'Every social ______ plays a vital role in the community.', tier: 1 },
  { word: 'focus', phonetic: '/ˈfoʊkəs/', pos: 'v.', syllables: 2, affix: 'fo-', meaning: '专注；聚焦', distractors: ['忘记；遗忘', '跟随；遵循', '强迫；迫使'], sentence: 'Turn off phone notifications to ______ on your study.', tier: 2 },
  { word: 'energy', phonetic: '/ˈenərdʒi/', pos: 'n.', syllables: 3, affix: 'en-', meaning: '能量；精力；活力', distractors: ['敌人；仇敌', '引擎；发动机', '入口；进入'], sentence: 'Solar panels turn sunlight directly into clean ______.', tier: 2 },
  { word: 'victory', phonetic: '/ˈvɪktəri/', pos: 'n.', syllables: 3, affix: 'vic-', meaning: '胜利；成功', distractors: ['受害者；牺牲品', '游客；访客', '村庄；乡村'], sentence: 'The crowd cheered loudly to celebrate their final ______.', tier: 3 },
  { word: 'legend', phonetic: '/ˈledʒənd/', pos: 'n.', syllables: 2, affix: 'leg-', meaning: '传奇；传说', distractors: ['课程；教训', '柠檬；柠檬色', '长度；长短'], sentence: 'He became a true ______ in the history of esports.', tier: 3 }
];

// Bug #4 fixed: ' ACCOMMODATE 容纳' replaced with '容纳；提供住宿'
const CET4_FALLBACK_WORDS = [
  { word: 'abandon', phonetic: '/əˈbændən/', pos: 'v.', syllables: 3, affix: 'a-', meaning: '放弃；抛弃', distractors: ['吸收；吸引', '废除；取消', '陪伴；伴随'], sentence: 'Never ______ your dreams just because the path looks steep.', tier: 1 },
  { word: 'abstract', phonetic: '/ˈæbstrækt/', pos: 'adj.', syllables: 2, affix: 'ab-', meaning: '抽象的；理论上的', distractors: ['荒谬的；可笑的', '丰富的；充裕的', '绝对的；纯粹的'], sentence: 'Mathematics often deals with highly ______ concepts.', tier: 1 },
  { word: 'accelerate', phonetic: '/əkˈseləreɪt/', pos: 'v.', syllables: 4, affix: '-ate', meaning: '加速；促进', distractors: ['积累；积聚', '容纳；提供住宿', '感激；欣赏'], sentence: 'Electric motors can ______ much faster than traditional engines.', tier: 2 },
  { word: 'accomplish', phonetic: '/əˈkɑːmplɪʃ/', pos: 'v.', syllables: 3, affix: 'ac-', meaning: '完成；实现；达到', distractors: ['陪伴；伴奏', '承认；供认', '积累；堆积'], sentence: 'She managed to ______ the entire project ahead of schedule.', tier: 1 },
  { word: 'acknowledge', phonetic: '/əkˈnɑːlɪdʒ/', pos: 'v.', syllables: 3, affix: 'ac-', meaning: '承认；致谢；确认收到', distractors: ['获得；学到', '指控；控告', '适应；改编'], sentence: 'It is important to ______ your mistakes and learn from them.', tier: 2 },
  { word: 'acquire', phonetic: '/əˈkwaɪər/', pos: 'v.', syllables: 2, affix: 'ac-', meaning: '获得；学到；购得', distractors: ['需要；要求', '询问；打听', '钦佩；赞赏'], sentence: 'Children ______ their native language naturally through immersion.', tier: 1 },
  { word: 'adapt', phonetic: '/əˈdæpt/', pos: 'v.', syllables: 2, affix: 'ad-', meaning: '适应；改编', distractors: ['收养；采纳', '调整；调节', '崇拜；爱慕'], sentence: 'Species must ______ to changing climates in order to survive.', tier: 1 },
  { word: 'adequate', phonetic: '/ˈædɪkwət/', pos: 'adj.', syllables: 3, affix: '-ate', meaning: '足够的；适当的', distractors: ['优雅的；端庄的', '精确的；准确的', '敏锐的；剧烈的'], sentence: 'The shelter provided ______ food and water for the hikers.', tier: 2 },
  { word: 'allocate', phonetic: '/ˈæləkeɪt/', pos: 'v.', syllables: 3, affix: '-ate', meaning: '分配；拨出', distractors: ['减轻；缓和', '提倡；拥护', '交替；轮流'], sentence: 'The city decided to ______ more funds to public parks.', tier: 2 },
  { word: 'ambiguous', phonetic: '/æmˈbɪɡjuəs/', pos: 'adj.', syllables: 4, affix: '-ous', meaning: '模棱两可的；含糊不清的', distractors: ['雄心勃勃的', '宏伟的；壮丽的', '匿名的；无名的'], sentence: 'His reply was deliberately ______ so nobody knew his true stance.', tier: 3 },
  { word: 'anticipate', phonetic: '/ænˈtɪsɪpeɪt/', pos: 'v.', syllables: 4, affix: '-ate', meaning: '预期；预料；期盼', distractors: ['参与；参加', '刺激；激励', '犹豫；踌躇'], sentence: 'We ______ a surge in online orders during the holiday weekend.', tier: 2 },
  { word: 'apparent', phonetic: '/əˈpærənt/', pos: 'adj.', syllables: 3, affix: 'ap-', meaning: '显而易见的；表面上的', distractors: ['透明的；清澈的', '适当的；恰当的', '永久的；永恒的'], sentence: 'It soon became ______ that the old bridge needed immediate repair.', tier: 1 },
  { word: 'appreciate', phonetic: '/əˈpriːʃieɪt/', pos: 'v.', syllables: 4, affix: '-ate', meaning: '感激；欣赏；理解', distractors: ['接近；靠近', '批准；赞成', '分配；指派'], sentence: 'I truly ______ your help during this busy week.', tier: 1 },
  { word: 'artificial', phonetic: '/ˌɑːrtɪˈfɪʃl/', pos: 'adj.', syllables: 4, affix: '-al', meaning: '人工的；人造的；虚伪的', distractors: ['有益的；有利的', '官方的；正式的', '最初的；开始的'], sentence: '______ intelligence is transforming medical diagnosis.', tier: 1 },
  { word: 'authentic', phonetic: '/ɔːˈθentɪk/', pos: 'adj.', syllables: 3, affix: '-ic', meaning: '真实的；正宗的；可信的', distractors: ['自动的；机械的', '巨大的；庞大的', '乐观的；积极的'], sentence: 'This tiny restaurant serves the most ______ Sichuan noodles in town.', tier: 2 },
  { word: 'barrier', phonetic: '/ˈbæriər/', pos: 'n.', syllables: 3, affix: 'bar-', meaning: '障碍；屏障；关卡', distractors: ['载体；搬运工', '边界；边境', '负担；重担'], sentence: 'Language should never be a ______ to genuine friendship.', tier: 1 }
];

const IELTS_WORDS = [
  { word: 'mitigate', phonetic: '/ˈmɪtɪɡeɪt/', pos: 'v.', syllables: 3, affix: '-ate', meaning: '缓和；减轻；缓解', distractors: ['迁移；移居', '模仿；模拟', '操纵；操控'], sentence: 'Planting urban trees helps ______ the heat island effect.', tier: 2 },
  { word: 'proliferate', phonetic: '/prəˈlɪfəreɪt/', pos: 'v.', syllables: 4, affix: 'pro-', meaning: '激增；迅速繁殖；扩散', distractors: ['繁荣；兴旺', '推迟；延期', '禁止；阻止'], sentence: 'Smartphones began to ______ rapidly in the early 2010s.', tier: 3 },
  { word: 'ubiquitous', phonetic: '/juːˈbɪkwɪtəs/', pos: 'adj.', syllables: 4, affix: '-ous', meaning: '无处不在的；普遍存在的', distractors: ['模棱两可的', '自发的；无意识的', '同时发生的'], sentence: 'Coffee shops have become ______ on almost every city corner.', tier: 3 },
  { word: 'scrutinize', phonetic: '/ˈskruːtənaɪz/', pos: 'v.', syllables: 3, affix: '-ize', meaning: '仔细检查；详细审查', distractors: ['批评；指责', '补贴；资助', '总结；概括'], sentence: 'Auditors will ______ every financial record before signing off.', tier: 2 },
  { word: 'plausible', phonetic: '/ˈplɔːzəbl/', pos: 'adj.', syllables: 3, affix: '-ible', meaning: '貌似合理的；可信的', distractors: ['有形的；实际的', '易受影响的', '兼容的；合得来的'], sentence: 'Her explanation sounded completely ______ to the jury.', tier: 2 },
  { word: 'deteriorate', phonetic: '/dɪˈtɪriəreɪt/', pos: 'v.', syllables: 5, affix: 'de-', meaning: '恶化；变坏；退化', distractors: ['决定；测定', '展示；演示', '偏离；背离'], sentence: 'Air quality can quickly ______ during dry winter months.', tier: 2 },
  { word: 'catalyst', phonetic: '/ˈkætəlɪst/', pos: 'n.', syllables: 3, affix: 'cat-', meaning: '催化剂；促进因素', distractors: ['灾难；大祸', '类别；范畴', '目录；一览表'], sentence: 'The new subway line acted as a ______ for neighborhood renewal.', tier: 3 },
  { word: 'pragmatic', phonetic: '/præɡˈmætɪk/', pos: 'adj.', syllables: 3, affix: '-ic', meaning: '务实的；实用主义的', distractors: ['戏剧性的；剧烈的', '系统的；有条理的', '悲观的；厌世的'], sentence: 'We need a ______ solution that works within our current budget.', tier: 2 },
  { word: 'exacerbate', phonetic: '/ɪɡˈzæsərbeɪt/', pos: 'v.', syllables: 4, affix: 'ex-', meaning: '使恶化；加剧；激怒', distractors: ['夸大；夸张', '挖掘；发掘', '评估；评价'], sentence: 'Adding more lanes sometimes fails to solve and may ______ traffic.', tier: 3 },
  { word: 'vindicate', phonetic: '/ˈvɪndɪkeɪt/', pos: 'v.', syllables: 3, affix: '-ate', meaning: '证明……清白；证实……正确', distractors: ['指示；表明', '侵犯；违背', '根除；消灭'], sentence: 'Later discoveries helped ______ the scientist’s bold theory.', tier: 3 },
  { word: 'ephemeral', phonetic: '/ɪˈfemərəl/', pos: 'adj.', syllables: 4, affix: '-al', meaning: '短暂的；转瞬即逝的', distractors: ['永恒的；永久的', '外部的；表面的', '本质的；基本的'], sentence: 'Social media trends are notoriously ______.', tier: 2 },
  { word: 'resilient', phonetic: '/rɪˈzɪliənt/', pos: 'adj.', syllables: 3, affix: 're-', meaning: '有弹性的；迅速恢复的', distractors: ['抗拒的；抵制的', '显著的；非凡的', '勉强的；不情愿的'], sentence: 'A ______ supply chain can withstand unexpected global shocks.', tier: 2 }
];

export const PRESET_DECKS = {
  trial: {
    id: 'trial',
    name: '试玩演示模式',
    tag: '⚡ 3分钟爽玩推荐',
    desc: '精选大众高频同源词缀词库（re-/pre-/-tion/-er），开局自带小丑牌与镀层体验，答对即升阶！',
    wordCount: TRIAL_WORDS.length,
    isTrial: true,
    words: TRIAL_WORDS.map(w => normalizeWordEntry(w, w.tier))
  },
  cet4: {
    id: 'cet4',
    name: '大学英语四级核心词',
    tag: '📘 CET-4 150词完整包',
    desc: '已接入 decks/cet4.json（150 词），附带词根助记与语境例句，启用 SRS 进阶与错题悬赏！',
    wordCount: 150,
    jsonUrl: new URL('../../decks/cet4.json', import.meta.url).href,
    isTrial: false,
    words: CET4_FALLBACK_WORDS.map(w => normalizeWordEntry(w, 1))
  },
  ielts: {
    id: 'ielts',
    name: '雅思 / 考研高分进阶词',
    tag: '🎓 IELTS 7.0+ 核心',
    desc: '精选雅思阅读与写作替换高分词汇，启用 SRS 进阶与错题悬赏！',
    wordCount: IELTS_WORDS.length,
    isTrial: false,
    words: IELTS_WORDS.map(w => normalizeWordEntry(w, 1))
  }
};

const loadedDeckCache = new Map();

/**
 * Load words for a deck ID. Automatically fetches cet4.json when available,
 * falling back cleanly to inline words if running offline / over file://.
 */
export async function loadDeckWords(deckId) {
  const deck = PRESET_DECKS[deckId] || PRESET_DECKS.trial;
  if (!deck.jsonUrl) {
    return { words: deck.words.map(w => ({ ...w })), usedFallback: false };
  }

  if (loadedDeckCache.has(deck.id)) {
    return { words: loadedDeckCache.get(deck.id).map(w => ({ ...w })), usedFallback: false };
  }

  if (typeof fetch === 'function') {
    try {
      const resp = await fetch(deck.jsonUrl);
      if (resp.ok) {
        const rawList = await resp.json();
        if (Array.isArray(rawList) && rawList.length > 0) {
          const normalized = rawList.map(item => normalizeWordEntry(item, 1));
          loadedDeckCache.set(deck.id, normalized);
          deck.wordCount = normalized.length;
          return { words: normalized.map(w => ({ ...w })), usedFallback: false };
        }
      }
    } catch (_) {
      // Fallback gracefully on CORS / file://
    }
  }

  return { words: deck.words.map(w => ({ ...w })), usedFallback: true };
}

/**
 * Parse user-pasted custom word lines (`word - meaning - pos - optional mnemonic`).
 */
export function parseCustomWords(rawText) {
  const lines = String(rawText || '').trim().split('\n').map(l => l.trim()).filter(Boolean);
  if (lines.length < 8) return null;

  const parsed = lines.map(line => {
    const parts = line.split(/[-—:：]/).map(s => s.trim());
    const word = (parts[0] || 'word').replace(/[^a-zA-Z-]/g, '') || 'word';
    const meaning = parts[1] || '自定义核心词汇';
    const pos = normalizePos(parts[2] || 'v.');
    const mnemonic = parts[3] || '';
    return normalizeWordEntry({
      word,
      meaning,
      pos,
      mnemonic,
      tier: 1
    }, 1);
  });

  const allMeanings = parsed.map(p => p.meaning);
  parsed.forEach((p, idx) => {
    const others = allMeanings
      .filter((_, i) => i !== idx)
      .sort(() => Math.random() - 0.5)
      .slice(0, 3);
    while (others.length < 3) others.push('其他干扰释义');
    p.distractors = others;
  });

  PRESET_DECKS.custom = {
    id: 'custom',
    name: '我的自定义词本',
    tag: '✍️ 自定义',
    desc: '用户导入的专属词牌组（支持 SRS 与错题悬赏）',
    wordCount: parsed.length,
    isTrial: false,
    words: parsed
  };

  return parsed;
}
