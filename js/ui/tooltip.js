/**
 * Custom Cyber Floating Tooltip (replaces all native browser `title` tooltips).
 * Zero-reflow pointer tracking (uses transform: translate3d + cached dimensions)
 * and auto-clears/blocks when modals, DOM card rebuilds, or Spotlight Settlement are active.
 */

const MODAL_IDS = ['qte-modal', 'cashout-modal', 'endgame-modal', 'shop-modal', 'grimoire-modal', 'lobby-modal', 'quickref-modal', 'tut-welcome-modal'];

let tooltipEl = null;
let activeTarget = null;
let longPressTimer = null;
let cachedW = 240;
let cachedH = 96;
let lastRenderSig = '';
let suppressDeskUntil = 0;

function isTooltipBlockedFor(el) {
  if (document.getElementById('desk-spotlight-veil') || document.getElementById('settlement-theater')) {
    return true;
  }
  for (let i = 0; i < MODAL_IDS.length; i++) {
    const modal = document.getElementById(MODAL_IDS[i]);
    if (modal && !modal.classList.contains('hidden')) {
      if (!el || !modal.contains(el)) return true;
    }
  }
  if (performance.now() < suppressDeskUntil && el && el.closest && el.closest('#hand-container, #joker-slots, #consumable-slots')) {
    return true;
  }
  return false;
}

function ensureTooltipEl() {
  if (tooltipEl) return tooltipEl;
  tooltipEl = document.createElement('div');
  tooltipEl.id = 'cyber-tooltip';
  tooltipEl.className = 'cyber-tooltip hidden';
  document.body.appendChild(tooltipEl);

  document.addEventListener('pointerdown', (e) => {
    if (activeTarget && (!activeTarget.isConnected || !activeTarget.contains(e.target))) {
      hideTooltip();
    }
  });
  document.addEventListener('pointermove', () => {
    if (activeTarget && (!activeTarget.isConnected || isTooltipBlockedFor(activeTarget))) {
      hideTooltip();
    }
  }, { passive: true });
  window.addEventListener('scroll', hideTooltip, { passive: true });
  window.addEventListener('blur', hideTooltip);
  return tooltipEl;
}

export function hideTooltip() {
  if (longPressTimer) {
    clearTimeout(longPressTimer);
    longPressTimer = null;
  }
  activeTarget = null;
  lastRenderSig = '';
  if (tooltipEl) tooltipEl.classList.add('hidden');
}

export function suppressDeskTooltipsFor(ms = 260) {
  suppressDeskUntil = Math.max(suppressDeskUntil, performance.now() + ms);
  hideTooltip();
}

export function moveTooltipTo(x, y) {
  if (!tooltipEl || tooltipEl.classList.contains('hidden')) return;
  const pad = 12;
  let left = x + 14;
  let top = y - cachedH - 12;

  if (left + cachedW + pad > window.innerWidth) {
    left = Math.max(pad, window.innerWidth - cachedW - pad);
  }
  if (top < pad) {
    top = Math.min(window.innerHeight - cachedH - pad, y + 18);
  }

  tooltipEl.style.transform = `translate3d(${Math.round(Math.max(pad, left))}px, ${Math.round(Math.max(pad, top))}px, 0)`;
}

export function showTooltipAt(x, y, data) {
  if (!data || !data.title || isTooltipBlockedFor(activeTarget)) return;
  const el = ensureTooltipEl();
  const accent = data.accent || '#00f3ff';
  const sig = `${data.title}|${data.tag || ''}|${data.body || ''}|${data.footer || ''}|${accent}`;

  const wasHidden = el.classList.contains('hidden');
  if (sig !== lastRenderSig || wasHidden) {
    lastRenderSig = sig;
    el.style.borderColor = accent;
    el.innerHTML = `
      <div class="flex items-center justify-between gap-2 mb-1">
        <span class="text-xs font-black text-white">${data.title}</span>
        ${data.tag ? `<span class="px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0" style="background:${accent}22;color:${accent}">${data.tag}</span>` : ''}
      </div>
      ${data.body ? `<div class="text-[11px] text-slate-200 leading-relaxed">${data.body}</div>` : ''}
      ${data.footer ? `<div class="mt-1.5 pt-1 border-t border-white/10 text-[10px] font-bold text-amber-300">${data.footer}</div>` : ''}
    `;
    el.classList.remove('hidden');
    const rect = el.getBoundingClientRect();
    if (rect.width > 0) cachedW = rect.width;
    if (rect.height > 0) cachedH = rect.height;
  }

  moveTooltipTo(x, y);
}

/**
 * Attach cyber tooltip to an element.
 * @param {HTMLElement} el
 * @param {Function} getData - Returns { title, tag, body, footer, accent }
 * @param {Object} [opts]
 * @param {boolean} [opts.longPressOnlyOnTouch=false] - Use long-press on touch devices so normal tap stays fast
 */
export function attachTooltip(el, getData, opts = {}) {
  if (!el) return;
  const longPressOnly = Boolean(opts.longPressOnlyOnTouch);

  el.addEventListener('pointerenter', (e) => {
    if (e.pointerType === 'touch' || isTooltipBlockedFor(el)) return;
    activeTarget = el;
    showTooltipAt(e.clientX, e.clientY, getData());
  });

  el.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' || activeTarget !== el) return;
    if (!el.isConnected || isTooltipBlockedFor(el)) {
      hideTooltip();
      return;
    }
    moveTooltipTo(e.clientX, e.clientY);
  });

  el.addEventListener('pointerleave', () => {
    if (activeTarget === el) hideTooltip();
  });

  if (longPressOnly) {
    el.addEventListener('touchstart', (e) => {
      if (isTooltipBlockedFor(el)) return;
      if (longPressTimer) clearTimeout(longPressTimer);
      const touch = e.touches[0];
      longPressTimer = setTimeout(() => {
        if (isTooltipBlockedFor(el)) return;
        activeTarget = el;
        showTooltipAt(touch.clientX, touch.clientY, getData());
      }, 360);
    }, { passive: true });

    el.addEventListener('touchend', () => {
      if (longPressTimer) {
        clearTimeout(longPressTimer);
        longPressTimer = null;
      }
    }, { passive: true });
    el.addEventListener('touchmove', () => {
      if (longPressTimer) {
        clearTimeout(longPressTimer);
        longPressTimer = null;
      }
    }, { passive: true });
  }
}
