/**
 * UI Rendering Layer: HUD, Difficulty Pills, Jokers, Consumables, Hand Cards,
 * Shop, 4-Tab Grimoire, and Deck Lobby.
 * Fixes Bug #1 (bottom pips strictly reflect syllables) & uses Cyber Tooltips instead of native `title`.
 */

import {
  BLIND_STAGES,
  BOUNTY_LEDGER_MULT_PER_STACK,
  COATING_TYPES,
  COMBO_CHEATSHEET,
  CONSUMABLE_POOL,
  CURSE_TIERS,
  DIFFICULTY_CONFIG,
  JOKER_POOL,
  PLANET_POOL,
  POS_STYLES,
  TIER_LABELS,
  TIER_STYLES
} from '../data/catalog.js';
import { PRESET_DECKS } from '../data/decks.js';
import { evaluateSelectedCombo, getCardBaseChips } from '../engine/scoring.js';
import { getRequiredXp, resolveCurseLevel } from '../engine/srs.js';
import {
  gameState,
  getSelectedCardsOrdered,
  getTargetScoreForBlind,
  isTrialDeck,
  saveData
} from '../engine/state.js';
import { attachTooltip, hideTooltip, suppressDeskTooltipsFor } from './tooltip.js';
import { syncTutorialHighlightsAfterRender } from './tutorial.js';
import { getSfxStatus, playCardHoverTick } from '../engine/audio.js';
import { clearSelectionSynergyArc, setNemesisAmbientActive, setSelectionSynergyArc } from './fx.js';

export function getTierLabel(tier) {
  return TIER_LABELS[tier] || 'Lv.1 初见';
}

function renderArtBadge(item, sizeCls, extraCls = '') {
  if (item && item.art) {
    return `<img src="${item.art}" alt="${item.name || ''}" loading="lazy" decoding="async" class="${sizeCls} rounded-lg object-cover shadow-sm border border-amber-200/15 shrink-0 ${extraCls}" />`;
  }
  return `<span class="leading-none shrink-0 ${extraCls}">${item?.icon || ''}</span>`;
}

export function renderAll(handlers) {
  const blind = BLIND_STAGES[gameState.blindIndex] || BLIND_STAGES[0];
  const targetVal = getTargetScoreForBlind();
  const deckMeta = PRESET_DECKS[gameState.deckId] || PRESET_DECKS.trial;

  const badgeEl = document.getElementById('active-deck-badge');
  if (badgeEl) badgeEl.textContent = deckMeta.name;

  document.getElementById('stage-badge').textContent = blind.name;
  document.getElementById('current-score').textContent = gameState.score;
  document.getElementById('target-score').textContent = targetVal;
  document.getElementById('hands-left').textContent = gameState.handsLeft;
  document.getElementById('discards-left').textContent = gameState.discardsLeft;
  document.getElementById('coins-count').textContent = `$${gameState.coins}`;

  const pct = Math.min(100, Math.round((gameState.score / Math.max(1, targetVal)) * 100));
  const barEl = document.getElementById('score-progress-bar');
  const trailEl = document.getElementById('score-progress-trail');
  if (barEl) barEl.style.width = `${pct}%`;
  if (trailEl) trailEl.style.width = `${pct}%`;

  const hasBoss = Boolean(blind.bossRule);
  document.body.classList.toggle('desk-boss-aura', hasBoss);
  const stageBadgeEl = document.getElementById('stage-badge');
  if (stageBadgeEl) stageBadgeEl.classList.toggle('stage-boss-wax', hasBoss);

  const bossBanner = document.getElementById('boss-banner');
  if (bossBanner) {
    if (hasBoss) {
      bossBanner.classList.remove('hidden');
      document.getElementById('boss-rule-text').textContent = blind.bossRule;
      const sealEl = document.getElementById('boss-wax-seal');
      if (sealEl && gameState.score < targetVal) {
        sealEl.classList.remove('wax-seal-broken');
      }
    } else {
      bossBanner.classList.add('hidden');
    }
  }

  const bgmBtn = document.getElementById('bgm-toggle-btn');
  if (bgmBtn) {
    const bgmOn = saveData.settings.bgmEnabled !== false;
    bgmBtn.textContent = bgmOn ? '🎵' : '🎶';
    bgmBtn.classList.toggle('opacity-45', !bgmOn);
    attachTooltip(bgmBtn, () => ({
      title: 'Synthwave 动态律动',
      tag: bgmOn ? '已开启' : '已关闭',
      body: '平时柔声低通陪伴读词，进入连击/破咒结算自动拉起律动，核爆前瞬间抽空！',
      accent: '#d946ef'
    }));
  }

  const soundBtn = document.getElementById('sound-toggle-btn');
  if (soundBtn) {
    soundBtn.textContent = saveData.settings.soundEnabled ? '🔊' : '🔇';
    attachTooltip(soundBtn, () => {
      const sfx = getSfxStatus();
      return {
        title: '双轨拟音引擎',
        tag: saveData.settings.soundEnabled
          ? (sfx.loadedCount > 0 ? `已开启 (${sfx.loadedCount}/${sfx.totalSlots} 采样)` : '已开启 · 合成器')
          : '已静音',
        body: sfx.loadedCount > 0
          ? `双轨拟音引擎 · 已加载 ${sfx.loadedCount}/${sfx.totalSlots} 个真实拟音采样（含随机音高抖动与合成器谐波回退）。`
          : '双轨拟音引擎 · 当前为程序合成器回退模式（将拟音放入 assets/sfx/ 即可自动启用真实采样）。',
        accent: '#00f3ff'
      };
    });
  }

  const quickrefBtn = document.getElementById('btn-open-quickref');
  if (quickrefBtn && !quickrefBtn.dataset.tooltipBound) {
    quickrefBtn.dataset.tooltipBound = '1';
    attachTooltip(quickrefBtn, () => ({
      title: '玩法速查 · 实战引导',
      tag: '3 条口诀',
      body: '随时查看 10 秒核心口诀，或一键重启新手实战引导。',
      accent: '#e9c46a'
    }));
  }

  renderDifficultyPills(handlers.onDifficultyChange);
  renderJokers(handlers.onSellJoker, handlers.onReorderJoker);
  renderConsumables(handlers.onUseConsumable);
  renderHand(handlers.onToggleCard);
  updateComboPreview();
}

export function renderDifficultyPills(onDifficultyChange) {
  const container = document.getElementById('difficulty-pills');
  if (!container) return;
  container.innerHTML = '';

  Object.values(DIFFICULTY_CONFIG).forEach(diff => {
    const active = gameState.difficulty === diff.id;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.difficulty = diff.id;
    btn.className = active
      ? 'px-2 sm:px-2.5 py-1 rounded-md sm:rounded-lg text-[10px] sm:text-xs font-black transition shadow-sm'
      : 'px-2 sm:px-2.5 py-1 rounded-md sm:rounded-lg text-[10px] sm:text-xs font-bold text-slate-400 hover:text-slate-200 transition';
    if (active) {
      btn.style.backgroundColor = `${diff.color}26`;
      btn.style.color = diff.color;
      btn.style.boxShadow = `inset 0 0 0 1px ${diff.color}80`;
    }
    btn.textContent = diff.label;
    btn.onclick = () => onDifficultyChange(diff.id);

    attachTooltip(btn, () => ({
      title: diff.fullName,
      tag: `目标分 ×${diff.targetMult}`,
      body: diff.id === 'casual'
        ? '盲注目标分数降低 25%，适合轻松刷词与熟悉构筑。'
        : diff.id === 'hard'
          ? '盲注目标分数提升 35%，考验词缀连击与镀层小丑配合！'
          : '标准霓虹牌手平衡曲线。',
      accent: diff.color
    }));

    container.appendChild(btn);
  });
}

export function renderJokers(onSellJoker, onReorderJoker) {
  const container = document.getElementById('joker-slots');
  document.getElementById('joker-count').textContent = `(${gameState.jokers.length}/4)`;
  container.innerHTML = '';

  for (let i = 0; i < 4; i++) {
    const joker = gameState.jokers[i];
    const slot = document.createElement('div');
    if (joker) {
      const refund = Math.max(1, Math.floor(joker.cost / 2));
      const isLedger = joker.id === 'j_bounty_ledger';
      const ledgerStacks = isLedger ? (joker.stacks ?? gameState.runBrokenBountyWords.length) : 0;
      const ledgerBonus = (ledgerStacks * BOUNTY_LEDGER_MULT_PER_STACK).toFixed(1);
      const subText = isLedger
        ? `${ledgerStacks}层 · +${ledgerBonus}x`
        : `${joker.archetype || joker.rarity}`;
      const orderTag = joker.orderTag || '+倍';
      const tagColor = orderTag.startsWith('×')
        ? 'bg-pink-500/25 text-pink-200'
        : orderTag.includes('+筹')
          ? 'bg-cyan-500/25 text-cyan-200'
          : 'bg-purple-500/25 text-purple-200';

      slot.dataset.jokerIndex = String(i);
      slot.draggable = Boolean(onReorderJoker);
      slot.className = 'bg-gradient-to-b from-[#1b1829]/95 to-[#12101c]/98 border border-amber-200/22 shadow-[0_4px_10px_rgba(0,0,0,0.52),inset_0_1px_0_rgba(243,234,216,0.10)] rounded-lg sm:rounded-xl p-1 sm:p-1.5 flex flex-col items-center justify-between text-center cursor-pointer hover:border-amber-300/70 transition relative group';
      slot.onclick = () => {
        hideTooltip();
        onSellJoker(i);
      };

      if (onReorderJoker) {
        slot.addEventListener('dragstart', (e) => {
          e.dataTransfer.setData('text/plain', String(i));
          slot.classList.add('opacity-50');
        });
        slot.addEventListener('dragend', () => {
          slot.classList.remove('opacity-50');
        });
        slot.addEventListener('dragover', (e) => {
          e.preventDefault();
        });
        slot.addEventListener('drop', (e) => {
          e.preventDefault();
          const fromIdx = Number(e.dataTransfer.getData('text/plain'));
          if (Number.isInteger(fromIdx) && fromIdx !== i) {
            hideTooltip();
            onReorderJoker(fromIdx, i);
          }
        });
      }

      const leftBtnHtml = onReorderJoker && i > 0
        ? `<button type="button" data-joker-move="left" class="px-1 rounded bg-white/10 hover:bg-cyan-500/40 text-[9px] text-slate-200 leading-tight shrink-0">◀</button>`
        : '<span class="w-3 shrink-0"></span>';
      const rightBtnHtml = onReorderJoker && i < gameState.jokers.length - 1
        ? `<button type="button" data-joker-move="right" class="px-1 rounded bg-white/10 hover:bg-cyan-500/40 text-[9px] text-slate-200 leading-tight shrink-0">▶</button>`
        : '<span class="w-3 shrink-0"></span>';

      slot.innerHTML = `
        <div class="w-full flex items-center justify-between gap-0.5 text-[8px] leading-none">
          ${leftBtnHtml}
          <span class="px-1 py-0.2 rounded font-mono-num font-black truncate ${tagColor}">${orderTag}</span>
          ${rightBtnHtml}
        </div>
        ${renderArtBadge(joker, 'w-6 h-6 sm:w-7 sm:h-7', 'mt-0.5')}
        <div class="text-[10px] sm:text-[11px] font-black text-purple-100 truncate w-full px-0.5">${joker.name}</div>
        <div class="${isLedger ? 'block text-[8px] sm:text-[9px] text-emerald-300 font-mono-num font-bold' : 'hidden sm:block text-[9px] text-purple-300/80 line-clamp-1'}">${subText}</div>
      `;

      const leftBtn = slot.querySelector('[data-joker-move="left"]');
      if (leftBtn) {
        leftBtn.onclick = (e) => {
          e.stopPropagation();
          hideTooltip();
          onReorderJoker(i, i - 1);
        };
      }
      const rightBtn = slot.querySelector('[data-joker-move="right"]');
      if (rightBtn) {
        rightBtn.onclick = (e) => {
          e.stopPropagation();
          hideTooltip();
          onReorderJoker(i, i + 1);
        };
      }

      attachTooltip(slot, () => ({
        title: `${joker.icon} ${joker.name}`,
        tag: isLedger ? `已成长 ${ledgerStacks} 层 · ${orderTag}` : `${joker.archetype || joker.rarity} · ${orderTag}`,
        body: isLedger
          ? `${joker.desc}<br><span class="text-emerald-300 font-bold">当前本局加成：+${ledgerBonus}x 倍率（${ledgerStacks} 个不同黑化词）</span>`
          : joker.desc,
        footer: `结算顺序 #${i + 1}（可用 ◀/▶ 或拖拽换位）· 点击出售 +$${refund}`,
        accent: isLedger ? '#00ff9d' : '#b829ff'
      }));
    } else {
      slot.className = 'desk-slot-indent rounded-lg sm:rounded-xl flex items-center justify-center text-amber-200/20 text-xs font-bold';
      slot.textContent = '◇';
    }
    container.appendChild(slot);
  }
}

export function renderConsumables(onUseConsumable) {
  const container = document.getElementById('consumable-slots');
  document.getElementById('consumable-count').textContent = `(${gameState.consumables.length}/2)`;
  container.innerHTML = '';

  for (let i = 0; i < 2; i++) {
    const item = gameState.consumables[i];
    const slot = document.createElement('div');
    if (item) {
      const isCoating = item.kind === 'coating';
      slot.className = `bg-gradient-to-b ${isCoating ? 'from-[#22162e]/95 to-[#13101d]/98 border-fuchsia-300/30' : 'from-[#142030]/95 to-[#10131e]/98 border-amber-200/25'} border shadow-[0_4px_10px_rgba(0,0,0,0.52),inset_0_1px_0_rgba(243,234,216,0.10)] rounded-lg sm:rounded-xl p-1 sm:p-2 flex flex-col items-center justify-center text-center cursor-pointer hover:border-amber-300 transition`;
      slot.onclick = () => {
        hideTooltip();
        onUseConsumable(i);
      };
      slot.innerHTML = `
        ${renderArtBadge(item, 'w-6 h-6 sm:w-8 sm:h-8')}
        <div class="text-[9px] sm:text-[11px] font-black ${isCoating ? 'text-fuchsia-200' : 'text-cyan-200'} truncate w-full mt-0.5">${item.shortName || item.name}</div>
      `;
      attachTooltip(slot, () => ({
        title: `${item.icon} ${item.name}`,
        tag: isCoating ? '元素镀层' : '消耗品',
        body: item.desc,
        footer: '先选中目标手牌，再点击此处使用',
        accent: isCoating ? '#d946ef' : '#00f3ff'
      }));
    } else {
      slot.className = 'desk-slot-indent rounded-lg sm:rounded-xl flex items-center justify-center text-amber-200/20 text-xs font-bold';
      slot.textContent = '◇';
    }
    container.appendChild(slot);
  }
}

function updatePhysicalDrawPile() {
  const pileEl = document.getElementById('physical-draw-pile');
  const countEl = document.getElementById('draw-pile-count');
  if (!pileEl || !countEl) return;
  const remain = Array.isArray(gameState.drawPile) ? gameState.drawPile.length : 0;
  countEl.textContent = String(remain);
  pileEl.querySelector('.draw-pile-layer-2')?.classList.toggle('hidden', remain < 6);
  pileEl.querySelector('.draw-pile-layer-3')?.classList.toggle('hidden', remain < 12);
  if (!pileEl.dataset.tooltipBound) {
    pileEl.dataset.tooltipBound = '1';
    attachTooltip(pileEl, () => ({
      title: '实体抽牌堆',
      tag: `剩余 ${gameState.drawPile.length} 张`,
      body: '发牌与补牌时从此处飞入手牌区。点击可直接打开图鉴查看本局全部词牌。',
      accent: '#d8b46a'
    }));
  }
}

export function renderHand(onToggleCard) {
  suppressDeskTooltipsFor(260);
  const container = document.getElementById('hand-container');
  document.getElementById('deck-remaining-pill').textContent = `${gameState.hand.length}/${gameState.handSize}`;
  container.innerHTML = '';

  const len = gameState.hand.length;
  const trial = isTrialDeck();
  const newlyDrawnSet = new Set(gameState.lastDrawnUids || []);
  gameState.lastDrawnUids = [];
  const newlyDrawnEls = [];

  // Outer-edge subtle red alarm vignette & rim dust ONLY when holding a 3-tier Nemesis card
  const hasNemesis = gameState.hand.some(c => resolveCurseLevel(c) >= 3);
  const alarmEl = document.getElementById('nemesis-alarm-vignette');
  if (alarmEl) {
    alarmEl.classList.toggle('hidden', !hasNemesis);
  }
  setNemesisAmbientActive(hasNemesis);

  gameState.hand.forEach((card, idx) => {
    const selOrder = gameState.selectedIds.indexOf(card.uid) + 1;
    const isSelected = selOrder > 0;
    const chips = getCardBaseChips(card);
    const coat = card.coating ? COATING_TYPES[card.coating] : null;
    const posStyle = POS_STYLES[card.pos] || POS_STYLES['n.'];
    const tierStyle = TIER_STYLES[card.tier] || TIER_STYLES[1];
    const curseLvl = resolveCurseLevel(card);
    const curseInfo = curseLvl > 0 ? CURSE_TIERS[curseLvl] : null;

    // Gentle fan arc for desktop 7-card spread
    const offset = idx - (len - 1) / 2;
    const fanRot = `${(offset * 0.95).toFixed(2)}deg`;
    const fanY = `${(offset * offset * 0.85).toFixed(1)}px`;

    const el = document.createElement('div');
    el.dataset.cardUid = card.uid;
    el.style.setProperty('--fan-rot', fanRot);
    el.style.setProperty('--fan-y', fanY);
    el.style.setProperty('--breathe-delay', `${(-idx * 0.55).toFixed(2)}s`);
    el.style.setProperty('--breathe-dur', `${(3.2 + (idx % 3) * 0.35).toFixed(2)}s`);

    const coatClass = coat ? `coating-${coat.id}` : '';
    const curseClass = curseLvl > 0 ? `curse-tier-${curseLvl}` : '';
    el.className = `word-card tier-${card.tier} ${coatClass} ${curseClass} ${isSelected ? 'selected' : ''} rounded-xl sm:rounded-2xl px-2 py-2 sm:px-3 sm:py-3 lg:px-3.5 lg:py-3 flex flex-col justify-between w-[calc(25%-6px)] sm:w-[calc(25%-9px)] aspect-[5/7] min-h-[114px] max-h-[138px] sm:min-h-[196px] sm:max-h-[252px] lg:w-auto lg:min-h-[196px] lg:max-h-[214px] xl:min-h-[216px] xl:max-h-[246px] select-none`;
    el.onclick = () => onToggleCard(card.uid);

    // Subtle 3D tilt parallax + pointer-tracked metallic specular sheen (Marvel Snap style)
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      const px = Math.max(0, Math.min(100, ((e.clientX - r.left) / Math.max(1, r.width)) * 100));
      const py = Math.max(0, Math.min(100, ((e.clientY - r.top) / Math.max(1, r.height)) * 100));
      el.style.setProperty('--shine-x', `${px.toFixed(1)}%`);
      el.style.setProperty('--shine-y', `${py.toFixed(1)}%`);
      el.style.setProperty('--shine-opacity', '1');
      if (e.pointerType !== 'mouse') return;
      const nx = (e.clientX - r.left) / r.width - 0.5;
      const ny = (e.clientY - r.top) / r.height - 0.5;
      el.style.setProperty('--tilt-x', `${(-ny * 8).toFixed(1)}deg`);
      el.style.setProperty('--tilt-y', `${(nx * 10).toFixed(1)}deg`);
    });
    el.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'mouse') playCardHoverTick();
    });
    el.addEventListener('pointerleave', () => {
      el.style.setProperty('--shine-opacity', '0');
      el.style.setProperty('--tilt-x', '0deg');
      el.style.setProperty('--tilt-y', '0deg');
    });

    // Bug #1 fix: bottom pips strictly represent syllable count (1-5)
    const syllableCount = Math.min(5, Math.max(1, card.syllables || 1));
    const dots = Array.from({ length: 5 }, (_, dotIdx) =>
      `<span class="w-1 h-1 sm:w-1.5 sm:h-1.5 rounded-full ${dotIdx < syllableCount ? 'bg-cyan-300' : 'bg-slate-700/80'}"></span>`
    ).join('');

    // SRS micro-progress indicator for formal decks (when Lv < 5)
    const xpNeeded = getRequiredXp(card.tier, trial);
    const srsBarHtml = (!trial && card.tier < 5 && xpNeeded > 1)
      ? `<div class="w-12 mx-auto mt-1 h-1 rounded-full bg-slate-800/90 overflow-hidden">
           <div class="h-full bg-cyan-400/85" style="width:${Math.min(100, Math.round(((card.xp || 0) / xpNeeded) * 100))}%"></div>
         </div>`
      : '';

    const curseTag = curseInfo
      ? `<span class="px-1 py-0.2 rounded bg-black/55 text-[9px] sm:text-[10px] font-black leading-none shrink-0" style="color:${curseInfo.color}">${curseInfo.icon}${curseLvl >= 3 ? '宿敌' : curseLvl}</span>`
      : '';
    const statusTags = [
      coat ? `<span class="text-[10px] leading-none drop-shadow" style="color:${coat.badgeColor}">${coat.icon}</span>` : '',
      curseTag
    ].filter(Boolean).join('');

    const tierFull = getTierLabel(card.tier);
    const tierShort = card.tier === 5 ? '👑Lv.5' : `Lv.${card.tier}`;
    const masteredIcon = card.mastered ? '✦' : '';
    const tierDisplayHtml = isSelected
      ? `<span class="sm:hidden">${masteredIcon}${tierShort}</span><span class="hidden sm:inline">${masteredIcon}${card.tier === 5 ? '👑 Lv.5' : `Lv.${card.tier}`}</span>`
      : `<span class="sm:hidden">${masteredIcon}${tierShort}</span><span class="hidden sm:inline">${masteredIcon}${card.tier === 5 ? '👑 ' : ''}${tierFull}</span>`;

    const orderPill = isSelected
      ? `<span data-sel-order="${selOrder}" class="px-0.5 sm:px-1.5 py-0.2 rounded bg-cyan-400 text-slate-950 font-mono-num font-black text-[8px] sm:text-[9px] shrink-0 leading-tight">#${selOrder}</span>`
      : '';

    const statusRowHtml = statusTags
      ? `<div class="flex items-center justify-center gap-1 mb-0.5 flex-wrap">${statusTags}</div>`
      : '';

    el.innerHTML = `
      <div class="flex items-center justify-between gap-0.5 sm:gap-1 text-[9px] sm:text-[10px] font-bold relative z-10">
        <div class="flex items-center gap-0.5 sm:gap-1 min-w-0">
          ${orderPill}
          <span class="${isSelected ? 'px-0.5 text-[8px]' : 'px-1 text-[9px]'} sm:px-1.5 sm:text-[10px] py-0.5 rounded font-black tracking-tight shrink-0 sm:truncate leading-none" style="background:${tierStyle.badgeBg};color:${tierStyle.badgeText}">${tierDisplayHtml}</span>
        </div>
        <span class="font-mono-num text-cyan-200 font-extrabold drop-shadow shrink-0">+${chips}</span>
      </div>

      <div class="flex-1 flex flex-col items-center justify-center gap-0.5 sm:gap-1 text-center py-1 relative z-10 min-h-0">
        ${statusRowHtml}
        <div class="card-word-text text-[12px] sm:text-[15px] font-black text-white tracking-tight break-words leading-tight px-0.5 drop-shadow">${card.word}</div>
        <div class="card-phonetic-text text-[10px] sm:text-[11px] font-mono-num text-slate-300/85 truncate max-w-full">${card.phonetic}</div>
        ${srsBarHtml}
      </div>

      <div class="flex items-center justify-between pt-1.5 sm:pt-2 border-t border-white/10 text-[9px] sm:text-[10px] relative z-10">
        <span class="px-1 sm:px-1.5 py-0.5 rounded font-mono-num font-bold whitespace-nowrap leading-none" style="background:${posStyle.bg};color:${posStyle.text}">${posStyle.symbol} ${card.pos}</span>
        <div class="flex items-center gap-0.5 shrink-0" data-syllables="${card.syllables}">${dots}</div>
      </div>
    `;

    attachTooltip(el, () => {
      const coatInfo = coat ? `${coat.icon} ${coat.name}（${coat.effectText}）` : '无元素镀层';
      const curseText = curseInfo
        ? `<br><span style="color:${curseInfo.color}" class="font-bold">${curseInfo.icon} ${curseInfo.name}：留手扣 ${curseInfo.holdPenalty}｜破咒 ${curseInfo.bonusChips ? `+${curseInfo.bonusChips} & ` : ''}×${curseInfo.multFactor}（还需答对 ${curseLvl} 次洗白）</span>`
        : '';
      const srsInfo = card.tier >= 5
        ? '已达 Lv.5 宗师'
        : trial
          ? '试玩模式：答对 1 次升阶'
          : `熟练度 ${card.xp || 0}/${xpNeeded}`;
      return {
        title: `${card.word} ${card.phonetic}`,
        tag: `${posStyle.name} · ${card.syllables} 音节`,
        body: `词缀 ${card.affix || '无'} · ${coatInfo}${curseText}${card.mnemonic ? `<br><span class="text-cyan-300/90">助记：${card.mnemonic}</span>` : ''}`,
        footer: `${srsInfo}（长按或点击“不认识”可偷看释义）`,
        accent: curseInfo ? curseInfo.color : (coat ? coat.badgeColor : posStyle.text)
      };
    }, { longPressOnlyOnTouch: true });

    container.appendChild(el);
    if (newlyDrawnSet.has(card.uid)) {
      newlyDrawnEls.push({ el, idx });
    }
  });

  updatePhysicalDrawPile();

  if (newlyDrawnEls.length > 0) {
    const pileEl = document.getElementById('physical-draw-pile');
    const cRect = container.getBoundingClientRect();
    const pRect = pileEl ? pileEl.getBoundingClientRect() : null;
    const deckCx = pRect && pRect.width > 0 ? (pRect.left + pRect.width / 2) : (cRect.right - 36);
    const deckCy = pRect && pRect.height > 0 ? (pRect.top + pRect.height / 2) : (cRect.top - 24);

    if (pileEl) {
      pileEl.classList.remove('deck-deal-kick');
      void pileEl.offsetWidth;
      pileEl.classList.add('deck-deal-kick');
      setTimeout(() => pileEl.classList.remove('deck-deal-kick'), 280);
    }

    newlyDrawnEls.forEach(({ el, idx }, dIdx) => {
      const r = el.getBoundingClientRect();
      const cardCx = r.left + r.width / 2;
      const cardCy = r.top + r.height / 2;
      const dx = Math.round(deckCx - cardCx);
      const dy = Math.round(deckCy - cardCy);
      const rot = (idx % 2 === 0 ? 1 : -1) * (14 + (dIdx % 3) * 4);
      const delayMs = dIdx * 35;

      el.style.setProperty('--deal-x', `${dx}px`);
      el.style.setProperty('--deal-y', `${dy}px`);
      el.style.setProperty('--deal-rot', `${rot}deg`);
      el.style.setProperty('--deal-delay', `${delayMs}ms`);
      el.classList.add('card-deal-fly');

      const clearFly = () => {
        el.classList.remove('card-deal-fly');
        el.style.removeProperty('--deal-x');
        el.style.removeProperty('--deal-y');
        el.style.removeProperty('--deal-rot');
        el.style.removeProperty('--deal-delay');
      };
      el.addEventListener('animationend', clearFly, { once: true });
      setTimeout(clearFly, 460 + delayMs);
    });
  }

  syncTutorialHighlightsAfterRender();
}

export function updateComboPreview() {
  const selectedCards = getSelectedCardsOrdered();
  const combo = evaluateSelectedCombo(selectedCards, gameState);

  if (selectedCards.length === 0 && gameState.lastSettlementSummary) {
    const s = gameState.lastSettlementSummary;
    document.getElementById('combo-name').textContent = s.formulaText;
    document.getElementById('combo-desc').textContent = s.topSources && s.topSources.length > 0
      ? `来源：${s.topSources.join(' · ')}`
      : '词牌结算完成';
    document.getElementById('preview-chips').textContent = s.finalChips;
    document.getElementById('preview-mult').textContent = (+s.finalMult).toFixed(1);
    const accEl = document.getElementById('preview-acc');
    const accRateEl = document.getElementById('preview-acc-rate');
    if (accEl) accEl.textContent = (+(s.accuracyMult ?? combo.accuracyMult ?? 1.0)).toFixed(2);
    if (accRateEl) {
      const sampleCount = s.accuracySampleCount ?? combo.accuracySampleCount ?? 0;
      accRateEl.textContent = sampleCount > 0 ? `ACC ${s.accuracyRate ?? combo.accuracyRate ?? 100}%` : 'ACC 新局';
    }
  } else {
    let descText = combo.desc;
    const selectedSet = new Set(selectedCards.map(c => c.uid));
    if (selectedCards.length > 0) {
      const maxSelCurse = selectedCards.reduce((m, c) => Math.max(m, resolveCurseLevel(c)), 0);
      if (maxSelCurse > 0) {
        const tInfo = CURSE_TIERS[maxSelCurse];
        descText += ` · ${tInfo.icon}×${tInfo.multFactor}${tInfo.bonusChips ? `+${tInfo.bonusChips}` : ''}`;
      }
      if (gameState.jokers.some(j => j.id === 'j_bounty_relay')) {
        const firstBountyIdx = selectedCards.findIndex(c => resolveCurseLevel(c) > 0);
        if (firstBountyIdx >= 0) {
          if (firstBountyIdx < selectedCards.length - 1) {
            descText += ` · 🔗→#${firstBountyIdx + 2}`;
          } else {
            descText += ' · 🔗末位失效';
          }
        }
      }
      const heldPenalty = gameState.hand
        .filter(c => !selectedSet.has(c.uid))
        .reduce((sum, c) => {
          const lvl = resolveCurseLevel(c);
          return sum + (lvl > 0 ? CURSE_TIERS[lvl].holdPenalty : 0);
        }, 0);
      if (heldPenalty > 0) {
        descText += ` · 留手-${heldPenalty}`;
      }
    } else {
      const heldPenaltyAll = gameState.hand.reduce((sum, c) => {
        const lvl = resolveCurseLevel(c);
        return sum + (lvl > 0 ? CURSE_TIERS[lvl].holdPenalty : 0);
      }, 0);
      if (heldPenaltyAll > 0) {
        descText = `含黑化词 · 留手最多-${heldPenaltyAll}（弃牌免扣）`;
      }
    }
    document.getElementById('combo-name').textContent = combo.name;
    document.getElementById('combo-desc').textContent = descText;
    document.getElementById('preview-chips').textContent = combo.chips;
    document.getElementById('preview-mult').textContent = combo.mult;
    const accEl = document.getElementById('preview-acc');
    const accRateEl = document.getElementById('preview-acc-rate');
    const accBox = document.getElementById('preview-acc-box');
    if (accEl) accEl.textContent = combo.accuracyMult.toFixed(2);
    if (accRateEl) accRateEl.textContent = combo.accuracySampleCount > 0 ? `ACC ${combo.accuracyRate}%` : 'ACC 新局';
    if (accBox && accEl && accRateEl) {
      const colCls = combo.accuracyTier === 'low' ? 'text-rose-400' : combo.accuracyTier === 'mid' ? 'text-amber-300' : 'text-emerald-300';
      accEl.className = `font-mono-num text-xs sm:text-lg font-black leading-tight drop-shadow-[0_0_8px_rgba(52,211,153,0.42)] ${colCls}`;
      accRateEl.className = `text-[8px] sm:text-[9px] font-bold uppercase ${colCls}`;
    }
  }
  document.getElementById('selected-count-badge').textContent = `(${selectedCards.length}/5)`;

  const hasSel = selectedCards.length > 0;
  document.getElementById('btn-play-hand').disabled = !hasSel || gameState.handsLeft <= 0;
  document.getElementById('btn-discard-hand').disabled = !hasSel || gameState.discardsLeft <= 0;
  document.getElementById('btn-hint-word').disabled = !hasSel;

  // Restrained Selection Synergy Arc & Glow
  const synergySet = new Set(combo.synergyUids || []);
  const hasSynergy = selectedCards.length >= 2 && synergySet.size >= 2 && Boolean(combo.synergyColor);
  document.querySelectorAll('.word-card').forEach(el => {
    const uid = el.dataset.cardUid;
    if (hasSynergy && synergySet.has(uid)) {
      el.classList.add('card-synergy-glow');
      el.style.setProperty('--synergy-color', combo.synergyColor);
    } else {
      el.classList.remove('card-synergy-glow');
      el.style.removeProperty('--synergy-color');
    }
  });
  if (hasSynergy) {
    setSelectionSynergyArc(combo.synergyUids, combo.synergyColor);
  } else {
    clearSelectionSynergyArc();
  }
}

export function renderShopGrid(onBuyShopItem, options = {}) {
  document.getElementById('shop-coins').textContent = gameState.coins;
  const grid = document.getElementById('shop-items-grid');
  grid.innerHTML = '';
  grid.className = 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 my-4';

  gameState.shopItems.forEach((item, idx) => {
    const isJoker = item.itemType === 'joker';
    const isPlanet = item.itemType === 'planet';
    const isCoating = item.kind === 'coating';
    const card = document.createElement('div');
    card.dataset.shopCard = String(idx);
    if (options.animateDeal) {
      card.style.animationDelay = `${idx * 55}ms`;
    }
    card.className = `rounded-2xl p-4 border flex flex-col justify-between transition ${options.animateDeal ? 'shop-card-deal ' : ''}${
      item.sold
        ? 'bg-slate-900/50 border-slate-800 opacity-45'
        : isPlanet
          ? 'bg-gradient-to-br from-[#0b1f3b] to-[#081026] border-cyan-400/55 hover:border-amber-300'
          : isCoating
            ? 'bg-gradient-to-br from-[#230b36] to-[#0d061f] border-fuchsia-400/55 hover:border-amber-300'
            : 'bg-gradient-to-br from-[#170c36] to-[#0c0620] border-purple-400/50 hover:border-amber-300'
    }`;
    const tagText = isJoker
      ? `🃏 小丑 · ${item.orderTag || item.rarity}`
      : isPlanet
        ? '🪐 行星升级'
        : isCoating
          ? '✨ 元素镀层'
          : '⚡ 改牌消耗';
    const tagClass = isJoker
      ? 'bg-purple-500/25 text-purple-200'
      : isPlanet
        ? 'bg-sky-500/25 text-sky-200'
        : isCoating
          ? 'bg-fuchsia-500/25 text-fuchsia-200'
          : 'bg-cyan-500/25 text-cyan-200';

    card.innerHTML = `
      <div>
        <div class="flex items-center justify-between mb-2">
          <span class="px-2 py-0.5 rounded text-[10px] font-black ${tagClass}">${tagText}</span>
          <span class="font-mono-num text-sm font-black text-amber-300">$${item.cost}</span>
        </div>
        <div class="my-2">${renderArtBadge(item, 'w-12 h-12 sm:w-14 sm:h-14', 'rounded-xl')}</div>
        <h3 class="text-base font-black text-white">${item.name}</h3>
        <p class="text-xs text-slate-300 mt-1 leading-relaxed">${item.desc}</p>
      </div>
      <button type="button" data-shop-buy="${idx}" ${item.sold ? 'disabled' : ''}
        class="mt-4 w-full py-2.5 rounded-xl font-black text-xs tracking-wider transition ${
          item.sold
            ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
            : 'bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 hover:brightness-110 active:scale-95'
        }">
        ${item.sold ? '已售罄' : `购买 ($${item.cost})`}
      </button>
    `;
    const btn = card.querySelector('button');
    if (btn && !item.sold) {
      btn.onclick = () => onBuyShopItem(idx);
    }
    grid.appendChild(card);
  });
}

let activeGrimoireTab = 'deck';
let grimoireSearch = '';
let grimoireTierFilter = 'all';
let resetConfirmArmed = false;

export function setGrimoireState({ tab, search, tierFilter }) {
  if (tab !== undefined) {
    activeGrimoireTab = tab;
    resetConfirmArmed = false;
  }
  if (search !== undefined) grimoireSearch = search;
  if (tierFilter !== undefined) grimoireTierFilter = tierFilter;
}

export function renderGrimoire(onResetDeckProgress) {
  const tabs = ['rules', 'deck', 'jokers', 'bounty'];
  tabs.forEach(t => {
    const btn = document.getElementById(`grimoire-tab-${t}`);
    if (!btn) return;
    if (t === activeGrimoireTab) {
      btn.className = 'px-3 py-1.5 rounded-xl bg-purple-500/30 border border-purple-400 text-purple-100 text-xs font-black transition';
    } else {
      btn.className = 'px-3 py-1.5 rounded-xl bg-slate-800/80 border border-slate-700 text-slate-300 text-xs font-bold hover:text-white transition';
    }
  });

  const inspectionDeck = gameState.fullDeck.length ? gameState.fullDeck : gameState.masterDeck;
  const activeRunUids = new Set(gameState.masterDeck.map(c => c.uid));
  const isSubsetMode = inspectionDeck.length > gameState.masterDeck.length;

  const bountyWords = inspectionDeck.filter(c => c.isBounty || (c.wrongCount || 0) > 0);
  const activeBountyCount = inspectionDeck.filter(c => c.isBounty).length;
  const bountyBadge = document.getElementById('grimoire-bounty-badge');
  if (bountyBadge) {
    if (activeBountyCount > 0) {
      bountyBadge.textContent = String(activeBountyCount);
      bountyBadge.classList.remove('hidden');
    } else {
      bountyBadge.classList.add('hidden');
    }
  }

  const controls = document.getElementById('grimoire-controls');
  const content = document.getElementById('grimoire-content');
  if (!content) return;

  if (activeGrimoireTab === 'deck') {
    controls.classList.remove('hidden');
  } else {
    controls.classList.add('hidden');
  }

  content.innerHTML = '';

  if (activeGrimoireTab === 'rules') {
    const rulesWrap = document.createElement('div');
    rulesWrap.className = 'space-y-4';
    rulesWrap.innerHTML = `
      <div>
        <h3 class="text-xs font-black text-cyan-300 uppercase tracking-wider mb-2">六大扑克词型倍率</h3>
        <div class="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
          ${COMBO_CHEATSHEET.map(c => `
            <div class="bg-slate-900/90 border ${c.border} rounded-xl p-3">
              <div class="font-black ${c.color}">${c.name}</div>
              <div class="text-slate-300 mt-0.5">${c.rule}</div>
            </div>
          `).join('')}
        </div>
      </div>
      <div>
        <h3 class="text-xs font-black text-fuchsia-300 uppercase tracking-wider mb-2">元素镀层材质（商店涂装获得）</h3>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          ${Object.values(COATING_TYPES).map(coat => `
            <div class="bg-slate-900/90 border rounded-xl p-3" style="border-color:${coat.badgeColor}55">
              <div class="flex items-center justify-between font-black" style="color:${coat.badgeColor}">
                <span>${coat.icon} ${coat.name}</span>
                <span class="font-mono-num">${coat.effectText}</span>
              </div>
              <div class="text-slate-300 mt-1 leading-relaxed">${coat.desc}</div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
    content.appendChild(rulesWrap);
    return;
  }

  if (activeGrimoireTab === 'jokers') {
    const ownedJokers = new Set(gameState.jokers.map(j => j.id));
    const ownedCons = new Set(gameState.consumables.map(c => c.id));
    const wrap = document.createElement('div');
    wrap.className = 'space-y-4';
    wrap.innerHTML = `
      <div>
        <h3 class="text-xs font-black text-purple-300 uppercase tracking-wider mb-2">小丑遗物图鉴 (${gameState.jokers.length}/4 已装备)</h3>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          ${JOKER_POOL.map(j => {
            const owned = ownedJokers.has(j.id);
            return `
              <div class="rounded-xl p-3 border ${owned ? 'bg-purple-950/50 border-purple-400' : 'bg-[#080414] border-slate-800'}">
                <div class="flex items-center justify-between gap-2">
                  <span class="flex items-center gap-2 font-black text-white text-sm min-w-0">${renderArtBadge(j, 'w-7 h-7')}<span class="truncate">${j.name}</span></span>
                  <span class="px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${owned ? 'bg-emerald-500/25 text-emerald-300' : 'bg-slate-800 text-slate-400'}">${owned ? '已装备' : `${j.rarity} · $${j.cost}`}</span>
                </div>
                <p class="text-xs text-slate-300 mt-1.5 leading-relaxed">${j.desc}</p>
              </div>
            `;
          }).join('')}
        </div>
      </div>
      <div>
        <h3 class="text-xs font-black text-cyan-300 uppercase tracking-wider mb-2">行星牌（定向永久升级牌型）</h3>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          ${PLANET_POOL.map(p => {
            const curLv = Math.max(...p.comboIds.map(cid => (gameState.comboLevels?.[cid] || 0) + 1));
            return `
              <div class="rounded-xl p-3 border border-sky-500/35 bg-[#071124]">
                <div class="flex items-center justify-between gap-2">
                  <span class="flex items-center gap-2 font-black text-white text-sm min-w-0">${renderArtBadge(p, 'w-7 h-7')}<span class="truncate">${p.name}</span></span>
                  <span class="px-2 py-0.5 rounded text-[10px] font-bold bg-sky-500/20 text-sky-300 shrink-0">Lv.${curLv} · $${p.cost}</span>
                </div>
                <p class="text-xs text-slate-300 mt-1.5 leading-relaxed">${p.desc}</p>
              </div>
            `;
          }).join('')}
        </div>
      </div>
      <div>
        <h3 class="text-xs font-black text-cyan-300 uppercase tracking-wider mb-2">改牌消耗品与元素镀层</h3>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          ${CONSUMABLE_POOL.map(c => {
            const owned = ownedCons.has(c.id);
            return `
              <div class="rounded-xl p-3 border ${owned ? 'bg-cyan-950/40 border-cyan-400' : 'bg-[#080414] border-slate-800'}">
                <div class="flex items-center justify-between gap-2">
                  <span class="flex items-center gap-2 font-black text-white text-sm min-w-0">${renderArtBadge(c, 'w-7 h-7')}<span class="truncate">${c.name}</span></span>
                  <span class="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-800 text-amber-300 shrink-0">$${c.cost}</span>
                </div>
                <p class="text-xs text-slate-300 mt-1.5 leading-relaxed">${c.desc}</p>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
    content.appendChild(wrap);
    return;
  }

  if (activeGrimoireTab === 'bounty') {
    const headerBar = document.createElement('div');
    headerBar.className = 'flex flex-wrap items-center justify-between gap-2 mb-3 bg-[#080414] border border-rose-500/30 rounded-xl p-3';
    headerBar.innerHTML = `
      <div class="text-xs text-slate-300">
        答错叠加诅咒阶梯：1层猩红(<span class="text-rose-300">留手-15/破咒×2.0</span>) → 2层暗紫(<span class="text-purple-300">-25/×3.5</span>) → 3层宿敌(<span class="text-amber-300">-40/×6.0+150</span>)，最多削减本手35%，绝不倒扣总分！
      </div>
      <button type="button" id="btn-reset-deck-progress" class="px-3 py-1.5 rounded-lg border text-xs font-bold transition ${resetConfirmArmed ? 'bg-rose-600 text-white border-rose-400' : 'bg-rose-950/50 text-rose-300 border-rose-500/40 hover:bg-rose-900/60'}">
        ${resetConfirmArmed ? '确认清空当前词库进度？' : '重置当前词库进度'}
      </button>
    `;
    content.appendChild(headerBar);

    const resetBtn = headerBar.querySelector('#btn-reset-deck-progress');
    resetBtn.onclick = () => {
      if (!resetConfirmArmed) {
        resetConfirmArmed = true;
        renderGrimoire(onResetDeckProgress);
        return;
      }
      resetConfirmArmed = false;
      onResetDeckProgress();
    };

    if (bountyWords.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'text-center py-10 text-slate-400 text-sm';
      empty.textContent = '当前词库暂无错题记录，继续保持完美连击！';
      content.appendChild(empty);
      return;
    }

    const sortedBounty = [...bountyWords].sort((a, b) =>
      resolveCurseLevel(b) - resolveCurseLevel(a) ||
      (b.wrongCount || 0) - (a.wrongCount || 0)
    );

    const grid = document.createElement('div');
    grid.className = 'grid grid-cols-1 sm:grid-cols-2 gap-2.5';
    sortedBounty.forEach(c => {
      const lvl = resolveCurseLevel(c);
      const tInfo = lvl > 0 ? CURSE_TIERS[lvl] : null;
      const card = document.createElement('div');
      card.className = `bg-[#080414] border ${lvl > 0 ? 'border-rose-500/60' : 'border-slate-800'} rounded-xl p-3`;
      card.innerHTML = `
        <div class="flex items-center justify-between gap-2">
          <span class="font-black text-white text-sm">${c.word} <span class="text-xs font-mono-num text-slate-400 font-normal">${c.phonetic}</span></span>
          <span class="px-2 py-0.5 rounded text-[10px] font-bold ${tInfo ? 'bg-rose-500/25 text-rose-200' : 'bg-emerald-500/20 text-emerald-300'}">
            ${tInfo ? `${tInfo.icon} ${tInfo.shortName} · 剩${lvl}次洗白` : `已洗白 · 曾错${c.wrongCount}次`}
          </span>
        </div>
        <div class="text-xs text-amber-300 font-bold mt-1">${c.pos} ${c.meaning}</div>
        ${c.mnemonic ? `<div class="text-[11px] text-cyan-300/90 mt-1">💡 ${c.mnemonic}</div>` : ''}
        <div class="text-[11px] text-slate-400 mt-1">${c.sentence}</div>
      `;
      grid.appendChild(card);
    });
    content.appendChild(grid);
    return;
  }

  // Tab: deck
  const trial = isTrialDeck();
  const q = grimoireSearch.trim().toLowerCase();
  const filtered = inspectionDeck
    .filter(c => {
      if (grimoireTierFilter === 'bounty') return Boolean(c.isBounty);
      if (grimoireTierFilter !== 'all') return String(c.tier) === grimoireTierFilter;
      return true;
    })
    .filter(c => !q || c.word.toLowerCase().includes(q) || c.meaning.toLowerCase().includes(q))
    .sort((a, b) => Number(activeRunUids.has(b.uid)) - Number(activeRunUids.has(a.uid)) || b.tier - a.tier || a.word.localeCompare(b.word));

  const grid = document.createElement('div');
  grid.className = 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5';
  filtered.forEach(c => {
    const posStyle = POS_STYLES[c.pos] || POS_STYLES['n.'];
    const tierStyle = TIER_STYLES[c.tier] || TIER_STYLES[1];
    const coat = c.coating ? COATING_TYPES[c.coating] : null;
    const xpNeeded = getRequiredXp(c.tier, trial);
    const srsText = c.tier >= 5 ? 'MAX' : trial ? '1次升阶' : `${c.xp || 0}/${xpNeeded}`;
    const inRunBadge = isSubsetMode && activeRunUids.has(c.uid)
      ? '<span class="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">本局</span>'
      : '';
    const masteredBadge = c.mastered
      ? '<span class="px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold">✦已毕业</span>'
      : '';

    const item = document.createElement('div');
    item.className = 'bg-[#080414] border border-slate-800 rounded-xl p-3 flex flex-col justify-between';
    item.innerHTML = `
      <div>
        <div class="flex items-center justify-between gap-1">
          <span class="font-black text-white text-sm truncate">${c.word} <span class="text-xs font-mono-num text-slate-400 font-normal">${c.phonetic}</span></span>
          <span class="px-2 py-0.5 rounded text-[10px] font-black shrink-0 border" style="background:${tierStyle.badgeBg};color:${tierStyle.badgeText};border-color:${tierStyle.badgeBorder}">${c.tier === 5 ? '👑 ' : ''}${getTierLabel(c.tier)}</span>
        </div>
        <div class="flex items-center gap-1.5 mt-1 flex-wrap">
          <span class="px-1.5 py-0.2 rounded text-[10px] font-mono-num font-black border" style="background:${posStyle.bg};border-color:${posStyle.border};color:${posStyle.text}">${posStyle.symbol} ${c.pos}</span>
          <span class="text-xs text-amber-300 font-bold">${c.meaning}</span>
          ${inRunBadge}
          ${masteredBadge}
          ${coat ? `<span class="text-[10px] font-bold" style="color:${coat.badgeColor}">${coat.icon}${coat.shortName}</span>` : ''}
          ${c.isBounty ? '<span class="text-[10px] font-bold text-rose-400">🎯悬赏</span>' : ''}
        </div>
        ${c.mnemonic ? `<div class="text-[11px] text-cyan-300/90 mt-1">💡 ${c.mnemonic}</div>` : ''}
        <div class="text-[11px] text-slate-400 mt-1 line-clamp-2">${c.sentence}</div>
      </div>
      <div class="flex items-center justify-between text-[10px] text-slate-500 mt-2 pt-1.5 border-t border-slate-800/80 font-mono-num">
        <span>词缀: ${c.affix || '-'} · ${c.syllables} 音节</span>
        <span class="text-cyan-400/80">熟练度: ${srsText}</span>
      </div>
    `;
    grid.appendChild(item);
  });

  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'text-center py-8 text-slate-400 text-sm';
    empty.textContent = '没有匹配的词牌';
    content.appendChild(empty);
  } else {
    content.appendChild(grid);
  }
}

export function renderPresetDecksGrid(onSelectDeck) {
  const grid = document.getElementById('preset-decks-grid');
  grid.innerHTML = '';
  Object.values(PRESET_DECKS).forEach(deck => {
    const isActive = gameState.deckId === deck.id;
    const card = document.createElement('div');
    card.className = `bg-[#080414] border ${isActive ? 'border-emerald-400' : 'border-cyan-500/35 hover:border-cyan-300'} rounded-2xl p-4 flex flex-col justify-between transition`;
    card.innerHTML = `
      <div>
        <div class="flex items-center justify-between mb-1.5">
          <span class="px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300 text-[10px] font-black">${deck.tag}</span>
          <span class="font-mono-num text-xs text-slate-400">${deck.wordCount || deck.words.length} 词</span>
        </div>
        <h3 class="text-base font-black text-white">${deck.name}</h3>
        <p class="text-xs text-slate-300 mt-1 leading-relaxed">${deck.desc}</p>
      </div>
      <button type="button" class="mt-4 w-full py-2.5 rounded-xl bg-cyan-500/25 hover:bg-cyan-500/40 border border-cyan-400 text-cyan-200 font-black text-xs transition">
        ${isActive ? '重新开局（当前词库）' : '使用此词书开局'}
      </button>
    `;
    card.querySelector('button').onclick = () => onSelectDeck(deck.id);
    grid.appendChild(card);
  });
}
