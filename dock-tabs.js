// Layout de abas, divisões e pilhas (lombadas) para os painéis do sermão (#workflow-layout).
// Espelha o comportamento de tabs.js, mantendo cada .dock-pane como filho direto de #workflow-layout
// para preservar editores, rolagens, Web/Undo e contratos existentes.

const STRIP = 36;
const SPINE = 40;
const MIN_WIDTH = 220;
const MIN_HEIGHT = 170;
const COMFORT_PANE = 520;
const DIVIDER_HIT = 9;

const icon = path => `<svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
const ICONS = {
  close: icon('<path d="m7 7 10 10M17 7 7 17"/>'),
  plus: icon('<path d="M12 5v14M5 12h14"/>'),
  more: icon('<path d="m7 10 5 5 5-5"/>'),
  right: icon('<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M12 5v14"/>'),
  down: icon('<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4 12h16"/>'),
  stack: icon('<path d="M5 5v14M9 5v14"/><rect x="13" y="5" width="7" height="14" rx="1.5"/>'),
  unstack: icon('<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4 10h16"/>'),
  reopen: icon('<path d="M4 9h10a5 5 0 0 1 0 10H9"/><path d="M8 5 4 9l4 4"/>')
};

const uid = () => globalThis.crypto?.randomUUID?.().slice(0, 8) || Math.random().toString(36).slice(2, 10);
const make = (className, tag = 'div') => { const node = document.createElement(tag); node.className = className; return node; };
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

export function createDockTabsController({
  layout,
  getRecords,
  onFocusPane,
  onClosePane,
  onNewTab,
  onCanReopen,
  onReopen,
  onNotice
}) {
  if (!layout) return null;

  layout.classList.add('dock-tabs-active');

  const chromeLayer = make('dock-tabs-chrome');
  chromeLayer.setAttribute('aria-hidden', 'false');
  const dropHint = make('dock-drop-hint');
  dropHint.hidden = true;
  chromeLayer.append(dropHint);
  layout.append(chromeLayer);

  const views = new Map(); // groupId -> { root, strip, list, tools, scroller, track, spines, box }
  let tree = null;
  let focusedGroupId = '';
  let lastFocusedPaneId = '';
  let openMenu = null;
  let dragState = null;
  let resizeObserver = null;
  let titleObserver = null;
  let domObserver = null;
  let suppressingDomSync = false;
  let layoutRaf = 0;

  const newGroup = (ids = []) => ({
    type: 'group',
    id: uid(),
    tabs: ids.filter(Boolean),
    active: ids[0] || '',
    stacked: false,
    scroll: 0
  });

  const allGroups = (node = tree) => !node ? [] : node.type === 'group' ? [node] : node.children.flatMap(allGroups);
  const groupOf = paneId => allGroups().find(group => group.tabs.includes(paneId)) || null;
  const parentOf = (target, node = tree) => {
    if (!node || node.type !== 'split') return null;
    if (node.children.includes(target)) return node;
    for (const child of node.children) {
      const found = parentOf(target, child);
      if (found) return found;
    }
    return null;
  };
  const focusedGroup = () => allGroups().find(g => g.id === focusedGroupId) || allGroups()[0] || null;

  function recordMap() {
    const map = new Map();
    for (const record of getRecords()) {
      if (record?.element?.isConnected) map.set(record.id, record);
    }
    return map;
  }

  function replaceNode(node, next) {
    const parent = parentOf(node);
    if (parent) parent.children[parent.children.indexOf(node)] = next;
    else tree = next;
  }

  function removeGroup(group) {
    const parent = parentOf(group);
    if (!parent) {
      if (tree === group) tree = null;
      return;
    }
    const at = parent.children.indexOf(group);
    parent.children.splice(at, 1);
    const [freed] = parent.sizes.splice(at, 1);
    const rest = Math.max(0.0001, 1 - freed);
    parent.sizes = parent.sizes.map(size => size / rest);
    if (parent.children.length === 1) {
      const survivor = parent.children[0];
      replaceNode(parent, survivor);
      if (focusedGroupId === group.id) focusedGroupId = allGroups(survivor)[0]?.id || '';
    } else if (focusedGroupId === group.id) {
      const neighbor = parent.children[Math.max(0, at - 1)];
      focusedGroupId = allGroups(neighbor)[0]?.id || allGroups()[0]?.id || '';
    }
  }

  function splitGroupNode(group, side, ids) {
    const dir = side === 'left' || side === 'right' ? 'row' : 'column';
    const before = side === 'left' || side === 'top';
    const next = newGroup(ids);
    const parent = parentOf(group);
    if (parent?.dir === dir) {
      const at = parent.children.indexOf(group);
      const half = parent.sizes[at] / 2;
      parent.children.splice(at + (before ? 0 : 1), 0, next);
      parent.sizes.splice(at, 1, half, half);
    } else {
      replaceNode(group, {
        type: 'split',
        dir,
        sizes: [0.5, 0.5],
        children: before ? [next, group] : [group, next]
      });
    }
    focusedGroupId = next.id;
    return next;
  }

  function insertIntoGroup(paneId, group, at = group.tabs.length) {
    if (!group.tabs.includes(paneId)) {
      group.tabs.splice(clamp(at, 0, group.tabs.length), 0, paneId);
    }
    group.active = paneId;
    focusedGroupId = group.id;
  }

  function detachPane(paneId) {
    const group = groupOf(paneId);
    if (!group) return null;
    const at = group.tabs.indexOf(paneId);
    group.tabs.splice(at, 1);
    if (group.active === paneId) group.active = group.tabs[Math.min(at, group.tabs.length - 1)] || '';
    if (!group.tabs.length) removeGroup(group);
    return { groupId: group.id, at };
  }

  function pruneStale(records) {
    const removeMissing = node => {
      if (!node) return null;
      if (node.type === 'group') {
        node.tabs = node.tabs.filter(id => records.has(id));
        if (!node.tabs.length) return null;
        if (!node.tabs.includes(node.active)) node.active = node.tabs[0];
        return node;
      }
      const nextChildren = [];
      const nextSizes = [];
      node.children.forEach((child, idx) => {
        const cleaned = removeMissing(child);
        if (cleaned) {
          nextChildren.push(cleaned);
          nextSizes.push(node.sizes[idx] || 1);
        }
      });
      if (!nextChildren.length) return null;
      if (nextChildren.length === 1) return nextChildren[0];
      const total = nextSizes.reduce((a, b) => a + b, 0) || 1;
      node.children = nextChildren;
      node.sizes = nextSizes.map(size => size / total);
      return node;
    };
    tree = removeMissing(tree);
  }

  function ensureTreeCoversRecords(records) {
    pruneStale(records);
    const present = new Set(allGroups().flatMap(g => g.tabs));
    const missing = [...records.keys()].filter(id => !present.has(id));
    if (!missing.length) return;
    for (const id of missing) {
      if (!tree) {
        const g = newGroup([id]);
        tree = g;
        focusedGroupId = g.id;
      } else {
        const target = focusedGroup() || allGroups()[0];
        if (fitsSplit(views.get(target.id)?.box || layoutRect(), 'row')) {
          splitGroupNode(target, 'right', [id]);
        } else if (fitsSplit(views.get(target.id)?.box || layoutRect(), 'column')) {
          splitGroupNode(target, 'bottom', [id]);
        } else {
          insertIntoGroup(id, target);
        }
      }
    }
  }

  function layoutRect() {
    const rect = layout.getBoundingClientRect();
    return { x: 0, y: 0, width: Math.max(0, rect.width || layout.clientWidth), height: Math.max(0, rect.height || layout.clientHeight) };
  }

  function fitsSplit(box, dir) {
    const size = dir === 'row' ? box.width : box.height;
    const min = dir === 'row' ? MIN_WIDTH : MIN_HEIGHT;
    return size >= min * 2;
  }

  function getTitle(record) {
    return (record?.tab?.textContent || '').trim() || 'Painel';
  }

  function pickPreferredSide(targetGroup, preferredDir = 'row') {
    const box = views.get(targetGroup.id)?.box || layoutRect();
    if (preferredDir === 'row') {
      if (fitsSplit(box, 'row')) return 'right';
      if (fitsSplit(box, 'column')) return 'bottom';
      return null;
    }
    if (fitsSplit(box, 'column')) return 'bottom';
    if (fitsSplit(box, 'row')) return 'right';
    return null;
  }

  function syncDomOrderFromTree() {
    if (!tree) return;
    const records = recordMap();
    const desiredIds = allGroups().flatMap(g => g.tabs).filter(id => records.has(id));
    const currentPanes = [...layout.querySelectorAll(':scope > .dock-pane')];
    const currentIds = currentPanes.map(el => el.dataset.paneId);
    const sameOrder = desiredIds.length === currentIds.length && desiredIds.every((id, i) => id === currentIds[i]);
    if (sameOrder) return;
    suppressingDomSync = true;
    try {
      const anchor = chromeLayer;
      for (const id of desiredIds) {
        const el = records.get(id)?.element;
        if (el && el.parentNode === layout) layout.insertBefore(el, anchor);
      }
    } finally {
      suppressingDomSync = false;
    }
  }

  function syncTreeOrderFromDom() {
    if (!tree || suppressingDomSync) return;
    const records = recordMap();
    const domPanes = [...layout.querySelectorAll(':scope > .dock-pane')];
    const domIds = domPanes.map(el => el.dataset.paneId).filter(id => records.has(id));
    const groups = allGroups();
    if (domIds.length < 2) return;
    // Se cada grupo tem 1 aba em um split plano, reordena os filhos do split pela ordem do DOM.
    if (tree.type === 'split' && groups.length === tree.children.length && groups.every(g => g.tabs.length === 1)) {
      const idxMap = new Map(domIds.map((id, i) => [id, i]));
      const ordered = [...tree.children].sort((a, b) => (idxMap.get(a.tabs[0]) ?? 999) - (idxMap.get(b.tabs[0]) ?? 999));
      const changed = ordered.some((child, i) => child !== tree.children[i]);
      if (changed) {
        tree.children = ordered;
        scheduleRender();
      }
    }
  }

  function closeMenu() {
    if (!openMenu) return;
    openMenu.remove();
    openMenu = null;
  }

  function showMenu(anchorEl, group, paneId = group.active, point = null) {
    closeMenu();
    const records = recordMap();
    const record = records.get(paneId);
    const title = record ? getTitle(record) : 'Aba';
    const menu = make('dock-tabs-menu');
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', `Opções de ${title}`);

    const canRight = fitsSplit(views.get(group.id)?.box || layoutRect(), 'row');
    const canDown = fitsSplit(views.get(group.id)?.box || layoutRect(), 'column');
    const tabIdx = group.tabs.indexOf(paneId);
    const hasOthers = group.tabs.length > 1;
    const hasRight = tabIdx >= 0 && tabIdx < group.tabs.length - 1;
    const canReopen = Boolean(onCanReopen?.());

    const addItem = (label, svg, action, { disabled = false, checked = null } = {}) => {
      const btn = make('', 'button');
      btn.type = 'button';
      btn.setAttribute('role', checked === null ? 'menuitem' : 'menuitemcheckbox');
      if (checked !== null) btn.setAttribute('aria-checked', String(checked));
      btn.disabled = disabled;
      btn.innerHTML = `<span class="dock-menu-icon">${svg || ''}</span><span>${label}</span>`;
      btn.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        closeMenu();
        action();
      });
      menu.append(btn);
    };
    const addLine = () => menu.append(make('dock-tabs-menu-line'));

    addItem('Nova aba', ICONS.plus, () => {
      focusedGroupId = group.id;
      onNewTab?.(group.id);
    });
    addLine();
    addItem('Dividir à direita', ICONS.right, () => {
      if (group.tabs.length > 1) {
        moveTabToSplit(paneId, group, 'right');
      } else {
        focusedGroupId = group.id;
        onNewTab?.(group.id, 'right');
      }
    }, { disabled: !canRight });
    addItem('Dividir abaixo', ICONS.down, () => {
      if (group.tabs.length > 1) {
        moveTabToSplit(paneId, group, 'bottom');
      } else {
        focusedGroupId = group.id;
        onNewTab?.(group.id, 'bottom');
      }
    }, { disabled: !canDown });
    addItem(group.stacked ? 'Desempilhar abas' : 'Empilhar abas', group.stacked ? ICONS.unstack : ICONS.stack, () => {
      group.stacked = !group.stacked;
      render();
      revealInGroup(group);
    }, { checked: group.stacked });

    if (canReopen) {
      addLine();
      addItem('Reabrir painel fechado', ICONS.reopen, () => onReopen?.());
    }

    addLine();
    addItem('Fechar aba', ICONS.close, () => onClosePane?.(paneId), { disabled: !paneId });
    if (hasOthers) {
      addItem('Fechar as outras', '', () => {
        const toClose = group.tabs.filter(id => id !== paneId);
        toClose.forEach(id => onClosePane?.(id));
      });
    }
    if (hasRight) {
      addItem('Fechar as da direita', '', () => {
        const toClose = group.tabs.slice(tabIdx + 1);
        toClose.forEach(id => onClosePane?.(id));
      });
    }

    document.body.append(menu);
    openMenu = menu;
    const rect = point ? { left: point.x, right: point.x, top: point.y, bottom: point.y } : anchorEl.getBoundingClientRect();
    const mw = menu.offsetWidth || 232;
    const mh = menu.offsetHeight || 220;
    const left = clamp(rect.right - mw, 8, Math.max(8, window.innerWidth - mw - 8));
    const top = clamp(rect.bottom + 4, 8, Math.max(8, window.innerHeight - mh - 8));
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
    menu.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
  }

  function moveTabToSplit(paneId, targetGroup, side) {
    const sourceGroup = groupOf(paneId);
    if (!sourceGroup) return;
    if (sourceGroup === targetGroup && sourceGroup.tabs.length <= 1) return;
    const box = views.get(targetGroup.id)?.box || layoutRect();
    const dir = side === 'left' || side === 'right' ? 'row' : 'column';
    if (!fitsSplit(box, dir)) {
      onNotice?.('Não há espaço suficiente para dividir mais esta área.');
      return;
    }
    detachPane(paneId);
    const liveTarget = allGroups().find(g => g.id === targetGroup.id) || focusedGroup();
    if (!liveTarget) {
      tree = newGroup([paneId]);
      focusedGroupId = tree.id;
    } else {
      splitGroupNode(liveTarget, side, [paneId]);
    }
    syncDomOrderFromTree();
    activatePane(paneId, { focusCallback: true });
  }

  function moveTabToGroup(paneId, targetGroup, index = targetGroup.tabs.length) {
    const sourceGroup = groupOf(paneId);
    if (!sourceGroup) return;
    if (sourceGroup === targetGroup) {
      const from = sourceGroup.tabs.indexOf(paneId);
      const to = clamp(index > from ? index - 1 : index, 0, sourceGroup.tabs.length - 1);
      if (from === to) return;
      sourceGroup.tabs.splice(from, 1);
      sourceGroup.tabs.splice(to, 0, paneId);
      sourceGroup.active = paneId;
      focusedGroupId = sourceGroup.id;
      syncDomOrderFromTree();
      render();
      return;
    }
    detachPane(paneId);
    const liveTarget = allGroups().find(g => g.id === targetGroup.id) || focusedGroup();
    if (!liveTarget) {
      tree = newGroup([paneId]);
      focusedGroupId = tree.id;
    } else {
      insertIntoGroup(paneId, liveTarget, index);
    }
    syncDomOrderFromTree();
    activatePane(paneId, { focusCallback: true });
  }

  function activatePane(paneId, { focusCallback = true } = {}) {
    const group = groupOf(paneId);
    if (!group) return;
    group.active = paneId;
    focusedGroupId = group.id;
    lastFocusedPaneId = paneId;
    if (focusCallback) onFocusPane?.(paneId);
    render();
    revealInGroup(group);
  }

  function revealInGroup(group) {
    const view = views.get(group.id);
    if (!view) return;
    if (!group.stacked) {
      const tabEl = view.list.querySelector(`[data-dock-tab="${group.active}"]`);
      tabEl?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
      return;
    }
    const at = Math.max(0, group.tabs.indexOf(group.active));
    const width = view.box?.width || 0;
    const minPane = Math.min(COMFORT_PANE, Math.max(MIN_WIDTH, width - SPINE * Math.min(group.tabs.length - 1, 3)));
    const start = at * SPINE;
    const end = start + minPane;
    const viewLeft = view.scroller.scrollLeft;
    const viewRight = viewLeft + view.scroller.clientWidth;
    if (start - at * SPINE < viewLeft) {
      view.scroller.scrollLeft = Math.max(0, start - 20);
    } else if (end > viewRight) {
      view.scroller.scrollLeft = Math.max(0, end - view.scroller.clientWidth);
    }
    placeStackedPanes(group, view);
  }

  function createGroupView(group) {
    const root = make('dock-group-chrome');
    root.dataset.groupId = group.id;

    const strip = make('dock-group-strip');
    const list = make('dock-group-tabs');
    list.setAttribute('role', 'tablist');
    const tools = make('dock-group-tools');

    const addBtn = make('dock-group-tool', 'button');
    addBtn.type = 'button';
    addBtn.innerHTML = ICONS.plus;
    addBtn.title = 'Nova aba neste grupo';
    addBtn.setAttribute('aria-label', 'Nova aba neste grupo');
    addBtn.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      focusedGroupId = group.id;
      onNewTab?.(group.id);
    });

    const moreBtn = make('dock-group-tool', 'button');
    moreBtn.type = 'button';
    moreBtn.innerHTML = ICONS.more;
    moreBtn.title = 'Opções das abas';
    moreBtn.setAttribute('aria-label', 'Opções das abas');
    moreBtn.setAttribute('aria-haspopup', 'menu');
    moreBtn.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      showMenu(moreBtn, group, group.active);
    });

    tools.append(addBtn, moreBtn);
    strip.append(list, tools);

    const scroller = make('dock-group-scroller');
    const track = make('dock-group-track');
    scroller.append(track);
    const spines = make('dock-group-spines');
    scroller.addEventListener('scroll', () => {
      group.scroll = scroller.scrollLeft;
      placeStackedPanes(group, view);
    }, { passive: true });

    root.append(scroller, spines, strip);
    chromeLayer.append(root);

    const view = { root, strip, list, tools, scroller, track, spines, box: null };
    views.set(group.id, view);
    return view;
  }

  function makeTabButton(record, group, index, isSpine) {
    const id = record.id;
    const title = getTitle(record);
    const active = group.active === id;
    const tab = make(isSpine ? 'dock-spine-tab' : 'dock-strip-tab');
    tab.dataset.dockTab = id;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-selected', String(active));

    const openBtn = make('dock-strip-open', 'button');
    openBtn.type = 'button';
    openBtn.innerHTML = `<span class="dock-strip-title">${escapeText(title)}</span>`;
    openBtn.title = title;
    openBtn.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      activatePane(id, { focusCallback: true });
    });

    const closeBtn = make('dock-strip-close', 'button');
    closeBtn.type = 'button';
    closeBtn.innerHTML = ICONS.close;
    closeBtn.setAttribute('aria-label', `Fechar aba ${title}`);
    closeBtn.title = `Fechar ${title}`;
    closeBtn.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      onClosePane?.(id);
    });

    tab.append(openBtn, closeBtn);

    tab.addEventListener('contextmenu', event => {
      event.preventDefault();
      event.stopPropagation();
      showMenu(tab, group, id, { x: event.clientX, y: event.clientY });
    });

    tab.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      if (event.target.closest('.dock-strip-close')) return;
      startTabDrag(event, id, title, tab);
    });

    return tab;
  }

  function escapeText(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  function placeStackedPanes(group, view) {
    const box = view.box;
    if (!box) return;
    const records = recordMap();
    const count = group.tabs.length;
    const paneWidth = Math.max(MIN_WIDTH, Math.min(COMFORT_PANE, box.width - SPINE * Math.max(0, Math.min(count - 1, 2))));
    const totalWidth = Math.max(box.width, paneWidth + SPINE * Math.max(0, count - 1));
    view.track.style.width = `${totalWidth}px`;
    const scroll = view.scroller.scrollLeft || 0;
    const spineEls = [...view.spines.children];

    group.tabs.forEach((paneId, index) => {
      const rec = records.get(paneId);
      if (!rec) return;
      const spineLeft = clamp(index * SPINE, index * SPINE, Math.max(index * SPINE, box.width - SPINE * (count - index)));
      const naturalLeft = index * paneWidth - scroll;
      const minLeft = index * SPINE;
      const maxRight = box.width - (count - 1 - index) * SPINE;
      const rawLeft = clamp(naturalLeft, minLeft, maxRight - SPINE);
      const visibleLeft = Math.max(minLeft, rawLeft);
      const visibleRight = Math.min(maxRight, rawLeft + paneWidth);
      const el = rec.element;
      const isFocused = paneId === group.active && group.id === focusedGroupId;

      el.style.position = 'absolute';
      el.style.left = `${box.x + rawLeft + SPINE}px`;
      el.style.top = `${box.y}px`;
      el.style.width = `${Math.max(0, paneWidth - SPINE)}px`;
      el.style.height = `${box.height}px`;
      el.style.zIndex = String(10 + index);
      const clipLeft = Math.max(0, minLeft + SPINE - (rawLeft + SPINE));
      const clipRight = Math.max(0, (rawLeft + paneWidth) - maxRight);
      el.style.clipPath = `inset(0 ${clipRight}px 0 ${clipLeft}px)`;
      el.style.visibility = visibleRight - visibleLeft > SPINE + 2 ? 'visible' : 'hidden';
      el.style.pointerEvents = 'auto';
      el.classList.toggle('dock-pane-hidden-tab', false);
      el.classList.toggle('dock-pane-stacked', true);
      el.classList.toggle('dock-pane-focused', isFocused);

      const spine = spineEls[index];
      if (spine) {
        spine.style.left = `${rawLeft}px`;
        spine.style.zIndex = String(11 + index);
        spine.classList.toggle('is-active', paneId === group.active);
        spine.dataset.spineLeft = String(spineLeft);
      }
    });
  }

  function renderDivider(node, firstBox, secondBox, index, containerWidth, containerHeight) {
    const isRow = node.dir === 'row';
    const divider = make(`dock-divider is-${node.dir}`);
    divider.tabIndex = 0;
    divider.setAttribute('role', 'separator');
    divider.setAttribute('aria-orientation', isRow ? 'vertical' : 'horizontal');
    divider.setAttribute('aria-label', isRow ? 'Redimensionar painéis lado a lado' : 'Redimensionar painéis empilhados');

    if (isRow) {
      divider.style.left = `${firstBox.x + firstBox.width - Math.floor(DIVIDER_HIT / 2)}px`;
      divider.style.top = `${firstBox.y}px`;
      divider.style.width = `${DIVIDER_HIT}px`;
      divider.style.height = `${firstBox.height}px`;
    } else {
      divider.style.left = `${firstBox.x}px`;
      divider.style.top = `${firstBox.y + firstBox.height - Math.floor(DIVIDER_HIT / 2)}px`;
      divider.style.width = `${firstBox.width}px`;
      divider.style.height = `${DIVIDER_HIT}px`;
    }

    const applyDelta = deltaPx => {
      const span = isRow ? containerWidth : containerHeight;
      if (span <= 0) return;
      const totalShare = node.sizes[index] + node.sizes[index + 1];
      const minShare = (isRow ? MIN_WIDTH : MIN_HEIGHT) / span;
      const nextFirst = clamp(node.sizes[index] + deltaPx / span, Math.min(minShare, totalShare * 0.5), Math.max(totalShare - minShare, totalShare * 0.5));
      node.sizes[index] = nextFirst;
      node.sizes[index + 1] = totalShare - nextFirst;
      render();
    };

    divider.addEventListener('dblclick', event => {
      event.preventDefault();
      const equal = 1 / node.children.length;
      node.sizes = node.children.map(() => equal);
      render();
    });

    divider.addEventListener('keydown', event => {
      const step = event.shiftKey ? 48 : 20;
      if (isRow && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
        event.preventDefault();
        applyDelta(event.key === 'ArrowRight' ? step : -step);
      } else if (!isRow && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
        event.preventDefault();
        applyDelta(event.key === 'ArrowDown' ? step : -step);
      }
    });

    divider.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      event.preventDefault();
      const startPos = isRow ? event.clientX : event.clientY;
      const startFirst = node.sizes[index];
      const totalShare = startFirst + node.sizes[index + 1];
      const span = isRow ? containerWidth : containerHeight;
      const minShare = span > 0 ? (isRow ? MIN_WIDTH : MIN_HEIGHT) / span : 0.15;
      document.body.classList.add('dock-is-resizing', isRow ? 'dock-is-resizing-row' : 'dock-is-resizing-column');
      divider.setPointerCapture?.(event.pointerId);

      const onMove = moveEvent => {
        if (span <= 0) return;
        const delta = (isRow ? moveEvent.clientX : moveEvent.clientY) - startPos;
        const nextFirst = clamp(startFirst + delta / span, Math.min(minShare, totalShare * 0.5), Math.max(totalShare - minShare, totalShare * 0.5));
        node.sizes[index] = nextFirst;
        node.sizes[index + 1] = totalShare - nextFirst;
        render();
      };
      const onUp = () => {
        document.body.classList.remove('dock-is-resizing', 'dock-is-resizing-row', 'dock-is-resizing-column');
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    });

    chromeLayer.append(divider);
  }

  function renderNode(node, box, records, activeGroupIds) {
    if (!node) return;
    if (node.type === 'group') {
      activeGroupIds.add(node.id);
      const view = views.get(node.id) || createGroupView(node);
      view.box = box;
      view.root.style.left = `${box.x}px`;
      view.root.style.top = `${box.y}px`;
      view.root.style.width = `${box.width}px`;
      view.root.style.height = `${box.height}px`;
      view.root.classList.toggle('is-focused', node.id === focusedGroupId);
      view.root.classList.toggle('is-stacked', Boolean(node.stacked));
      view.root.classList.toggle('is-single-tab', node.tabs.length === 1);

      if (node.stacked) {
        view.list.replaceChildren();
        view.spines.replaceChildren(...node.tabs.map((id, i) => {
          const rec = records.get(id);
          return rec ? makeTabButton(rec, node, i, true) : null;
        }).filter(Boolean));
        if (Math.abs(view.scroller.scrollLeft - (node.scroll || 0)) > 2) {
          view.scroller.scrollLeft = node.scroll || 0;
        }
        placeStackedPanes(node, view);
      } else {
        view.spines.replaceChildren();
        view.list.replaceChildren(...node.tabs.map((id, i) => {
          const rec = records.get(id);
          return rec ? makeTabButton(rec, node, i, false) : null;
        }).filter(Boolean));
        const bodyTop = box.y + STRIP;
        const bodyHeight = Math.max(0, box.height - STRIP);
        for (const paneId of node.tabs) {
          const rec = records.get(paneId);
          if (!rec) continue;
          const isActive = paneId === node.active;
          const isFocused = isActive && node.id === focusedGroupId;
          const el = rec.element;
          el.style.position = 'absolute';
          el.style.left = `${box.x}px`;
          el.style.top = `${bodyTop}px`;
          el.style.width = `${box.width}px`;
          el.style.height = `${bodyHeight}px`;
          el.style.clipPath = '';
          el.style.zIndex = isActive ? '2' : '0';
          el.style.visibility = isActive ? 'visible' : 'hidden';
          el.style.pointerEvents = isActive ? 'auto' : 'none';
          el.classList.toggle('dock-pane-hidden-tab', !isActive);
          el.classList.toggle('dock-pane-stacked', false);
          el.classList.toggle('dock-pane-focused', isFocused);
        }
      }
      return;
    }

    const isRow = node.dir === 'row';
    const childBoxes = [];
    let offset = 0;
    const total = node.sizes.reduce((a, b) => a + b, 0) || 1;
    node.children.forEach((child, idx) => {
      const share = (node.sizes[idx] || 1) / total;
      const isLast = idx === node.children.length - 1;
      const span = isLast
        ? Math.max(0, (isRow ? box.width : box.height) - offset)
        : Math.round((isRow ? box.width : box.height) * share);
      const childBox = isRow
        ? { x: box.x + offset, y: box.y, width: span, height: box.height }
        : { x: box.x, y: box.y + offset, width: box.width, height: span };
      childBoxes.push(childBox);
      renderNode(child, childBox, records, activeGroupIds);
      offset += span;
    });

    for (let i = 0; i < childBoxes.length - 1; i++) {
      renderDivider(node, childBoxes[i], childBoxes[i + 1], i, box.width, box.height);
    }
  }

  function render() {
    const records = recordMap();
    ensureTreeCoversRecords(records);

    // Mantém o foco alinhado com o painel focado quando algo externo altera a classe.
    const extFocused = [...records.values()].find(r => r.element.classList.contains('dock-pane-focused'));
    if (extFocused && extFocused.id !== lastFocusedPaneId) {
      const g = groupOf(extFocused.id);
      if (g) {
        g.active = extFocused.id;
        focusedGroupId = g.id;
        lastFocusedPaneId = extFocused.id;
      }
    }

    // Remove divisores antigos.
    chromeLayer.querySelectorAll('.dock-divider').forEach(node => node.remove());

    const activeGroupIds = new Set();
    const box = layoutRect();
    chromeLayer.hidden = !tree || records.size === 0;
    if (tree && records.size > 0) {
      renderNode(tree, box, records, activeGroupIds);
    }
    for (const [groupId, view] of [...views.entries()]) {
      if (!activeGroupIds.has(groupId)) {
        view.root.remove();
        views.delete(groupId);
      }
    }
    observeTitles(records);
  }

  function scheduleRender() {
    if (layoutRaf) return;
    layoutRaf = requestAnimationFrame(() => {
      layoutRaf = 0;
      render();
    });
  }

  function observeTitles(records) {
    if (!titleObserver) {
      titleObserver = new MutationObserver(() => scheduleRender());
    }
    titleObserver.disconnect();
    for (const rec of records.values()) {
      if (rec.tab) {
        titleObserver.observe(rec.tab, { childList: true, characterData: true, subtree: true });
      }
    }
  }

  function computeDropTarget(clientX, clientY, sourceId) {
    const layoutBounds = layout.getBoundingClientRect();
    const x = clientX - layoutBounds.left;
    const y = clientY - layoutBounds.top;
    if (x < 0 || y < 0 || x > layoutBounds.width || y > layoutBounds.height) return null;

    for (const group of allGroups()) {
      const view = views.get(group.id);
      const box = view?.box;
      if (!box) continue;
      if (x < box.x || y < box.y || x > box.x + box.width || y > box.y + box.height) continue;

      if (!group.stacked && y <= box.y + STRIP) {
        const tabs = [...view.list.querySelectorAll('.dock-strip-tab')];
        let at = tabs.length;
        let lineX = box.x + 6;
        for (let i = 0; i < tabs.length; i++) {
          const r = tabs[i].getBoundingClientRect();
          const mid = r.left - layoutBounds.left + r.width / 2;
          if (x < mid) {
            at = i;
            lineX = r.left - layoutBounds.left;
            break;
          }
          lineX = r.right - layoutBounds.left;
        }
        return { kind: 'strip', group, at, hint: { line: true, x: lineX - 1, y: box.y + 4, width: 3, height: STRIP - 8 } };
      }

      const relX = (x - box.x) / Math.max(1, box.width);
      const relY = (y - box.y) / Math.max(1, box.height);
      const canRow = fitsSplit(box, 'row');
      const canCol = fitsSplit(box, 'column');
      const sourceGroup = groupOf(sourceId);
      const selfOnly = sourceGroup === group && group.tabs.length <= 1;

      if (!selfOnly) {
        if (canRow && relX < 0.26) {
          return { kind: 'split', group, side: 'left', hint: { line: false, x: box.x, y: box.y, width: box.width / 2, height: box.height } };
        }
        if (canRow && relX > 0.74) {
          return { kind: 'split', group, side: 'right', hint: { line: false, x: box.x + box.width / 2, y: box.y, width: box.width / 2, height: box.height } };
        }
        if (canCol && relY < 0.26) {
          return { kind: 'split', group, side: 'top', hint: { line: false, x: box.x, y: box.y, width: box.width, height: box.height / 2 } };
        }
        if (canCol && relY > 0.74) {
          return { kind: 'split', group, side: 'bottom', hint: { line: false, x: box.x, y: box.y + box.height / 2, width: box.width, height: box.height / 2 } };
        }
      }

      return { kind: 'merge', group, at: group.tabs.length, hint: { line: false, x: box.x, y: box.y, width: box.width, height: box.height } };
    }
    return null;
  }

  function showDropHint(hint) {
    if (!hint) {
      dropHint.hidden = true;
      return;
    }
    dropHint.hidden = false;
    dropHint.classList.toggle('is-line', Boolean(hint.line));
    dropHint.style.left = `${hint.x}px`;
    dropHint.style.top = `${hint.y}px`;
    dropHint.style.width = `${hint.width}px`;
    dropHint.style.height = `${hint.height}px`;
  }

  function startTabDrag(event, paneId, title, tabEl) {
    const startX = event.clientX;
    const startY = event.clientY;
    let ghost = null;
    let target = null;
    let dragging = false;

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      document.body.classList.remove('dock-is-dragging');
      showDropHint(null);
      ghost?.remove();
      ghost = null;
      dragState = null;
    };

    const onMove = moveEvent => {
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;
      if (!dragging) {
        if (Math.hypot(dx, dy) < 6) return;
        dragging = true;
        dragState = { paneId };
        document.body.classList.add('dock-is-dragging');
        ghost = make('dock-tabs-ghost');
        ghost.textContent = title;
        document.body.append(ghost);
        tabEl.setPointerCapture?.(event.pointerId);
      }
      ghost.style.transform = `translate3d(${moveEvent.clientX + 12}px, ${moveEvent.clientY + 12}px, 0)`;
      target = computeDropTarget(moveEvent.clientX, moveEvent.clientY, paneId);
      showDropHint(target?.hint || null);
    };

    const onUp = () => {
      const drop = target;
      const wasDragging = dragging;
      cleanup();
      if (!wasDragging || !drop) return;
      if (drop.kind === 'strip' || drop.kind === 'merge') {
        moveTabToGroup(paneId, drop.group, drop.at);
      } else if (drop.kind === 'split') {
        moveTabToSplit(paneId, drop.group, drop.side);
      }
    };

    const onCancel = () => cleanup();

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  }

  // Fecha o menu ao clicar fora ou apertar Escape.
  const onDocPointerDown = event => {
    if (openMenu && !openMenu.contains(event.target)) closeMenu();
  };
  const onDocKeyDown = event => {
    if (event.key === 'Escape' && openMenu) {
      event.preventDefault();
      closeMenu();
    }
  };
  document.addEventListener('pointerdown', onDocPointerDown, true);
  document.addEventListener('keydown', onDocKeyDown, true);

  // Atualiza foco ao clicar dentro de qualquer painel.
  layout.addEventListener('pointerdown', event => {
    const paneEl = event.target.closest?.(':scope > .dock-pane');
    if (!paneEl) return;
    const paneId = paneEl.dataset.paneId;
    if (!paneId) return;
    const group = groupOf(paneId);
    if (group && (group.id !== focusedGroupId || group.active !== paneId)) {
      group.active = paneId;
      focusedGroupId = group.id;
      lastFocusedPaneId = paneId;
      onFocusPane?.(paneId);
      render();
    }
  }, true);

  // Observa redimensionamento e reordenação externa no DOM.
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => scheduleRender());
    resizeObserver.observe(layout);
  }
  domObserver = new MutationObserver(() => {
    if (!suppressingDomSync) syncTreeOrderFromDom();
  });
  domObserver.observe(layout, { childList: true });

  return {
    sync() {
      render();
    },
    registerPane(paneId, { replaceId = '', besideId = '', asTab = false, preferredDir = 'row' } = {}) {
      const records = recordMap();
      pruneStale(records);

      if (replaceId) {
        const g = groupOf(replaceId);
        if (g) {
          const at = g.tabs.indexOf(replaceId);
          g.tabs[at] = paneId;
          g.active = paneId;
          focusedGroupId = g.id;
          lastFocusedPaneId = paneId;
          syncDomOrderFromTree();
          render();
          return;
        }
      }

      if (!tree) {
        const g = newGroup([paneId]);
        tree = g;
        focusedGroupId = g.id;
        lastFocusedPaneId = paneId;
        render();
        return;
      }

      const targetGroup = (besideId && groupOf(besideId)) || focusedGroup() || allGroups()[0];
      if (asTab) {
        const after = besideId && targetGroup.tabs.includes(besideId) ? targetGroup.tabs.indexOf(besideId) + 1 : targetGroup.tabs.length;
        insertIntoGroup(paneId, targetGroup, after);
      } else {
        const side = pickPreferredSide(targetGroup, preferredDir);
        if (side) {
          splitGroupNode(targetGroup, side, [paneId]);
        } else {
          insertIntoGroup(paneId, targetGroup);
        }
      }
      lastFocusedPaneId = paneId;
      syncDomOrderFromTree();
      render();
    },
    focusPane(paneId) {
      const group = groupOf(paneId);
      if (!group) return;
      group.active = paneId;
      focusedGroupId = group.id;
      lastFocusedPaneId = paneId;
      render();
      revealInGroup(group);
    },
    removePane(paneId) {
      detachPane(paneId);
      const nextGroup = focusedGroup();
      lastFocusedPaneId = nextGroup?.active || '';
      render();
      return lastFocusedPaneId;
    },
    captureLocation(paneId) {
      const g = groupOf(paneId);
      if (!g) return null;
      return { groupId: g.id, at: g.tabs.indexOf(paneId), stacked: g.stacked };
    },
    restorePane(paneId, loc = null, nextSiblingId = '') {
      const records = recordMap();
      pruneStale(records);
      if (groupOf(paneId)) {
        this.focusPane(paneId);
        return;
      }
      const sameGroup = loc?.groupId ? allGroups().find(g => g.id === loc.groupId) : null;
      if (sameGroup) {
        insertIntoGroup(paneId, sameGroup, loc.at);
      } else if (nextSiblingId && groupOf(nextSiblingId)) {
        const target = groupOf(nextSiblingId);
        const side = fitsSplit(views.get(target.id)?.box || layoutRect(), 'row') ? 'left' : 'top';
        splitGroupNode(target, side, [paneId]);
      } else if (!tree) {
        tree = newGroup([paneId]);
        focusedGroupId = tree.id;
      } else {
        const target = focusedGroup() || allGroups()[0];
        const side = pickPreferredSide(target, 'row');
        if (side) splitGroupNode(target, side, [paneId]);
        else insertIntoGroup(paneId, target);
      }
      lastFocusedPaneId = paneId;
      syncDomOrderFromTree();
      render();
    },
    setFocusedGroup(groupId) {
      if (allGroups().some(g => g.id === groupId)) {
        focusedGroupId = groupId;
        render();
      }
    },
    getActivePaneId() {
      return focusedGroup()?.active || '';
    },
    isDragging() {
      return Boolean(dragState);
    }
  };
}
