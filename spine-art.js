// Arte da lombada: recorte vertical da capa, contraste do texto e a janela "Personalizar lombada".

export const SPINE_MIN_SIZE = 0.35;
const LIGHT_INK = [248, 246, 241];
const DARK_INK = [20, 18, 16];
// Folga acima dos 4,5:1 da WCAG AA: o brilho e a sombra da lombada ainda passam por cima da arte.
const ART_CONTRAST = 5.6;
const MIN_CONTRAST = 4.5;

export function spineLuz([r, g, b]) {
  const f = v => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export function spineContraste(a, b) {
  const la = spineLuz(a);
  const lb = spineLuz(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export const spineRgbCss = rgb => `rgb(${rgb.map(Math.round).join(',')})`;

const mix = (from, to, amount) => from.map((v, i) => v + (to[i] - v) * amount);
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/** Cores do texto sobre fundo liso. O destaque da capa só vale quando contrasta com o fundo. */
export function spineSolidInk(fundo, destaque = null) {
  const light = spineContraste(fundo, [255, 255, 255]) > spineContraste(fundo, [0, 0, 0]);
  const soft = light ? LIGHT_INK : DARK_INK;
  // Em tons médios o creme e o quase preto não bastam; o branco e o preto puros sempre passam.
  const ink = spineContraste(fundo, soft) >= MIN_CONTRAST ? soft : light ? [255, 255, 255] : [0, 0, 0];
  const faded = mix(fundo, ink, 0.88);
  return {
    title: destaque && spineContraste(destaque, fundo) >= MIN_CONTRAST ? destaque : ink,
    author: spineContraste(faded, fundo) >= MIN_CONTRAST ? faded : ink
  };
}

/** Menor véu que deixa o texto legível no pior ponto da arte. Sem leitura dos pixels, supõe branco e preto juntos. */
export function spineArtInk(pixels) {
  const lows = new Map();
  const sum = [0, 0, 0];
  let count = 0;
  for (let i = 0; pixels && i < pixels.length; i += 4) {
    const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
    sum[0] += r; sum[1] += g; sum[2] += b; count++;
    lows.set((r >> 3) << 10 | (g >> 3) << 5 | b >> 3, [r & 248, g & 248, b & 248]);
  }
  const average = count ? sum.map(v => v / count) : [128, 128, 128];
  const darkest = count ? [...lows.values()] : [[0, 0, 0]];
  const lightest = count ? darkest.map(c => c.map(v => v + 7)) : [[255, 255, 255]];
  const veilFor = (ink, veil, colors) => {
    let alpha = 0;
    while (alpha < 1 && colors.some(c => spineContraste(mix(c, veil, alpha), ink) < ART_CONTRAST)) alpha += 0.02;
    return { ink, veil, alpha: Math.min(1, alpha) };
  };
  const light = veilFor(LIGHT_INK, average.map(v => v * 0.18), lightest);
  const dark = veilFor(DARK_INK, mix(average, [255, 255, 255], 0.85), darkest);
  // O véu escuro preserva melhor as cores da arte; o claro só entra quando cobre bem menos.
  return light.alpha <= dark.alpha + 0.12 ? light : dark;
}

const coverKey = url => {
  let h = 5381;
  for (const ch of String(url || '')) h = (Math.imul(h, 33) ^ ch.codePointAt(0)) >>> 0;
  return h.toString(36);
};

/** Recorte salvo do livro, ou null. O recorte pertence à capa em que foi feito: trocar a capa volta ao padrão. */
export function getSpineCrop(book, coverUrl) {
  const crop = book?.spineCrop;
  if (!coverUrl || !crop || crop.cover !== coverKey(coverUrl)) return null;
  const { x, y, size } = crop;
  if (![x, y, size].every(Number.isFinite)) return null;
  return { x: clamp(x, 0, 1), y: clamp(y, 0, 1), size: clamp(size, SPINE_MIN_SIZE, 1) };
}

/** Área da capa, em pixels da imagem. x e y são o centro do recorte, de 0 a 1. */
export function spineCropRect(crop, imageWidth, imageHeight, spineRatio) {
  const height = Math.min(imageHeight, imageWidth / spineRatio) * crop.size;
  const width = height * spineRatio;
  return {
    x: clamp(crop.x * imageWidth - width / 2, 0, imageWidth - width),
    y: clamp(crop.y * imageHeight - height / 2, 0, imageHeight - height),
    width,
    height
  };
}

/** Desenha o recorte e o véu no canvas (já em escala de tela) e devolve as cores do texto. */
export function drawSpineArt(ctx, img, crop, W, H) {
  const area = spineCropRect(crop, img.naturalWidth, img.naturalHeight, W / H);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, area.x, area.y, area.width, area.height, 0, 0, W, H);
  let pixels = null;
  try {
    pixels = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height).data;
  } catch {
    // Capa de site que não libera a leitura dos pixels: vale o véu do pior caso.
  }
  const { ink, veil, alpha } = spineArtInk(pixels);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = spineRgbCss(veil);
  ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 1;
  return { bg: spineRgbCss(veil), titleColor: spineRgbCss(ink), authorColor: spineRgbCss(ink), halo: `0 0 3px ${spineRgbCss(veil)}, 0 0 6px ${spineRgbCss(veil)}`, artPct: 0 };
}

const artImages = new Map();
/** Imagem para o recorte: a que permite ler os pixels ou, na falta dela, a comum. */
export function loadSpineArtImage(url, resolveReadable) {
  if (!artImages.has(url)) {
    const task = resolveReadable(url).then(readable => readable || new Promise(resolve => {
      const img = new Image();
      img.referrerPolicy = 'no-referrer';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    })).then(img => {
      if (!img) artImages.delete(url);
      return img;
    });
    artImages.set(url, task);
  }
  return artImages.get(url);
}

export function openSpineDialog({ book, coverUrl, width, height, escapeHtml, loadImage, paint, onSave }) {
  const saved = getSpineCrop(book, coverUrl);
  let crop = saved || { x: 0.5, y: 0.5, size: 1 };
  let image = null;
  const author = String(book.author || '').trim();
  const dialog = document.createElement('dialog');
  dialog.className = 'app-modal-dialog bs-modal-dialog bs-spine-dialog';
  dialog.setAttribute('aria-labelledby', 'bs-spine-dialog-title');
  dialog.innerHTML = `
    <form class="app-modal-card bs-modal-card" novalidate>
      <div class="rp-modal-head">
        <h2 id="bs-spine-dialog-title">Personalizar lombada</h2>
        <button type="button" class="rp-icon-btn" data-spine-cancel aria-label="Fechar">✕</button>
      </div>
      <p class="bs-spine-help">Arraste a faixa sobre a capa para escolher a arte da lombada.</p>
      <div class="bs-spine-editor">
        <div class="bs-spine-stage" data-spine-stage>
          <span class="bs-spine-loading" data-spine-loading role="status">Carregando a capa…</span>
          <button type="button" class="bs-spine-frame" data-spine-frame hidden aria-label="Faixa da lombada. Use as setas do teclado para mover."></button>
        </div>
        <figure class="bs-spine-result">
          <div class="bs-spine-preview" data-spine-preview style="--spine-w:${width}px;--spine-h:${height}px">
            <canvas class="bs-spine-canvas" data-w="${width}" data-h="${height}" aria-hidden="true"></canvas>
            <span class="bs-spine-label" aria-hidden="true">
              <span class="bs-spine-title">${escapeHtml(book.title)}</span>
              ${author ? `<span class="bs-spine-author">${escapeHtml(author)}</span>` : ''}
            </span>
          </div>
          <figcaption>Prévia</figcaption>
        </figure>
      </div>
      <label class="bs-spine-zoom">
        <span>Aproximar</span>
        <input type="range" data-spine-zoom min="0" max="100" step="1" value="${Math.round((1 - crop.size) / (1 - SPINE_MIN_SIZE) * 100)}" disabled>
      </label>
      <div class="app-modal-actions">
        ${saved ? '<button type="button" class="rp-secondary-btn bs-spine-reset" data-spine-reset>Voltar ao padrão</button>' : ''}
        <button type="button" class="rp-secondary-btn" data-spine-cancel>Cancelar</button>
        <button type="submit" class="rp-primary-btn" data-spine-save disabled>Salvar lombada</button>
      </div>
    </form>
  `;
  document.body.append(dialog);
  const find = name => dialog.querySelector(`[data-spine-${name}]`);
  const stage = find('stage'), frame = find('frame'), zoom = find('zoom'), preview = find('preview');
  const close = () => { dialog.close(); dialog.remove(); };

  const draw = () => {
    if (!image) return;
    const area = spineCropRect(crop, image.naturalWidth, image.naturalHeight, width / height);
    // Guarda o centro já dentro da capa, para o arraste não "acumular" além da borda.
    crop.x = (area.x + area.width / 2) / image.naturalWidth;
    crop.y = (area.y + area.height / 2) / image.naturalHeight;
    frame.style.left = `${area.x / image.naturalWidth * 100}%`;
    frame.style.top = `${area.y / image.naturalHeight * 100}%`;
    frame.style.width = `${area.width / image.naturalWidth * 100}%`;
    frame.style.height = `${area.height / image.naturalHeight * 100}%`;
    paint(preview, image, crop);
  };
  let queued = 0;
  const redraw = () => { queued ||= requestAnimationFrame(() => { queued = 0; draw(); }); };

  let drag = null;
  stage.addEventListener('pointerdown', event => {
    if (!image || event.button !== 0) return;
    event.preventDefault();
    const box = stage.getBoundingClientRect();
    if (event.target !== frame) {
      crop.x = (event.clientX - box.left) / box.width;
      crop.y = (event.clientY - box.top) / box.height;
      draw();
    }
    drag = { id: event.pointerId, dx: crop.x - event.clientX / box.width, dy: crop.y - event.clientY / box.height, box };
    stage.setPointerCapture(event.pointerId);
    frame.focus({ preventScroll: true });
  });
  stage.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    crop.x = drag.dx + event.clientX / drag.box.width;
    crop.y = drag.dy + event.clientY / drag.box.height;
    redraw();
  });
  for (const type of ['pointerup', 'pointercancel']) stage.addEventListener(type, () => { drag = null; });
  frame.addEventListener('keydown', event => {
    const step = event.shiftKey ? 0.1 : 0.02;
    const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
    if (!move) return;
    event.preventDefault();
    crop.x += move[0];
    crop.y += move[1];
    draw();
  });
  zoom.addEventListener('input', () => {
    crop.size = 1 - Number(zoom.value) / 100 * (1 - SPINE_MIN_SIZE);
    redraw();
  });

  dialog.querySelectorAll('[data-spine-cancel]').forEach(btn => btn.addEventListener('click', close));
  dialog.addEventListener('cancel', () => dialog.remove());
  dialog.addEventListener('click', event => { if (event.target === dialog) close(); });
  find('reset')?.addEventListener('click', () => { if (onSave(null)) close(); });
  dialog.querySelector('form').addEventListener('submit', event => {
    event.preventDefault();
    if (!image) return;
    draw();
    const round = value => Math.round(value * 10000) / 10000;
    if (onSave({ x: round(crop.x), y: round(crop.y), size: round(crop.size), cover: coverKey(coverUrl) })) close();
  });

  dialog.showModal();
  loadImage(coverUrl).then(loaded => {
    if (!dialog.isConnected) return;
    if (!loaded) {
      find('loading').textContent = 'Não foi possível carregar a capa. Confira a conexão e tente de novo.';
      return;
    }
    image = loaded;
    const cover = loaded.cloneNode();
    cover.alt = '';
    cover.draggable = false;
    find('loading').remove();
    stage.prepend(cover);
    stage.classList.add('is-ready');
    frame.hidden = false;
    zoom.disabled = false;
    find('save').disabled = false;
    draw();
    frame.focus({ preventScroll: true });
  });
}
