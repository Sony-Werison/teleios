// Substitui a rolagem horizontal das barras de ferramentas por um botão "»" (Mais)
// quando os controles não cabem na largura disponível.

const MORE_CHEVRON_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 7 5 5-5 5M13 7l5 5-5 5"/></svg>';

const CSS_VARS_TO_MIRROR = [
  '--surface',
  '--surface-muted',
  '--foreground',
  '--muted-foreground',
  '--border',
  '--border-strong',
  '--primary',
  '--primary-foreground',
  '--outline-color',
  '--highlight-color',
  '--paper',
  '--paper-ink',
  '--paper-soft'
];

function isDivider(el) {
  return (
    el.classList.contains('pulpit-toolbar-divider') ||
    el.classList.contains('hw-rail-sep') ||
    el.classList.contains('diagram-toolbar-divider')
  );
}

function isGroup(el) {
  return (
    el.classList.contains('toolbar-group') ||
    el.classList.contains('diagram-command-group') ||
    el.classList.contains('hw-quick-pens')
  );
}

function isControl(el) {
  if (!(el instanceof HTMLElement)) return false;
  if (el.hidden) return false;
  if (el.classList.contains('mobile-cat-trigger')) return false;
  if (el.classList.contains('mobile-cat-drawer')) return false;
  if (el.classList.contains('tb-overflow-btn')) return false;
  if (isDivider(el) || isGroup(el)) return false;
  return /^(BUTTON|LABEL|A|SELECT)$/.test(el.tagName) || el.matches('.hw-tool-btn, .hw-quick-pen-btn, [role="button"]');
}

function getOrderedItems(toolbar) {
  const controls = [];
  const dividers = [];
  const groups = [];
  for (const child of toolbar.children) {
    if (child.classList.contains('tb-overflow-btn') || child.classList.contains('mobile-cat-drawer')) continue;
    if (isDivider(child)) {
      dividers.push(child);
      continue;
    }
    if (isGroup(child)) {
      groups.push(child);
      for (const inner of child.children) {
        if (isControl(inner)) controls.push({ el: inner, group: child });
      }
      continue;
    }
    if (isControl(child)) controls.push({ el: child, group: null });
  }
  return { controls, dividers, groups };
}

export function attachToolbarOverflow(toolbar, { preferDirection = 'auto', skipWhenMobileCats = true } = {}) {
  if (!toolbar || toolbar.dataset.tbOverflowInit === '1') return null;
  toolbar.dataset.tbOverflowInit = '1';

  const moreBtn = document.createElement('button');
  moreBtn.type = 'button';
  moreBtn.className = 'tb-overflow-btn';
  moreBtn.hidden = true;
  moreBtn.title = 'Mais ferramentas';
  moreBtn.setAttribute('aria-label', 'Mais ferramentas');
  moreBtn.setAttribute('aria-haspopup', 'true');
  moreBtn.setAttribute('aria-expanded', 'false');
  moreBtn.innerHTML = MORE_CHEVRON_SVG;

  let popover = null;
  let movedEntries = [];
  let hiddenControls = [];
  let isOpen = false;
  let isMeasuring = false;
  let rafId = 0;

  function ensureMoreButtonLast() {
    if (toolbar.lastElementChild !== moreBtn) {
      toolbar.append(moreBtn);
    }
  }

  function restoreMovedNodes() {
    if (!movedEntries.length) return;
    for (let i = movedEntries.length - 1; i >= 0; i--) {
      const { node, marker } = movedEntries[i];
      if (marker.parentNode) {
        marker.parentNode.insertBefore(node, marker);
        marker.remove();
      }
    }
    movedEntries = [];
  }

  function mirrorThemeVars(target) {
    const computed = getComputedStyle(toolbar);
    for (const name of CSS_VARS_TO_MIRROR) {
      const val = computed.getPropertyValue(name);
      if (val && val.trim()) target.style.setProperty(name, val.trim());
    }
    const bg = computed.backgroundColor;
    if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') {
      target.style.backgroundColor = bg;
    }
    target.classList.toggle('is-dark', document.body.classList.contains('dark-theme'));
  }

  function positionPopover() {
    if (!popover || !isOpen) return;
    const btnRect = moreBtn.getBoundingClientRect();
    const tbRect = toolbar.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 8;

    popover.style.maxWidth = `${Math.max(160, Math.min(360, vw - margin * 2))}px`;
    const popRect = popover.getBoundingClientRect();

    let dir = preferDirection;
    if (dir === 'auto') {
      const spaceBelow = vh - Math.max(btnRect.bottom, tbRect.bottom) - margin;
      const spaceAbove = Math.min(btnRect.top, tbRect.top) - margin;
      dir = spaceBelow >= popRect.height + 6 || spaceBelow >= spaceAbove ? 'below' : 'above';
    }

    let top = dir === 'below'
      ? Math.max(btnRect.bottom, tbRect.bottom) + 6
      : Math.min(btnRect.top, tbRect.top) - popRect.height - 6;
    top = Math.max(margin, Math.min(vh - popRect.height - margin, top));

    let left = btnRect.right - popRect.width;
    left = Math.max(margin, Math.min(vw - popRect.width - margin, left));

    popover.style.top = `${Math.round(top)}px`;
    popover.style.left = `${Math.round(left)}px`;
    popover.dataset.dir = dir;
  }

  function closePopover() {
    if (!isOpen) return;
    isOpen = false;
    moreBtn.setAttribute('aria-expanded', 'false');
    moreBtn.classList.remove('is-open');
    restoreMovedNodes();
    if (popover) {
      popover.remove();
      popover = null;
    }
    document.removeEventListener('pointerdown', onOutsidePointerDown, true);
    document.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('scroll', onWindowScroll, true);
    scheduleMeasure();
  }

  function openPopover() {
    if (isOpen || !hiddenControls.length) return;
    isOpen = true;
    moreBtn.setAttribute('aria-expanded', 'true');
    moreBtn.classList.add('is-open');

    popover = document.createElement('div');
    popover.className = 'tb-overflow-popover';
    popover.setAttribute('role', 'group');
    popover.setAttribute('aria-label', 'Mais ferramentas');
    mirrorThemeVars(popover);

    movedEntries = [];
    for (const el of hiddenControls) {
      if (!el.isConnected || !el.parentNode) continue;
      const marker = document.createComment('tb-slot');
      el.parentNode.insertBefore(marker, el);
      el.classList.remove('is-tb-overflow');
      popover.append(el);
      movedEntries.push({ node: el, marker });
    }

    popover.addEventListener('mousedown', event => {
      if (event.target.closest('button') && !event.target.closest('input, select')) {
        event.preventDefault();
      }
    });
    popover.addEventListener('click', event => {
      const btn = event.target.closest('button');
      if (!btn) return;
      if (btn.matches('[aria-haspopup="true"], [aria-haspopup="menu"], [popovertarget]')) {
        setTimeout(closePopover, 20);
        return;
      }
      setTimeout(closePopover, 40);
    });

    document.body.append(popover);
    positionPopover();

    document.addEventListener('pointerdown', onOutsidePointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('scroll', onWindowScroll, true);
  }

  function onOutsidePointerDown(event) {
    if (!isOpen) return;
    if (moreBtn.contains(event.target)) return;
    if (popover && popover.contains(event.target)) return;
    closePopover();
  }

  function onKeyDown(event) {
    if (event.key === 'Escape' && isOpen) {
      event.preventDefault();
      event.stopPropagation();
      closePopover();
    }
  }

  function onWindowScroll(event) {
    if (!isOpen) return;
    if (popover && popover.contains(event.target)) return;
    closePopover();
  }

  function clearOverflowState() {
    const { controls, dividers, groups } = getOrderedItems(toolbar);
    for (const { el } of controls) el.classList.remove('is-tb-overflow');
    for (const d of dividers) d.classList.remove('is-tb-overflow');
    for (const g of groups) g.classList.remove('is-tb-overflow-empty');
    hiddenControls = [];
    moreBtn.hidden = true;
    toolbar.classList.remove('has-tb-overflow');
  }

  function updateDividersAndGroups(groups) {
    for (const g of groups) {
      const hasVisible = [...g.children].some(
        child => isControl(child) && !child.classList.contains('is-tb-overflow')
      );
      g.classList.toggle('is-tb-overflow-empty', !hasVisible);
    }

    const flow = [...toolbar.children].filter(child => {
      if (child === moreBtn || child.classList.contains('mobile-cat-drawer')) return false;
      if (child.classList.contains('is-tb-overflow-empty')) return false;
      if (child.hidden) return false;
      if (isDivider(child)) return true;
      if (isGroup(child)) return true;
      if (isControl(child)) return !child.classList.contains('is-tb-overflow');
      return false;
    });

    // Esconde divisores nas pontas ou duplicados em sequência.
    for (const el of flow) {
      if (isDivider(el)) el.classList.remove('is-tb-overflow');
    }
    let seenVisible = false;
    let lastDivider = null;
    for (const el of flow) {
      if (isDivider(el)) {
        if (!seenVisible || lastDivider) {
          el.classList.add('is-tb-overflow');
        } else {
          lastDivider = el;
        }
      } else {
        seenVisible = true;
        lastDivider = null;
      }
    }
    if (lastDivider) lastDivider.classList.add('is-tb-overflow');
  }

  function measure() {
    if (isMeasuring || !toolbar.isConnected) return;
    if (isOpen) return;

    isMeasuring = true;
    try {
      ensureMoreButtonLast();

      const usesMobileCats =
        skipWhenMobileCats &&
        toolbar.dataset.mobileCatInit === '1' &&
        document.body.classList.contains('is-phone-viewport');

      const computed = getComputedStyle(toolbar);
      const isHidden = !toolbar.clientWidth || computed.display === 'none' || computed.visibility === 'hidden';
      const isWrapping = computed.flexWrap === 'wrap' || computed.flexWrap === 'wrap-reverse';

      if (usesMobileCats || isHidden || isWrapping) {
        clearOverflowState();
        return;
      }

      clearOverflowState();

      // Cabe tudo? Não exibe o botão "»".
      if (toolbar.scrollWidth <= toolbar.clientWidth + 1) {
        return;
      }

      const { controls, groups } = getOrderedItems(toolbar);
      if (!controls.length) return;

      toolbar.classList.add('has-tb-overflow');
      moreBtn.hidden = false;

      const overflowed = [];
      for (let i = controls.length - 1; i >= 0; i--) {
        if (toolbar.scrollWidth <= toolbar.clientWidth + 1) break;
        const { el } = controls[i];
        el.classList.add('is-tb-overflow');
        overflowed.unshift(el);
        updateDividersAndGroups(groups);
      }

      updateDividersAndGroups(groups);
      hiddenControls = overflowed;

      if (!hiddenControls.length) {
        moreBtn.hidden = true;
        toolbar.classList.remove('has-tb-overflow');
      }
    } finally {
      isMeasuring = false;
    }
  }

  function scheduleMeasure() {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      measure();
    });
  }

  moreBtn.addEventListener('mousedown', event => {
    event.preventDefault();
  });
  moreBtn.addEventListener('touchstart', event => {
    if (toolbar.classList.contains('scripture-quick-tools')) {
      event.stopPropagation();
    }
  }, { passive: true });
  moreBtn.addEventListener('click', event => {
    event.preventDefault();
    event.stopPropagation();
    if (isOpen) closePopover();
    else openPopover();
  });

  ensureMoreButtonLast();

  const ro = new ResizeObserver(() => {
    if (isOpen) closePopover();
    scheduleMeasure();
  });
  ro.observe(toolbar);
  if (toolbar.parentElement) ro.observe(toolbar.parentElement);

  const mo = new MutationObserver(mutations => {
    if (isMeasuring || isOpen) return;
    const relevant = mutations.some(m =>
      [...m.addedNodes, ...m.removedNodes].some(n => n !== moreBtn && n.nodeType === Node.ELEMENT_NODE)
    );
    if (relevant) scheduleMeasure();
  });
  mo.observe(toolbar, { childList: true });

  window.addEventListener('resize', () => {
    if (isOpen) closePopover();
    scheduleMeasure();
  });

  scheduleMeasure();

  return { refresh: scheduleMeasure, close: closePopover };
}
