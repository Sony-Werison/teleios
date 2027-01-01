// Janela com abas. Cada aba é o app inteiro em um iframe da mesma origem; esta página só cuida das tiras de abas,
// da divisão da tela e das outras janelas. O script do início de index.html decide se ela entra em cena.
// Os iframes nunca mudam de lugar no DOM (o navegador os recarregaria): ficam soltos no palco e só a posição muda.
const LAYOUT_KEY = 'teleios-abas-v1', MOVE_PREFIX = 'teleios-abas-mover:', SINGLE_KEY = 'teleios-sem-abas';
const STRIP = 38, SPINE = 40, MIN_WIDTH = 320, MIN_HEIGHT = 220, COMFORT = 700, MAX_CLOSED = 20;
const CHILD = new URLSearchParams(location.search).get('janela');
const START_QUERY = new URLSearchParams(location.search).has('convites') ? '&convites=1' : '';
const isMac = /Mac/.test(navigator.platform);

const icon = path => `<svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
const ICONS = {
  close: icon('<path d="m7 7 10 10M17 7 7 17"/>'), plus: icon('<path d="M12 5v14M5 12h14"/>'), more: icon('<path d="m7 10 5 5 5-5"/>'),
  home: icon('<path d="M4 10.5 12 4l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5h-4.25v-5.5a1 1 0 0 0-1-1h-2.5a1 1 0 0 0-1 1v5.5H5.5A1.5 1.5 0 0 1 4 19v-8.5Z"/>'),
  right: icon('<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M12 5v14"/>'), down: icon('<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4 12h16"/>'),
  window: icon('<path d="M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/>'),
  stack: icon('<path d="M5 5v14M9 5v14"/><rect x="13" y="5" width="7" height="14" rx="1.5"/>'), reopen: icon('<path d="M4 9h10a5 5 0 0 1 0 10H9"/><path d="M8 5 4 9l4 4"/>')
};
const uid = () => globalThis.crypto?.randomUUID?.().slice(0, 8) || Math.random().toString(36).slice(2, 10);
const make = (className, tag = 'div') => { const node = document.createElement(tag); node.className = className; return node; };
const read = (area, key) => { try { return JSON.parse(area.getItem(key) || 'null'); } catch { return null; } };
const write = (area, key, value) => { try { if (value == null) area.removeItem(key); else area.setItem(key, JSON.stringify(value)); } catch { /* sem espaço: a disposição vale só agora */ } };
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

const stage = make('tabs-stage'), hint = make('tabs-drop'), notice = make('tabs-notice');
hint.hidden = notice.hidden = true;
notice.setAttribute('role', 'status');
stage.append(hint);
document.body.append(stage, notice);

const tabs = new Map(); // id → { id, place, title, icon, frame, win, seen }
const views = new Map(); // id do grupo → elementos da tira
let root = null, focused = '', closed = [], primary = false, splashDone = false, seenClock = 0;

/* ---------- árvore: grupos de abas dentro de divisões ---------- */
const newGroup = (ids = []) => ({ type: 'group', id: uid(), tabs: ids, active: ids[0] || '', stacked: false, scroll: 0 });
const groups = (node = root) => !node ? [] : node.type === 'group' ? [node] : node.children.flatMap(groups);
const groupOf = tabId => groups().find(group => group.tabs.includes(tabId));
const parentOf = (target, node = root) => node?.type !== 'split' ? null : node.children.includes(target) ? node : node.children.map(child => parentOf(target, child)).find(Boolean) || null;
const focusedGroup = () => groups().find(group => group.id === focused) || groups()[0];
const activeTab = () => tabs.get(focusedGroup()?.active);

function replaceNode(node, next) {
  const parent = parentOf(node);
  if (parent) parent.children[parent.children.indexOf(node)] = next; else root = next;
}
function removeGroup(group) {
  const parent = parentOf(group);
  if (!parent) return;
  const at = parent.children.indexOf(group);
  parent.children.splice(at, 1);
  const [freed] = parent.sizes.splice(at, 1), rest = 1 - freed;
  parent.sizes = parent.sizes.map(size => size / rest);
  if (parent.children.length === 1) replaceNode(parent, parent.children[0]);
  if (focused === group.id) focused = groups(parent.children[Math.max(0, at - 1)])[0].id;
}
/** Abre um grupo novo ao lado de outro. `side`: left, right, top ou bottom. */
function splitGroup(group, side, ids) {
  const dir = side === 'left' || side === 'right' ? 'row' : 'column', before = side === 'left' || side === 'top';
  const next = newGroup(ids), parent = parentOf(group);
  if (parent?.dir === dir) {
    const at = parent.children.indexOf(group), half = parent.sizes[at] / 2;
    parent.children.splice(at + (before ? 0 : 1), 0, next);
    parent.sizes.splice(at, 1, half, half);
  } else replaceNode(group, { type: 'split', dir, sizes: [0.5, 0.5], children: before ? [next, group] : [group, next] });
  focused = next.id;
  return next;
}

/* ---------- abas ---------- */
const newTab = (place = null, title = 'Início', tabIcon = '') => { const tab = { id: uid(), place, title, icon: tabIcon, frame: null, win: null, seen: 0 }; tabs.set(tab.id, tab); return tab; };

function insertTab(tab, group, at = group.tabs.length) {
  group.tabs.splice(at, 0, tab.id);
  group.active = tab.id;
  focused = group.id;
}
/** Tira a aba da árvore sem mexer no conteúdo dela. */
function detachTab(tab) {
  const group = groupOf(tab.id);
  if (!group) return;
  const at = group.tabs.indexOf(tab.id);
  group.tabs.splice(at, 1);
  if (group.active === tab.id) group.active = group.tabs[Math.min(at, group.tabs.length - 1)] || '';
  if (!group.tabs.length) removeGroup(group);
}

function openTab(place = null, { where = 'tab', from = '', title, icon: tabIcon, background = false } = {}) {
  if (where === 'window') { openWindow({ place, title, icon: tabIcon }); return; }
  const group = groupOf(from) || focusedGroup(), tab = newTab(place, title, tabIcon);
  if (where === 'right' || where === 'down') {
    const box = views.get(group.id)?.box;
    if (box && !fits(box, where === 'right' ? 'row' : 'column')) { tabs.delete(tab.id); say('Não há espaço para dividir mais esta área.'); return; }
    splitGroup(group, where === 'right' ? 'right' : 'bottom', [tab.id]);
  } else {
    const kept = group.active, at = from && group.tabs.includes(from) ? group.tabs.indexOf(from) + 1 : group.tabs.length;
    insertTab(tab, group, at);
    if (background) group.active = kept;
  }
  update();
  if (!background) focusFrame(tab);
}

const leaving = new Set();
async function closeTab(id, { remember = true } = {}) {
  const tab = tabs.get(id), group = groupOf(id);
  if (!tab || !group) return;
  const last = tabs.size === 1;
  if (last && !CHILD && (!tab.place || tab.place.screen === 'home')) return;
  if (remember) { closed.push({ place: tab.place, title: tab.title, icon: tab.icon, group: group.id, at: group.tabs.indexOf(id) }); closed = closed.slice(-MAX_CLOSED); }
  detachTab(tab);
  tabs.delete(id);
  if (last && !CHILD) { const next = newTab(); root = newGroup([next.id]); focused = root.id; }
  if (last && CHILD) { if (tab.frame) tab.frame.style.visibility = 'hidden'; } else { update(); focusFrame(activeTab()); }
  const task = discard(tab);
  leaving.add(task); await task; leaving.delete(task);
  if (last && CHILD) window.close();
}
/** O que ainda não foi enviado sai antes de o iframe ser desmontado. */
async function discard(tab) {
  const { frame, win } = tab;
  tab.frame = tab.win = null;
  if (!frame) return;
  frame.style.visibility = 'hidden';
  frame.inert = true;
  try { await Promise.race([win?.teleiosPane?.leave?.(), new Promise(resolve => setTimeout(resolve, 5000))]); } catch { /* a edição continua marcada como pendente e sai depois */ }
  frame.remove();
  if (tabs.has(tab.id)) return;
  try { for (const key of Object.keys(sessionStorage)) if (key.startsWith(`aba:${tab.id}:`)) sessionStorage.removeItem(key); } catch { /* sem armazenamento */ }
}
function reopenTab() {
  const last = closed.pop();
  if (!last) return;
  const tab = newTab(last.place, last.title, last.icon), group = groups().find(item => item.id === last.group) || focusedGroup();
  insertTab(tab, group, Math.min(last.at, group.tabs.length));
  update(); focusFrame(tab);
}
function activate(id) {
  const group = groupOf(id);
  if (!group) return;
  group.active = id; focused = group.id;
  update(); reveal(group); focusFrame(tabs.get(id));
}
function step(by) { const group = focusedGroup(), at = group.tabs.indexOf(group.active); activate(group.tabs[(at + by + group.tabs.length) % group.tabs.length]); }
function focusFrame(tab) { if (tab?.win && !document.querySelector('.tabs-menu')) try { tab.win.focus(); } catch { /* ainda abrindo */ } }

/* ---------- outra janela ---------- */
function openWindow(tab, at = null) {
  const bridge = window.TeleiosWindows;
  if (bridge && !bridge.windows) { say('Para abrir em outra janela, instale a versão nova do Téleios para Windows.'); return false; }
  const id = uid(), width = Math.round(Math.min(1100, screen.availWidth * 0.7)), height = Math.round(Math.min(900, screen.availHeight * 0.85));
  write(localStorage, MOVE_PREFIX + id, { place: tab.place, title: tab.title, icon: tab.icon });
  const spot = at ? `,left=${Math.round(at.x - 80)},top=${Math.round(at.y - 20)}` : '';
  const opened = window.open(`./?janela=${id}`, '_blank', `popup,width=${width},height=${height}${spot}`);
  if (!opened) { write(localStorage, MOVE_PREFIX + id, null); say('O navegador bloqueou a janela. Permita pop-ups para o Téleios e tente de novo.'); return false; }
  return true;
}
function moveToWindow(tab, at) { if (openWindow(tab, at)) void closeTab(tab.id, { remember: false }); }

let noticeTimer = 0;
function say(text) { notice.textContent = text; notice.hidden = false; clearTimeout(noticeTimer); noticeTimer = setTimeout(() => { notice.hidden = true; }, 6000); }

/* ---------- iframes ---------- */
function mount(tab) {
  if (tab.frame) return;
  const frame = make('tabs-frame', 'iframe');
  frame.allow = 'fullscreen; autoplay; clipboard-read; clipboard-write; screen-wake-lock; web-share; microphone';
  frame.referrerPolicy = 'strict-origin-when-cross-origin';
  frame.name = `aba-${tab.id}`; // o app encontra a aba dele por aqui, ainda no <head>
  frame.title = tab.title;
  tab.frame = frame;
  tab.fresh = !splashDone && ![...tabs.values()].some(item => item !== tab && item.frame);
  frame.src = `./?aba=${tab.id}${tab.fresh ? START_QUERY : ''}`;
  stage.append(frame);
}
const isShown = tab => groupOf(tab.id)?.stacked ? tab.shown === true : groupOf(tab.id)?.active === tab.id;

/** Roda dentro do iframe antes do app: dá a ele um histórico, uma sessão e uma visibilidade só da aba. */
function adopt(win) {
  const tab = [...tabs.values()].find(item => item.frame && item.frame === win.frameElement);
  if (!tab) return false;
  tab.win = win;
  const define = (target, name, descriptor) => Object.defineProperty(target, name, { configurable: true, ...descriptor });

  // As abas dividem o sessionStorage da janela. As tabelas de referências cruzadas são grandes e iguais em todas.
  const store = win.sessionStorage, prefix = `aba:${tab.id}:`, name = key => /^teleios-xref-/.test(key) ? key : prefix + key, splash = 'teleios-splash';
  const own = () => Object.keys(store).filter(key => key.startsWith(prefix)).map(key => key.slice(prefix.length));
  define(win, 'sessionStorage', { value: {
    // A abertura animada acontece uma vez por janela, na primeira aba.
    getItem: key => key === splash && !tab.fresh ? 'done' : key === `${splash}-left` && !tab.fresh ? null : store.getItem(key.startsWith(splash) ? key : name(key)),
    setItem(key, value) { store.setItem(String(key).startsWith(splash) ? key : name(String(key)), value); if (key === splash && value === 'done') { splashDone = true; tab.fresh = false; document.body.classList.add('is-ready'); } },
    removeItem: key => store.removeItem(name(String(key))),
    clear: () => { for (const key of own()) store.removeItem(prefix + key); },
    key: index => own()[index] ?? null,
    get length() { return own().length; }
  } });

  // O histórico do navegador é um só para a janela inteira: voltar em uma aba mexeria em outra.
  const saved = read(store, prefix + 'historico') || { entries: [null], index: 0 };
  let { entries, index } = saved;
  const keep = () => write(store, prefix + 'historico', { entries: entries.slice(-60), index: Math.max(0, index - Math.max(0, entries.length - 60)) });
  const past = {
    get state() { return entries[index] ?? null; },
    get length() { return entries.length; },
    scrollRestoration: 'auto',
    pushState(state) { entries = [...entries.slice(0, index + 1), structuredClone(state)]; index++; keep(); mirrorPush(); },
    replaceState(state) { entries[index] = structuredClone(state); keep(); },
    go(by = 0) { if (!by) { win.location.reload(); return; } win.setTimeout(() => { const next = index + by; if (next < 0 || next >= entries.length) return; index = next; keep(); win.dispatchEvent(new win.PopStateEvent('popstate', { state: past.state })); }, 0); },
    back() { past.go(-1); }, forward() { past.go(1); }
  };
  define(win, 'history', { value: past });

  // Uma aba atrás das outras se comporta como uma aba do navegador em segundo plano.
  const hidden = () => document.hidden || !isShown(tab);
  define(win.document, 'hidden', { get: hidden });
  define(win.document, 'visibilityState', { get: () => hidden() ? 'hidden' : 'visible' });
  tab.wasHidden = hidden();

  if (window.TeleiosWindows && !win.TeleiosWindows) win.TeleiosWindows = { postMessage: text => window.TeleiosWindows.postMessage(text) };
  win.teleiosPane = { id: tab.id, place: tab.place, fresh: tab.fresh, host: api };
  win.addEventListener('keydown', onKey, true);
  for (const type of ['pointerdown', 'focus']) win.addEventListener(type, () => {
    const group = groupOf(tab.id);
    // Uma aba que ainda abre atrás das outras pode pedir o foco; ela não passa para a frente por isso.
    if (!group || (type === 'focus' && (menu || !isShown(tab)))) return;
    closeMenu();
    if (focused === group.id && group.active === tab.id) return;
    focused = group.id;
    if (group.active !== tab.id) { group.active = tab.id; update(); if (type === 'pointerdown') reveal(group); } else { paintFocus(); save(); }
  }, true);
  // Rolagem lateral com Shift anda pelas abas empilhadas.
  win.addEventListener('wheel', event => { const group = groupOf(tab.id), by = event.shiftKey ? event.deltaY || event.deltaX : 0; if (by && group?.stacked && !event.ctrlKey) { views.get(group.id).scroller.scrollLeft += by; event.preventDefault(); } }, { passive: false });
  return true;
}
// Voltar e avançar do navegador, do mouse ou do teclado chegam aqui; quem responde é a aba em foco.
let mirror = history.state?.abas || 0;
const mirrorPush = () => { history.pushState({ abas: ++mirror }, ''); };
addEventListener('popstate', event => { const next = event.state?.abas || 0, by = Math.sign(next - mirror); mirror = next; if (by) activeTab()?.win?.history.go(by); });

/** Avisa cada aba quando ela aparece ou some, como faria o navegador. */
function syncVisibility() {
  for (const tab of tabs.values()) {
    if (!tab.win) continue;
    const hidden = document.hidden || !isShown(tab);
    if (hidden === tab.wasHidden) continue;
    tab.wasHidden = hidden;
    try { tab.win.document.dispatchEvent(new tab.win.Event('visibilitychange')); } catch { /* ainda abrindo */ }
  }
}
document.addEventListener('visibilitychange', syncVisibility);

/* ---------- desenho ---------- */
const fits = (box, dir) => dir === 'row' ? box.width >= MIN_WIDTH * 2 : box.height >= MIN_HEIGHT * 2;
let dividers = [];

function update() { draw(); save(); }
function draw() {
  for (const group of groups()) drawGroup(group);
  // A ordem do documento segue a da tela, para o teclado e para o leitor de tela.
  let before = null;
  for (const group of groups()) {
    const { element } = views.get(group.id);
    if (element.previousElementSibling !== before) { if (before) before.after(element); else stage.prepend(element); }
    before = element;
  }
  for (const [id, view] of views) if (!groups().some(group => group.id === id)) { view.element.remove(); views.delete(id); }
  layout();
  paintFocus();
  const tab = activeTab();
  document.title = tab && tab.title !== 'Início' ? `${tab.title} · Téleios` : 'Téleios';
}
function paintFocus() { const many = groups().length > 1; for (const [id, view] of views) view.element.classList.toggle('is-focused', many && id === focusedGroup().id); }

function tabNode(tab, group) {
  const node = make('tabs-tab'), on = group.active === tab.id;
  node.dataset.tab = tab.id;
  node.classList.toggle('is-active', on);
  node.title = tab.title;
  node.innerHTML = `<button type="button" role="tab" class="tabs-open" aria-selected="${on}" tabindex="${on ? 0 : -1}"><span class="tabs-icon">${ICONS.home}</span><span class="tabs-title"></span></button><button type="button" class="tabs-close" tabindex="-1">${ICONS.close}</button>`;
  // O ícone vem do próprio app, nunca de conteúdo da pessoa; o título entra só como texto.
  if (tab.icon) node.querySelector('.tabs-icon').innerHTML = tab.icon;
  node.querySelector('.tabs-title').textContent = tab.title;
  node.querySelector('.tabs-close').setAttribute('aria-label', `Fechar a aba ${tab.title}`);
  return node;
}
function drawGroup(group) {
  let view = views.get(group.id);
  if (!view) {
    const element = make('tabs-group'), strip = make('tabs-strip'), list = make('tabs-list'), spines = make('tabs-spines'), scroller = make('tabs-scroller'), track = make('tabs-track');
    element.dataset.group = group.id;
    for (const row of [list, spines]) { row.setAttribute('role', 'tablist'); row.setAttribute('aria-label', 'Abas abertas'); }
    spines.setAttribute('aria-orientation', 'vertical');
    const tools = make('tabs-tools');
    tools.innerHTML = `<button type="button" data-tabs-new aria-label="Nova aba" title="Nova aba (${isMac ? '⌘T' : 'Alt+T'})">${ICONS.plus}</button><button type="button" data-tabs-list aria-haspopup="menu" aria-label="Opções das abas" title="Opções das abas">${ICONS.more}</button>`;
    strip.append(list, tools); scroller.append(track); element.append(scroller, spines, strip);
    stage.prepend(element);
    view = { element, list, spines, scroller, track, box: null };
    views.set(group.id, view);
    scroller.addEventListener('scroll', () => { const current = groups().find(item => item.id === element.dataset.group); if (current) { current.scroll = scroller.scrollLeft; placeStack(current); } });
    list.addEventListener('wheel', event => { if (event.deltaY && !event.shiftKey) list.scrollLeft += event.deltaY; }, { passive: true });
    spines.addEventListener('wheel', event => { if (event.deltaY && !event.shiftKey) scroller.scrollLeft += event.deltaY; }, { passive: true });
  }
  view.element.classList.toggle('is-stacked', group.stacked);
  const holder = group.stacked ? view.spines : view.list;
  (group.stacked ? view.list : view.spines).replaceChildren();
  const nodes = group.tabs.map(id => tabNode(tabs.get(id), group));
  const had = holder.contains(document.activeElement);
  holder.replaceChildren(...nodes);
  if (had) holder.querySelector('.is-active .tabs-open')?.focus();
  if (!group.stacked) holder.querySelector('.is-active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

const place = (node, box) => { node.style.left = `${box.left}px`; node.style.top = `${box.top}px`; node.style.width = `${Math.max(0, box.width)}px`; node.style.height = `${Math.max(0, box.height)}px`; };
function layout() {
  for (const { node } of dividers) node.remove();
  dividers = [];
  layoutNode(root, { left: 0, top: 0, width: stage.clientWidth, height: stage.clientHeight });
  for (const tab of tabs.values()) if (tab.frame) {
    const shown = isShown(tab);
    tab.frame.style.visibility = shown ? '' : 'hidden';
    tab.frame.tabIndex = shown ? 0 : -1;
  }
  syncVisibility();
}
function layoutNode(node, box) {
  if (node.type === 'group') { layoutGroup(node, box); return; }
  const row = node.dir === 'row', total = row ? box.width : box.height;
  let at = row ? box.left : box.top;
  node.children.forEach((child, index) => {
    const end = index === node.children.length - 1 ? (row ? box.left : box.top) + total : Math.round(at + total * node.sizes[index]);
    layoutNode(child, row ? { ...box, left: at, width: end - at } : { ...box, top: at, height: end - at });
    at = end;
    if (index === node.children.length - 1) return;
    const line = make(`tabs-divider is-${node.dir}`);
    line.setAttribute('role', 'separator'); line.tabIndex = 0;
    line.setAttribute('aria-orientation', row ? 'vertical' : 'horizontal'); line.setAttribute('aria-label', 'Mudar o tamanho das áreas');
    place(line, row ? { left: at - 4, top: box.top, width: 8, height: box.height } : { left: box.left, top: at - 4, width: box.width, height: 8 });
    stage.append(line);
    dividers.push({ node: line, split: node, index, total });
  });
}
function layoutGroup(group, box) {
  const view = views.get(group.id);
  view.box = box;
  place(view.element, box);
  if (group.stacked) {
    const count = group.tabs.length, room = box.width - SPINE * count, share = box.width / count - SPINE;
    view.paneWidth = Math.floor(Math.max(share, Math.min(COMFORT, room), MIN_WIDTH - SPINE));
    const overflow = count * (SPINE + view.paneWidth) > box.width + 1;
    view.bar = overflow ? 10 : 0;
    view.track.style.width = `${count * (SPINE + view.paneWidth)}px`;
    if (Math.abs(view.scroller.scrollLeft - group.scroll) > 1) view.scroller.scrollLeft = group.scroll;
    placeStack(group);
    return;
  }
  const inner = { left: box.left, top: box.top + STRIP, width: box.width, height: box.height - STRIP };
  for (const id of group.tabs) {
    const tab = tabs.get(id);
    if (id === group.active) { tab.seen = ++seenClock; mount(tab); }
    if (tab.frame) { place(tab.frame, inner); tab.frame.style.clipPath = ''; tab.frame.style.zIndex = ''; }
  }
}
/** Folhas que deslizam umas sobre as outras; as lombadas ficam presas nas bordas. */
function placeStack(group) {
  const view = views.get(group.id), { box, paneWidth: width } = view, count = group.tabs.length;
  const starts = group.tabs.map((id, index) => clamp(index * (SPINE + width) - view.scroller.scrollLeft, index * SPINE, box.width - (count - index) * SPINE));
  group.tabs.forEach((id, index) => {
    view.spines.children[index].style.left = `${starts[index]}px`;
    const tab = tabs.get(id), from = starts[index] + SPINE, until = index + 1 < count ? starts[index + 1] : box.width, visible = Math.min(width, until - from);
    const shown = visible > 1;
    if (shown) { tab.seen = ++seenClock; mount(tab); }
    const changed = tab.shown !== shown;
    tab.shown = shown;
    if (tab.frame) {
      place(tab.frame, { left: box.left + from, top: box.top, width, height: box.height - view.bar });
      tab.frame.style.clipPath = visible < width ? `inset(0 ${width - Math.max(0, visible)}px 0 0)` : '';
      if (changed) tab.frame.style.visibility = shown ? '' : 'hidden';
    }
  });
  syncVisibility();
}
/** Traz a aba ativa inteira para a frente da pilha. */
function reveal(group) {
  if (!group.stacked) return;
  const view = views.get(group.id), at = group.tabs.indexOf(group.active), full = view.paneWidth + SPINE, count = group.tabs.length;
  const now = view.scroller.scrollLeft, most = at * view.paneWidth, least = (at + 1) * full - (view.box.width - (count - at - 1) * SPINE);
  const to = now > most ? most : now < least ? Math.min(least, most) : now;
  view.scroller.scrollTo({ left: to, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
}
new ResizeObserver(() => { if (root) layout(); }).observe(stage);

/* ---------- guardar e trazer de volta ---------- */
let saveTimer = 0;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 150);
}
function saveNow() {
  clearTimeout(saveTimer);
  if (!root) return;
  const state = { root, focused, closed, tabs: Object.fromEntries([...tabs.values()].map(({ id, place: where, title, icon: tabIcon }) => [id, { place: where, title, icon: tabIcon }])) };
  write(sessionStorage, LAYOUT_KEY, state);
  if (primary) write(localStorage, LAYOUT_KEY, state);
}
addEventListener('pagehide', saveNow);
function load(state) {
  const known = state?.tabs || {};
  const clean = node => {
    if (node?.type === 'group') {
      const ids = (node.tabs || []).filter(id => known[id]);
      return ids.length ? { type: 'group', id: String(node.id), tabs: ids, active: ids.includes(node.active) ? node.active : ids[0], stacked: node.stacked === true, scroll: Number(node.scroll) || 0 } : null;
    }
    if (node?.type !== 'split' || !Array.isArray(node.children)) return null;
    const kept = node.children.map((child, index) => [clean(child), Number(node.sizes?.[index]) || 0.5]).filter(([child]) => child), total = kept.reduce((sum, [, size]) => sum + size, 0);
    return kept.length > 1 ? { type: 'split', dir: node.dir === 'column' ? 'column' : 'row', children: kept.map(([child]) => child), sizes: kept.map(([, size]) => size / total) } : kept[0]?.[0] || null;
  };
  const tree = clean(state?.root);
  if (!tree) return false;
  root = tree;
  for (const id of groups().flatMap(group => group.tabs)) tabs.set(id, { id, place: known[id].place || null, title: String(known[id].title || 'Início'), icon: known[id].icon || '', frame: null, win: null, seen: 0 });
  focused = groups().some(group => group.id === state.focused) ? state.focused : groups()[0].id;
  closed = Array.isArray(state.closed) ? state.closed : [];
  return true;
}
/** Só uma janela por vez guarda as abas para a próxima abertura; as outras começam limpas. */
const becomePrimary = () => CHILD || !navigator.locks ? Promise.resolve(!CHILD) : new Promise(resolve => {
  navigator.locks.request('teleios-janela-principal', { ifAvailable: true }, lock => { resolve(Boolean(lock)); return lock ? new Promise(() => {}) : null; }).catch(() => resolve(true));
});
async function start() {
  primary = await becomePrimary();
  const here = read(sessionStorage, LAYOUT_KEY), moved = CHILD && read(localStorage, MOVE_PREFIX + CHILD), last = primary && read(localStorage, LAYOUT_KEY);
  if (CHILD) write(localStorage, MOVE_PREFIX + CHILD, null);
  // Com uma aba só, a abertura segue "Tela inicial ao abrir", como sempre foi; com várias, volta tudo como estava.
  if (moved) { const tab = newTab(moved.place, moved.title, moved.icon); root = newGroup([tab.id]); focused = root.id; }
  else if (!(here && load(here)) && !(last && Object.keys(last.tabs || {}).length > 1 && load(last))) { const tab = newTab(); root = newGroup([tab.id]); focused = root.id; }
  if (location.search && !CHILD) history.replaceState(null, '', location.pathname);
  // Celulares e tablets lentos: a tira aparece mesmo se a abertura não avisar que terminou.
  if (CHILD || read(sessionStorage, 'teleios-abas-aberto')) document.body.classList.add('is-ready');
  write(sessionStorage, 'teleios-abas-aberto', 1);
  setTimeout(() => document.body.classList.add('is-ready'), 8000);
  draw(); save();
}

/* ---------- menus ---------- */
let menu = null;
function closeMenu() { if (!menu) return; const { element, back } = menu; menu = null; element.remove(); if (element.contains(document.activeElement) || document.activeElement === document.body) back?.focus?.(); }
/** `items`: [rótulo, ícone, ação, { off, checked }] ou null para uma linha. */
function openMenu(x, y, items, { label = 'Opções', back = null } = {}) {
  closeMenu();
  const element = make('tabs-menu');
  element.setAttribute('role', 'menu'); element.setAttribute('aria-label', label);
  for (const item of items) {
    if (!item) { element.append(make('tabs-menu-line')); continue; }
    const [text, glyph, run, { off = false, checked } = {}] = item, button = make('', 'button');
    button.type = 'button'; button.disabled = off;
    button.setAttribute('role', checked === undefined ? 'menuitem' : 'menuitemcheckbox');
    if (checked !== undefined) button.setAttribute('aria-checked', String(checked));
    button.innerHTML = `<span class="tabs-icon">${glyph || ''}</span><span class="tabs-title"></span>`;
    button.querySelector('.tabs-title').textContent = text;
    button.addEventListener('click', () => { closeMenu(); run(); });
    element.append(button);
  }
  document.body.append(element);
  element.style.left = `${clamp(x, 8, innerWidth - element.offsetWidth - 8)}px`;
  element.style.top = `${clamp(y, 8, innerHeight - element.offsetHeight - 8)}px`;
  menu = { element, back };
  element.addEventListener('keydown', event => {
    const options = [...element.querySelectorAll('button:not(:disabled)')], at = options.indexOf(document.activeElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: options.length - 1 }[event.key];
    if (to !== undefined) { event.preventDefault(); options[(to + options.length) % options.length].focus(); }
    else if (event.key === 'Escape' || event.key === 'Tab') { event.preventDefault(); closeMenu(); }
  });
  element.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
}
document.addEventListener('pointerdown', event => { if (menu && !menu.element.contains(event.target)) closeMenu(); }, true);
addEventListener('blur', () => setTimeout(() => { if (menu && document.activeElement?.tagName === 'IFRAME') closeMenu(); }, 0));

const stackItem = group => [group.stacked ? 'Desempilhar abas' : 'Empilhar abas', ICONS.stack, () => { group.stacked = !group.stacked; update(); reveal(group); }, { off: !group.stacked && group.tabs.length < 2 }];
function splitWith(tab, side) {
  const group = groupOf(tab.id);
  if (group.tabs.length < 2) { openTab(tab.place, { where: side === 'right' ? 'right' : 'down', from: tab.id, title: tab.title, icon: tab.icon }); return; }
  detachTab(tab); splitGroup(group, side, [tab.id]); update(); focusFrame(tab);
}
function tabMenu(tab, x, y, back) {
  const group = groupOf(tab.id), at = group.tabs.indexOf(tab.id), box = views.get(group.id).box, close = ids => { for (const id of ids) void closeTab(id); };
  openMenu(x, y, [
    ['Fechar', ICONS.close, () => void closeTab(tab.id)],
    ['Fechar as outras', '', () => close(group.tabs.filter(id => id !== tab.id)), { off: group.tabs.length < 2 }],
    ['Fechar as da direita', '', () => close(group.tabs.slice(at + 1)), { off: at === group.tabs.length - 1 }],
    null,
    ['Dividir à direita', ICONS.right, () => splitWith(tab, 'right'), { off: !fits(box, 'row') }],
    ['Dividir abaixo', ICONS.down, () => splitWith(tab, 'bottom'), { off: !fits(box, 'column') }],
    ['Mover para outra janela', ICONS.window, () => moveToWindow(tab)],
    null,
    stackItem(group)
  ], { label: `Opções da aba ${tab.title}`, back });
}
function listMenu(group, button) {
  const box = button.getBoundingClientRect(), area = views.get(group.id).box, tab = tabs.get(group.active);
  // No tablet não há clique direito: dividir também mora aqui.
  openMenu(box.right - 240, box.bottom + 4, [
    ['Dividir à direita', ICONS.right, () => splitWith(tab, 'right'), { off: !fits(area, 'row') }],
    ['Dividir abaixo', ICONS.down, () => splitWith(tab, 'bottom'), { off: !fits(area, 'column') }],
    stackItem(group),
    ['Reabrir a aba fechada', ICONS.reopen, reopenTab, { off: !closed.length }],
    null,
    ...group.tabs.map(id => tabs.get(id)).map(tab => [tab.title, tab.icon || ICONS.home, () => activate(tab.id), { checked: group.active === tab.id }])
  ], { label: 'Opções das abas', back: button });
}

/* ---------- clique, teclado e arraste ---------- */
stage.addEventListener('click', event => {
  const group = groups().find(item => item.id === event.target.closest('.tabs-group')?.dataset.group), id = event.target.closest('.tabs-tab')?.dataset.tab;
  if (!group) return;
  if (event.target.closest('[data-tabs-new]')) { focused = group.id; openTab(); }
  else if (event.target.closest('[data-tabs-list]')) listMenu(group, event.target.closest('button'));
  else if (event.target.closest('.tabs-close')) void closeTab(id);
  else if (id && !drag?.moved) activate(id);
});
stage.addEventListener('dblclick', event => { if (event.target.matches('.tabs-list, .tabs-strip')) { focused = event.target.closest('.tabs-group').dataset.group; openTab(); } });
stage.addEventListener('mousedown', event => { if (event.button === 1 && event.target.closest('.tabs-tab')) event.preventDefault(); });
stage.addEventListener('auxclick', event => { const id = event.target.closest('.tabs-tab')?.dataset.tab; if (event.button === 1 && id) void closeTab(id); });
stage.addEventListener('contextmenu', event => {
  const node = event.target.closest('.tabs-tab');
  event.preventDefault();
  if (node) tabMenu(tabs.get(node.dataset.tab), event.clientX, event.clientY, node.querySelector('.tabs-open'));
});
stage.addEventListener('keydown', event => {
  if (event.target.matches('.tabs-divider')) { resizeWithKeys(event); return; }
  if (!event.target.matches('.tabs-open') || event.altKey || event.ctrlKey || event.metaKey) return;
  const id = event.target.closest('.tabs-tab').dataset.tab, group = groupOf(id), at = group.tabs.indexOf(id);
  const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: group.tabs.length - 1 }[event.key];
  if (to !== undefined) { event.preventDefault(); group.active = group.tabs[(to + group.tabs.length) % group.tabs.length]; focused = group.id; update(); reveal(group); views.get(group.id).element.querySelector('.is-active .tabs-open').focus(); }
  else if (event.key === 'Delete') { event.preventDefault(); void closeTab(id); }
});

// No navegador, Ctrl+T, Ctrl+W e Ctrl+Tab são do próprio navegador; ali valem as versões com Alt.
function onKey(event) {
  const { code, shiftKey: shift } = event, mod = isMac ? event.metaKey : event.ctrlKey, alt = event.altKey && !event.ctrlKey && !event.metaKey && !isMac;
  if (event.isComposing || (code !== 'Tab' && !mod && !alt) || (mod && event.altKey)) return;
  let run = null;
  if (code === 'Tab') { if (event.ctrlKey && !event.altKey && !event.metaKey) run = () => step(shift ? -1 : 1); }
  else if (code === 'KeyT') run = shift ? reopenTab : () => openTab();
  else if (code === 'KeyW' && !shift) run = () => void closeTab(focusedGroup().active);
  else if (alt && !shift && /^Digit[1-9]$/.test(code)) run = () => { const ids = focusedGroup().tabs, at = Number(code.slice(5)); const id = at === 9 ? ids.at(-1) : ids[at - 1]; if (id) activate(id); };
  else if (alt && !shift && /Backslash$/.test(code)) run = () => { const tab = activeTab(); if (fits(views.get(focusedGroup().id).box, 'row')) splitWith(tab, 'right'); };
  if (!run) return;
  event.preventDefault(); event.stopImmediatePropagation();
  if (!event.repeat || code === 'Tab') run();
}
addEventListener('keydown', onKey, true);

let drag = null;
stage.addEventListener('pointerdown', event => {
  const line = event.target.closest('.tabs-divider');
  if (line && !event.button) { resizeFrom(line, event); return; }
  const node = event.target.closest('.tabs-tab');
  drag = null;
  if (!node || event.button || event.pointerType === 'touch' || event.target.closest('.tabs-close')) return;
  const current = drag = { id: node.dataset.tab, x: event.clientX, y: event.clientY, moved: false, target: null, ghost: null };
  // O nó pode ser redesenhado durante o arraste; quem segura o ponteiro é o palco.
  const move = moving => {
    if (!current.moved) {
      if (Math.hypot(moving.clientX - current.x, moving.clientY - current.y) < 6) return;
      current.moved = true;
      stage.setPointerCapture(event.pointerId);
      document.body.classList.add('is-dragging');
      current.ghost = make('tabs-ghost'); current.ghost.textContent = tabs.get(current.id)?.title || '';
      document.body.append(current.ghost);
    }
    current.ghost.style.transform = `translate(${moving.clientX + 10}px, ${moving.clientY + 12}px)`;
    current.target = dropTarget(current.id, moving.clientX, moving.clientY);
    hint.hidden = !current.target?.box;
    if (current.target?.box) { place(hint, current.target.box); hint.classList.toggle('is-line', current.target.at !== undefined); }
  };
  const end = ended => {
    for (const [type, handler] of [['pointermove', move], ['pointerup', end], ['pointercancel', end]]) removeEventListener(type, handler);
    removeEventListener('keydown', cancel, true);
    if (!current.moved) return;
    document.body.classList.remove('is-dragging');
    current.ghost.remove(); hint.hidden = true;
    if (ended.type === 'pointerup' && current.target) drop(current.id, current.target, ended);
    setTimeout(() => { if (drag === current) drag = null; }, 0);
  };
  const cancel = pressed => { if (pressed.key === 'Escape') { pressed.preventDefault(); end({ type: 'cancel' }); } };
  addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  addEventListener('keydown', cancel, true);
});
function dropTarget(id, x, y) {
  if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return { window: true };
  for (const group of groups()) {
    const view = views.get(group.id), { box } = view;
    if (x < box.left || x > box.left + box.width || y < box.top || y > box.top + box.height) continue;
    if (group.stacked || y < box.top + STRIP) {
      const nodes = [...(group.stacked ? view.spines : view.list).children], rects = nodes.map(node => node.getBoundingClientRect());
      let at = rects.findIndex(rect => x < rect.left + rect.width / 2);
      if (at < 0) at = rects.length;
      const edge = clamp(at < rects.length ? rects[at].left : rects.at(-1).right, box.left, box.left + box.width - 2);
      return { group, at, box: { left: edge - 1, top: box.top + (group.stacked ? 0 : 6), width: 3, height: group.stacked ? box.height : STRIP - 10 } };
    }
    const alone = group.tabs.length === 1 && group.tabs[0] === id, across = (x - box.left) / box.width, down = (y - box.top - STRIP) / (box.height - STRIP);
    const sides = [['left', across, 'row'], ['right', 1 - across, 'row'], ['top', down, 'column'], ['bottom', 1 - down, 'column']].filter(([, , dir]) => fits(box, dir)).sort((a, b) => a[1] - b[1]);
    const side = !alone && sides[0]?.[1] < 0.28 ? sides[0][0] : '';
    const inner = { left: box.left, top: box.top + STRIP, width: box.width, height: box.height - STRIP };
    if (!side) return group.tabs.includes(id) ? null : { group, at: undefined, box: inner };
    const half = side === 'left' || side === 'right' ? { ...inner, width: inner.width / 2, left: inner.left + (side === 'right' ? inner.width / 2 : 0) } : { ...inner, height: inner.height / 2, top: inner.top + (side === 'bottom' ? inner.height / 2 : 0) };
    return { group, side, box: half };
  }
  return null;
}
function drop(id, target, event) {
  const tab = tabs.get(id), from = groupOf(id);
  if (!tab || !from) return;
  if (target.window) { moveToWindow(tab, { x: event.screenX, y: event.screenY }); return; }
  if (target.side) { detachTab(tab); splitGroup(target.group, target.side, [id]); }
  else if (from === target.group) { const now = from.tabs.indexOf(id); from.tabs.splice(now, 1); from.tabs.splice(target.at > now ? target.at - 1 : target.at, 0, id); from.active = id; focused = from.id; }
  else { detachTab(tab); insertTab(tab, target.group, target.at); }
  update(); reveal(groupOf(id)); focusFrame(tab);
}

function setSplit({ split, index, total }, first) {
  const both = split.sizes[index] + split.sizes[index + 1], least = Math.min(both / 2, (split.dir === 'row' ? MIN_WIDTH : MIN_HEIGHT) / total);
  split.sizes[index] = clamp(first, least, both - least);
  split.sizes[index + 1] = both - split.sizes[index];
}
function resizeFrom(line, event) {
  const divider = dividers.find(item => item.node === line), row = divider.split.dir === 'row', from = row ? event.clientX : event.clientY, first = divider.split.sizes[divider.index];
  event.preventDefault();
  stage.setPointerCapture(event.pointerId);
  document.body.classList.add('is-dragging', `is-resizing-${divider.split.dir}`);
  let frame = 0;
  const move = moving => { setSplit(divider, first + ((row ? moving.clientX : moving.clientY) - from) / divider.total); frame ||= requestAnimationFrame(() => { frame = 0; layout(); }); };
  const end = () => {
    for (const [type, handler] of [['pointermove', move], ['pointerup', end], ['pointercancel', end]]) removeEventListener(type, handler);
    document.body.classList.remove('is-dragging', 'is-resizing-row', 'is-resizing-column');
    layout(); save();
  };
  addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
}
function resizeWithKeys(event) {
  const at = dividers.findIndex(item => item.node === event.target), divider = dividers[at], by = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
  if (!by) return;
  event.preventDefault();
  setSplit(divider, divider.split.sizes[divider.index] + by * 0.03);
  layout(); save(); dividers[at].node.focus();
}
stage.addEventListener('dblclick', event => {
  const divider = dividers.find(item => item.node === event.target);
  if (divider) { setSplit(divider, (divider.split.sizes[divider.index] + divider.split.sizes[divider.index + 1]) / 2); layout(); save(); }
});

/* ---------- tema, conta e o que as abas pedem ---------- */
function applyTheme(dark) {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#191919' : '#ffffff');
}
addEventListener('storage', event => { if (event.key === 'canvas-biblico-theme' || event.key === 'teleios-theme-v1') applyTheme(event.newValue === 'dark'); });

const api = window.teleiosTabs = {
  adopt,
  /** A aba conta onde está. */
  changed(id, { place: where, title, icon: tabIcon }) {
    const tab = tabs.get(id);
    if (!tab || (tab.title === title && tab.icon === tabIcon && JSON.stringify(tab.place) === JSON.stringify(where))) return;
    const redraw = tab.title !== title || tab.icon !== tabIcon;
    Object.assign(tab, { place: where, title, icon: tabIcon });
    if (tab.frame) tab.frame.title = title;
    if (redraw && !document.body.classList.contains('is-dragging')) draw();
    save();
  },
  theme: applyTheme,
  open: (where, options) => openTab(where, options),
  /** Menu de um item do app, desenhado aqui para poder passar por cima das outras áreas. */
  menu(id, x, y, where, info) {
    const box = tabs.get(id)?.frame?.getBoundingClientRect(), group = groupOf(id);
    if (!box || !group) return;
    const area = views.get(group.id).box, go = to => () => openTab(where, { where: to, from: id, ...info });
    openMenu(box.left + x, box.top + y, [
      ['Abrir em nova aba', ICONS.plus, go('tab')], ['Abrir à direita', ICONS.right, go('right'), { off: !fits(area, 'row') }],
      ['Abrir abaixo', ICONS.down, go('down'), { off: !fits(area, 'column') }], ['Abrir em outra janela', ICONS.window, go('window')]
    ], { label: `Abrir ${info.title || ''}`.trim(), back: { focus: () => focusFrame(tabs.get(id)) } });
  },
  /** Sem conta aberta, a tela de entrada ocupa a janela inteira, sem abas. */
  signedOut() {
    if (primary) write(localStorage, LAYOUT_KEY, null);
    root = null;
    write(sessionStorage, LAYOUT_KEY, null);
    if (CHILD) { window.close(); return; }
    write(sessionStorage, SINGLE_KEY, 1);
    location.replace(location.pathname);
  },
  reload: () => { saveNow(); location.reload(); },
  installPrompt: null
};
addEventListener('beforeinstallprompt', event => { event.preventDefault(); api.installPrompt = event; });
if (window.TeleiosWindows) window.TeleiosWindows.onmessage = event => activeTab()?.win?.TeleiosWindows?.onmessage?.(event);
if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' }).then(reg => reg.update().catch(() => {})).catch(() => {});

void start();
