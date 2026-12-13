/**
 * Custom Cyber Floating Tooltip (replaces all native browser `title` tooltips).
 * Supports desktop pointer hover with viewport edge clamping, plus mobile long-press / info tap.
 */

let tooltipEl = null;
let activeTarget = null;
let longPressTimer = null;

function ensureTooltipEl() {
  if (tooltipEl) return tooltipEl;
  tooltipEl = document.createElement('div');
  tooltipEl.id = 'cyber-tooltip';
  tooltipEl.className = 'cyber-tooltip hidden';
  document.body.appendChild(tooltipEl);

  document.addEventListener('pointerdown', (e) => {
    if (activeTarget && !activeTarget.contains(e.target)) {
      hideTooltip();
    }
  });
  window.addEventListener('scroll', hideTooltip, { passive: true });
  return tooltipEl;
}

export function hideTooltip() {
  if (longPressTimer) {
    clearTimeout(longPressTimer);
    longPressTimer = null;
  }
  activeTarget = null;
  if (tooltipEl) tooltipEl.classList.add('hidden');
}

export function showTooltipAt(x, y, data) {
  if (!data || !data.title) return;
  const el = ensureTooltipEl();
  const accent = data.accent || '#00f3ff';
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

  const pad = 12;
  const rect = el.getBoundingClientRect();
  let left = x + 14;
  let top = y - rect.height - 12;

  if (left + rect.width + pad > window.innerWidth) {
    left = Math.max(pad, window.innerWidth - rect.width - pad);
  }
  if (top < pad) {
    top = Math.min(window.innerHeight - rect.height - pad, y + 18);
  }

  el.style.left = `${Math.max(pad, left)}px`;
  el.style.top = `${Math.max(pad, top)}px`;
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
    if (e.pointerType === 'touch') return;
    activeTarget = el;
    showTooltipAt(e.clientX, e.clientY, getData());
  });

  el.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' || activeTarget !== el) return;
    showTooltipAt(e.clientX, e.clientY, getData());
  });

  el.addEventListener('pointerleave', () => {
    if (activeTarget === el) hideTooltip();
  });

  if (longPressOnly) {
    el.addEventListener('touchstart', (e) => {
      if (longPressTimer) clearTimeout(longPressTimer);
      const touch = e.touches[0];
      longPressTimer = setTimeout(() => {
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
