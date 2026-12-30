// Reordenar arrastando: um "fantasma" segue o ponteiro (mouse, dedo ou caneta) e o
// próprio item, esmaecido, já ocupa o lugar onde vai cair.

const EDGE = 76, MAX_SPEED = 16;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * stage: área que recebe a classe is-sorting; list: lista de onde o item sai;
 * lists: todas as listas que aceitam o item; zone(list): bloco que representa a lista;
 * reorder: falso quando a lista não tem ordem própria; dropInto(x, y): lugar que recebe o
 * item inteiro, como uma pasta, se o ponteiro estiver sobre um; onSort(ghost): a ordem mudou;
 * onEnd(moved, top, into): moved diz se mudou de lugar, top é a altura na tela onde ele caiu
 * e into é o lugar que o recebeu.
 */
export function startSort({ event, item, stage, stageClass = '', lists, zone = list => list, scroller, ghostHost, reorder = true, dropInto, onSort, onEnd }) {
  const home = { list: item.parentElement, next: item.nextElementSibling };
  const grip = event.target.closest('button') || item;
  const id = event.pointerId, startY = event.clientY, startX = event.clientX;
  let ghost = null, frame = 0, pointerY = startY, pointerX = startX, grab = 0, left = 0, ghostHeight = 0, width = 0, into = null;

  const itemsOf = list => [...list.children];
  // Posição de layout, sem contar as animações em andamento.
  const topOf = node => { let top = 0; for (let at = node; at && at !== stage; at = at.offsetParent) top += at.offsetTop; return top; };

  function begin() {
    const gripTop = grip.getBoundingClientRect().top;
    width = item.offsetWidth;
    stage.style.minHeight = `${stage.offsetHeight}px`;
    stage.classList.add('is-sorting', ...(stageClass ? [stageClass] : []));
    // Os blocos encolhem; o item continua debaixo do ponteiro.
    scroller.scrollTop += grip.getBoundingClientRect().top - gripTop;
    const rest = gripTop - grip.getBoundingClientRect().top;
    if (rest > 0) stage.style.paddingTop = `${rest}px`;
    const box = item.getBoundingClientRect();
    grab = startY - box.top; left = box.left; ghostHeight = box.height;
    ghost = item.cloneNode(true);
    const typed = item.querySelectorAll('input, textarea');
    ghost.querySelectorAll('input, textarea').forEach((field, index) => { field.value = typed[index].value; });
    ghost.classList.add('bs-drag-ghost');
    ghost.inert = true;
    ghost.setAttribute('aria-hidden', 'true');
    ghost.style.width = `${width}px`;
    ghostHost.append(ghost);
    item.classList.add('is-drop-preview');
    document.documentElement.classList.add('is-drag-sorting');
    try { scroller.setPointerCapture(id); } catch {}
    place();
    frame = requestAnimationFrame(autoScroll);
  }

  function place() {
    // Sobre uma pasta, o fantasma vira um cartão pequeno ao lado do ponteiro, para o nome dela aparecer.
    if (into) { ghost.style.transform = `translate(${Math.max(8, Math.min(pointerX + 12, innerWidth - ghost.offsetWidth - 8))}px, ${pointerY + 18}px)`; return; }
    const reach = dropInto ? Infinity : 24;
    ghost.style.transform = `translate(${left + Math.max(-reach, Math.min(reach, pointerX - startX))}px, ${pointerY - grab}px)`;
  }

  function setInto(target) {
    if (target === into) return;
    into?.classList.remove('is-drop-into');
    into = target;
    into?.classList.add('is-drop-into');
    ghost.classList.toggle('is-over-target', Boolean(into));
    ghost.style.width = into ? 'min(240px, 70vw)' : `${width}px`;
    place();
  }

  function retarget() {
    if (dropInto) {
      setInto(dropInto(pointerX, pointerY));
      if (into) { if (item.nextElementSibling !== home.next) move(home.list, home.next); return; }
    }
    if (!reorder) return;
    const stageTop = stage.getBoundingClientRect().top, top = pointerY - grab - stageTop, bottom = top + ghostHeight, middle = top + ghostHeight / 2;
    const middleOf = node => topOf(node) + node.offsetHeight / 2;
    let list = lists[0];
    for (const other of lists) if (topOf(zone(other)) <= middle) list = other;
    const others = itemsOf(list).filter(other => other !== item);
    let next;
    if (list !== item.parentElement) next = others.find(other => middleOf(other) > middle) || null;
    else {
      const from = itemsOf(list).indexOf(item);
      // Entre pastas, o meio da linha é para entrar nela; só a borda troca a ordem.
      const at = pointerY - stageTop, edge = (other, part) => topOf(other) + other.offsetHeight * part;
      next = others.find((other, index) => dropInto ? at < edge(other, index < from ? 0.25 : 0.75) : index < from ? top < middleOf(other) : bottom <= middleOf(other)) || null;
    }
    if (list === item.parentElement && next === item.nextElementSibling) return;
    move(list, next);
  }

  // Os vizinhos deslizam até o lugar novo.
  function move(list, next) {
    const zones = [...new Set(lists.map(zone))], rows = lists.flatMap(itemsOf), moving = [...new Set([...zones, ...rows])].filter(node => node !== stage && node !== item);
    const before = new Map(moving.map(node => [node, node.getBoundingClientRect().top]));
    list.insertBefore(item, next);
    onSort?.(ghost);
    if (calm()) return;
    for (const node of moving) for (const animation of node.getAnimations()) if (animation.id === 'sort') animation.cancel();
    const shift = new Map(moving.map(node => [node, before.get(node) - node.getBoundingClientRect().top]));
    for (const node of moving) {
      const parent = zones.find(other => other !== node && other.contains(node));
      const by = shift.get(node) - (shift.get(parent) || 0);
      if (Math.abs(by) > 0.5) node.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], { id: 'sort', duration: 170, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' });
    }
  }

  function autoScroll() {
    const box = scroller.getBoundingClientRect(), top = Math.max(0, box.top), bottom = Math.min(innerHeight, box.bottom);
    const push = pointerY < top + EDGE ? pointerY - top - EDGE : pointerY > bottom - EDGE ? pointerY - bottom + EDGE : 0;
    // Só rola enquanto houver itens fora da tela naquela direção.
    const zones = lists.map(zone), first = (zones[0] === stage ? stage.firstElementChild : zones[0]).getBoundingClientRect().top, last = (zones[0] === stage ? stage.lastElementChild : zones[zones.length - 1]).getBoundingClientRect().bottom;
    if (push && (dropInto || (push < 0 ? first < top + EDGE : last > bottom - EDGE))) { const was = scroller.scrollTop; scroller.scrollTop += Math.round(Math.max(-1, Math.min(1, push / EDGE)) * MAX_SPEED); if (scroller.scrollTop !== was) retarget(); }
    frame = requestAnimationFrame(autoScroll);
  }

  const onMove = moving => {
    if (moving.pointerId !== id) return;
    pointerY = moving.clientY; pointerX = moving.clientX;
    if (!ghost) { if (Math.hypot(pointerX - startX, pointerY - startY) < 4) return; begin(); }
    place();
    retarget();
  };
  const onUp = ended => { if (ended.pointerId === id) finish(ended.type === 'pointerup'); };
  const onKey = pressed => { if (pressed.key === 'Escape') { pressed.preventDefault(); pressed.stopPropagation(); finish(false); } };
  function finish(keep) {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
    window.removeEventListener('keydown', onKey, true);
    cancelAnimationFrame(frame);
    if (!ghost) { onEnd(false, null, null); return; }
    const target = keep ? into : null;
    if (!target && into) setInto(null);
    if (!keep) move(home.list, home.next);
    const top = item.getBoundingClientRect().top;
    const settle = () => {
      into?.classList.remove('is-drop-into');
      ghost.remove();
      stage.classList.remove('is-sorting', ...(stageClass ? [stageClass] : []));
      stage.style.minHeight = stage.style.paddingTop = '';
      item.classList.remove('is-drop-preview');
      document.documentElement.classList.remove('is-drag-sorting');
      onEnd(keep && (item.parentElement !== home.list || item.nextElementSibling !== home.next), top, target);
    };
    if (calm()) { settle(); return; }
    const box = target?.getBoundingClientRect();
    const end = box ? { transform: `translate(${box.left}px, ${box.top + (box.height - ghostHeight) / 2}px) scale(0.6)`, opacity: 0 } : { transform: `translate(${item.getBoundingClientRect().left}px, ${top}px)` };
    const landing = ghost.animate([{ transform: ghost.style.transform }, end], { duration: 150, easing: 'ease-out', fill: 'forwards' });
    landing.finished.then(settle, settle);
  }
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  window.addEventListener('keydown', onKey, true);
}
