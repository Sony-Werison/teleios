/**
 * Seleção do texto bíblico com o dedo ou com a caneta.
 *
 * A seleção do próprio navegador disputa o gesto com a rolagem e com a troca de capítulo, salta para o capítulo inteiro
 * quando o dedo passa entre as linhas e abre o menu do sistema. Aqui o gesto é da página: o trecho segue a palavra mais
 * próxima do dedo e nada abre sozinho. O mouse continua com a seleção do navegador.
 */
const HOLD_MS = 380;
const SLOP = 8;
const PEN_SLOP = 5;
const EDGE = 44;
const LINE_STICKINESS = 5; // o dedo parado entre duas linhas não fica alternando entre elas
const TOKEN = /[\p{L}\p{M}\p{N}]+(?:['’\-][\p{L}\p{M}\p{N}]+)*|[^\s\p{L}\p{M}\p{N}]+/gu;
const NOT_TEXT = '.verse-number,.footnote-anchor';
const CONTROLS = 'button,input,textarea,select,a,.verse-number,.footnote-anchor';

/** Trecho de palavras vizinhas em intervalos por versículo. */
export function rangesBetween(words, from, to) {
  const ranges = [];
  for (const word of words.slice(Math.min(from, to), Math.max(from, to) + 1)) {
    const last = ranges.at(-1);
    if (last?.number === word.number) last.end = word.end;
    else ranges.push({number: word.number, start: word.start, end: word.end});
  }
  return ranges;
}

/** Agrupa as caixas das palavras em linhas, na ordem do texto. */
export function linesOf(boxes) {
  const lines = [];
  for (const box of boxes) {
    const line = lines.at(-1), middle = (box.top + box.bottom) / 2;
    if (line && Math.abs(middle - (line.top + line.bottom) / 2) < (line.bottom - line.top) / 2) {
      line.boxes.push(box); line.top = Math.min(line.top, box.top); line.bottom = Math.max(line.bottom, box.bottom);
    } else lines.push({top: box.top, bottom: box.bottom, boxes: [box]});
  }
  return lines;
}

/** A palavra mais próxima do ponto: primeiro a linha, depois a posição nela. */
export function nearestWord(lines, x, y, current = null) {
  let line = null, best = Infinity;
  for (const item of lines) {
    const distance = Math.max(item.top - y, y - item.bottom, 0) + Math.abs((item.top + item.bottom) / 2 - y) / 1000 + (current && item !== current ? LINE_STICKINESS : 0);
    if (distance < best) { best = distance; line = item; }
  }
  if (!line) return null;
  let box = null; best = Infinity;
  for (const item of line.boxes) {
    const distance = Math.max(item.left - x, x - item.right, 0);
    if (distance < best) { best = distance; box = item; }
  }
  return {line, word: box.word};
}

function readWords(root) {
  const words = [], boxes = [], origin = root.getBoundingClientRect(), range = document.createRange();
  const dx = root.scrollLeft - origin.left, dy = root.scrollTop - origin.top;
  for (const verse of root.querySelectorAll('.verse-text')) {
    const walker = document.createTreeWalker(verse, NodeFilter.SHOW_TEXT, {acceptNode: node => node.parentElement.closest(NOT_TEXT) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT});
    let offset = 0;
    while (walker.nextNode()) {
      const node = walker.currentNode;
      for (const match of node.nodeValue.matchAll(TOKEN)) {
        const word = words.length, end = match.index + match[0].length;
        range.setStart(node, match.index); range.setEnd(node, end);
        const rects = [...range.getClientRects()].filter(rect => rect.width);
        if (!rects.length) continue;
        words.push({number: Number(verse.dataset.verse), start: offset + match.index, end: offset + end});
        for (const rect of rects) boxes.push({word, left: rect.left + dx, right: rect.right + dx, top: rect.top + dy, bottom: rect.bottom + dy});
      }
      offset += node.nodeValue.length;
    }
  }
  return {words, lines: linesOf(boxes)};
}

function scrollerOf(node) {
  for (let item = node; item && item !== document.body; item = item.parentElement) {
    if (item.scrollHeight > item.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(item).overflowY)) return item;
  }
  return null;
}

// Fora do HTML: o segundo leitor nasce como cópia do primeiro e herdaria a marca de já ligado.
const bound = new WeakSet();
const element = (tag, className) => Object.assign(document.createElement(tag), {className});

/**
 * onSelect(ranges) grava o trecho e redesenha os versículos com `.verse-multi-selected`; onMenu(ponto) abre as ações.
 * root._touchSelecting avisa os outros gestos (troca de capítulo) que este está em uso.
 */
export function bindTouchSelection(root, {onSelect, onMenu}) {
  if (!root || bound.has(root)) return;
  bound.add(root);
  let pointerType = 'mouse', pointerPressed = false, drag = null, ranges = null, numberTapped = false, frame = 0, releaseTimer = 0;
  const paint = element('div', 'touch-selection-paint');
  paint.setAttribute('aria-hidden', 'true');
  const handles = ['start', 'end'].map(side => {
    const handle = element('div', `touch-selection-handle is-${side}`);
    handle.setAttribute('aria-hidden', 'true');
    return handle;
  });
  const more = element('button', 'touch-selection-more');
  more.type = 'button'; more.hidden = true; more.textContent = 'Opções do trecho';
  root.parentElement.querySelectorAll('.touch-selection-more').forEach(copy => copy.remove());
  root.classList.remove('is-touch-input', 'is-touch-selecting');
  root.after(more);

  const local = (x, y) => { const box = root.getBoundingClientRect(); return [x - box.left + root.scrollLeft, y - box.top + root.scrollTop]; };

  function draw() {
    const from = Math.min(drag.anchor, drag.focus), to = Math.max(drag.anchor, drag.focus), bars = [];
    for (const line of drag.lines) {
      const picked = line.boxes.filter(box => box.word >= from && box.word <= to);
      if (!picked.length) continue;
      const bar = element('i', ''), left = Math.min(...picked.map(box => box.left)), right = Math.max(...picked.map(box => box.right));
      bar.style.cssText = `left:${left}px;top:${line.top}px;width:${right - left}px;height:${line.bottom - line.top}px`;
      bars.push(bar);
    }
    paint.replaceChildren(...bars);
    if (paint.parentNode !== root) root.append(paint);
  }

  function follow() {
    const [x, y] = local(drag.x + drag.offsetX, drag.y + drag.offsetY), hit = nearestWord(drag.lines, x, y, drag.line);
    if (!hit) return;
    drag.line = hit.line;
    if (hit.word !== drag.focus) { drag.focus = hit.word; draw(); }
  }

  function autoScroll() {
    if (!drag) return;
    const box = drag.scroller?.getBoundingClientRect();
    if (box && drag.moved) {
      const top = Math.max(0, box.top), bottom = Math.min(innerHeight, box.bottom);
      const push = drag.y < top + EDGE ? drag.y - top - EDGE : drag.y > bottom - EDGE ? drag.y - bottom + EDGE : 0;
      if (push) { drag.scroller.scrollTop += Math.max(-14, Math.min(14, push / 3)); follow(); }
    }
    frame = requestAnimationFrame(autoScroll);
  }

  /** Começa em um ponto da tela ou, ao arrastar uma alça, com a outra ponta do trecho fixa. */
  function begin(x, y, fixed = null, offsetX = 0, offsetY = 0) {
    const {words, lines} = readWords(root), hit = nearestWord(lines, ...local(x + offsetX, y + offsetY));
    if (!hit) return false;
    document.getSelection()?.removeAllRanges();
    let anchor = hit.word;
    if (fixed) {
      const index = fixed.side === 'start'
        ? words.findIndex(word => word.number === fixed.number && word.end > fixed.at)
        : words.findLastIndex(word => word.number === fixed.number && word.start < fixed.at);
      if (index >= 0) anchor = index;
    }
    drag = {words, lines, line: hit.line, anchor, focus: hit.word, x, y, offsetX, offsetY, moved: false, scroller: scrollerOf(root)};
    root._touchSelecting = true;
    root.classList.add('is-touch-selecting');
    more.hidden = true;
    draw();
    frame = requestAnimationFrame(autoScroll);
    return true;
  }

  function move(x, y) { drag.x = x; drag.y = y; drag.moved = true; follow(); }

  function finish() {
    if (!drag) return;
    const picked = rangesBetween(drag.words, drag.anchor, drag.focus);
    cancelAnimationFrame(frame);
    drag = null;
    root._touchSelecting = false;
    root.classList.remove('is-touch-selecting');
    paint.remove();
    ranges = picked;
    onSelect(picked);
    place();
  }

  /** Alças e botão acompanham o que está desenhado: quando a marcação sai do texto, eles saem junto. */
  function place() {
    if (drag) return;
    const marked = ranges ? root.querySelectorAll('.verse-multi-selected') : [];
    if (!marked.length) { ranges = null; for (const handle of handles) handle.remove(); }
    const wholeVerse = numberTapped && root.querySelector('.verse-text.is-selected');
    more.hidden = !marked.length && !wholeVerse;
    if (!more.hidden) {
      more.style.top = `${root.offsetTop + root.clientHeight - more.offsetHeight - 10}px`;
      more.style.left = `${root.offsetLeft + root.clientWidth / 2}px`;
    }
    if (!marked.length) return;
    const first = marked[0].getClientRects()[0], last = [...marked[marked.length - 1].getClientRects()].at(-1);
    if (!first || !last) { more.hidden = true; for (const handle of handles) handle.remove(); return; }
    const rtl = getComputedStyle(marked[0]).direction === 'rtl';
    [[first, rtl], [last, !rtl]].forEach(([rect, atRight], index) => {
      const [x, y] = local(atRight ? rect.right : rect.left, rect.top), handle = handles[index];
      handle.style.left = `${x}px`; handle.style.top = `${y}px`; handle.style.setProperty('--line', `${rect.height}px`);
      if (handle.parentNode !== root) root.append(handle);
    });
  }

  handles.forEach((handle, index) => {
    handle.addEventListener('pointerdown', event => {
      if (!ranges || drag) return;
      event.preventDefault(); event.stopPropagation();
      const box = handle.getBoundingClientRect(), line = parseFloat(handle.style.getPropertyValue('--line')) || 0;
      const fixed = index ? {side: 'start', number: ranges[0].number, at: ranges[0].start} : {side: 'end', number: ranges.at(-1).number, at: ranges.at(-1).end};
      // O ponto que vale é a linha do texto, e não a bolinha embaixo dela, que é onde o dedo está.
      const inward = (index === 0) === (getComputedStyle(root.querySelector('.verse-multi-selected') || root).direction !== 'rtl') ? 2 : -2;
      if (!begin(event.clientX, event.clientY, fixed, box.left + box.width / 2 + inward - event.clientX, box.top + line / 2 - event.clientY)) return;
      handle.setPointerCapture(event.pointerId);
    });
    handle.addEventListener('pointermove', event => { if (drag && handle.hasPointerCapture(event.pointerId)) move(event.clientX, event.clientY); });
    for (const type of ['pointerup', 'pointercancel']) handle.addEventListener(type, () => finish());
    // Sem isto o toque na alça vira clique no texto e desfaz a seleção.
    handle.addEventListener('touchstart', event => { event.preventDefault(); event.stopPropagation(); }, {passive: false});
    for (const type of ['mousedown', 'mouseup', 'click']) handle.addEventListener(type, event => event.stopPropagation());
  });

  root.addEventListener('pointerdown', event => {
    pointerType = event.pointerType; pointerPressed = true;
    clearTimeout(releaseTimer);
    root.classList.toggle('is-touch-input', pointerType !== 'mouse');
    numberTapped = pointerType !== 'mouse' && !!event.target.closest?.('.verse-number');
  }, true);
  for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, event => {
    // Quando a rolagem assume, o navegador encerra o ponteiro com o dedo ainda na tela.
    if (!pointerPressed || type === 'pointercancel' && drag) return;
    pointerPressed = false;
    releaseTimer = setTimeout(() => root.classList.remove('is-touch-input'), 500);
  }, true);

  // O toque longo também dispara o menu de contexto, que com o dedo ou a caneta não deve abrir.
  root.addEventListener('contextmenu', event => {
    if (pointerType === 'mouse') return;
    event.preventDefault(); event.stopImmediatePropagation();
  }, true);

  root.addEventListener('touchstart', event => {
    if (drag || event.touches.length !== 1) return;
    const target = event.target;
    if (target.closest?.(CONTROLS) || !root.querySelector('.verse-text')) return;
    const pen = pointerType === 'pen', startX = event.touches[0].clientX, startY = event.touches[0].clientY;
    let waiting = true;
    const stopWaiting = () => { waiting = false; clearTimeout(timer); };
    const timer = setTimeout(() => {
      if (!waiting || !root.isConnected || !target.closest?.('.verse-text')) return;
      stopWaiting();
      if (begin(startX, startY)) try { navigator.vibrate?.(12); } catch {}
    }, HOLD_MS);
    // No alvo do toque, e não na página: ele continua recebendo o gesto mesmo que o texto seja redesenhado no meio.
    const onMove = moved => {
      if (waiting && moved.touches.length > 1) return stopWaiting();
      const {clientX: x, clientY: y} = moved.touches[0], dx = Math.abs(x - startX), dy = Math.abs(y - startY);
      if (waiting && pen && target.closest?.('.verse-text')) {
        // Caneta de lado seleciona na hora; para cima ou para baixo continua rolando.
        if (Math.hypot(dx, dy) < PEN_SLOP) { moved.preventDefault(); return; }
        stopWaiting();
        if (dx >= dy) begin(startX, startY);
      } else if (waiting && Math.hypot(dx, dy) > SLOP) stopWaiting();
      if (!drag) return;
      moved.preventDefault();
      move(x, y);
    };
    const onEnd = ended => {
      if (ended.touches.length) return;
      stopWaiting();
      target.removeEventListener('touchmove', onMove);
      target.removeEventListener('touchend', onEnd);
      target.removeEventListener('touchcancel', onEnd);
      if (!drag) return;
      if (ended.cancelable) ended.preventDefault();
      finish();
    };
    target.addEventListener('touchmove', onMove, {passive: false});
    target.addEventListener('touchend', onEnd, {passive: false});
    target.addEventListener('touchcancel', onEnd);
  }, {passive: true});

  more.addEventListener('click', event => {
    event.stopPropagation();
    const box = more.getBoundingClientRect();
    onMenu({clientX: box.left, clientY: box.top});
  });
  new MutationObserver(records => {
    if (records.every(record => [...record.addedNodes, ...record.removedNodes].every(node => node === paint || handles.includes(node)) && record.type === 'childList')) return;
    place();
  }).observe(root, {childList: true, subtree: true, attributes: true, attributeFilter: ['class']});
  new ResizeObserver(() => place()).observe(root);
}
