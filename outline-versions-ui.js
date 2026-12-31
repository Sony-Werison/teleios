// Janela "Versões anteriores": escolher por data, comparar com o esboço atual e recuperar.
import { compareOutlines, outlineBlocks } from './outline-versions.js';

const CLOSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>';
const BACK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>';
const startOfDay = date => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const clock = at => new Date(at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
function dayLabel(at) {
  const date = new Date(at), today = new Date(), days = Math.round((startOfDay(today) - startOfDay(date)) / 864e5);
  if (days <= 0) return 'Hoje';
  if (days === 1) return 'Ontem';
  return date.toLocaleDateString('pt-BR', { ...(days < 7 ? { weekday: 'long' } : {}), day: 'numeric', month: 'long', ...(date.getFullYear() === today.getFullYear() ? {} : { year: 'numeric' }) });
}
export const versionLabel = at => { const day = dayLabel(at); return `${day === 'Hoje' || day === 'Ontem' ? day.toLowerCase() : day}, ${clock(at)}`; };
const wordCount = blocks => blocks.reduce((sum, block) => sum + block.text.split(/\s+/).filter(Boolean).length, 0);

function comparison(version, current) {
  const box = document.createDocumentFragment();
  for (const row of compareOutlines(version, current)) {
    const kind = row.parts.every(part => part.type === 'old') ? 'old' : row.parts.every(part => part.type === 'new') ? 'new' : '';
    if (row.tag === 'hr') { box.append(document.createElement('hr')); continue; }
    const element = document.createElement(row.tag === 'li' ? 'p' : row.tag);
    if (row.tag === 'li') { element.className = 'outline-version-item'; element.style.setProperty('--depth', row.depth); }
    if (kind) element.dataset.change = kind;
    for (const part of row.parts) {
      const piece = part.type === 'same' ? document.createTextNode(part.text) : document.createElement(part.type === 'old' ? 'del' : 'ins');
      if (part.type !== 'same') piece.textContent = part.text;
      element.append(piece);
    }
    box.append(element);
  }
  return box;
}

const OUTLINE_WORDS = {
  kept: 'O esboço atual também fica guardado nesta lista.', only: 'Só no esboço atual', equal: 'Esta versão é igual ao esboço atual.',
  format: 'O texto é o mesmo do esboço atual. Só a formatação mudou.', none: 'Ainda não há versões anteriores deste esboço. O Téleios passa a guardar uma sempre que você voltar a mudar o texto.'
};
export const NOTE_WORDS = {
  kept: 'A nota atual também fica guardada nesta lista.', only: 'Só na nota atual', equal: 'Esta versão é igual à nota atual.',
  format: 'O texto é o mesmo da nota atual. Só a formatação mudou.', none: 'Ainda não há versões anteriores desta nota. O Téleios passa a guardar uma sempre que você voltar a mudar o texto.'
};
/**
 * @param words frases da janela, que mudam entre esboço e nota
 * @param load devolve { versions, complete }
 * @param current HTML do esboço de agora
 * @param restore recupera a versão escolhida; devolve false se não foi possível
 */
export async function openOutlineVersions({ load, current, sanitize, canRestore, restore, words = OUTLINE_WORDS }) {
  document.querySelector('#outline-versions-dialog')?.remove();
  const dialog = document.createElement('dialog');
  dialog.id = 'outline-versions-dialog';
  dialog.className = 'outline-versions-dialog';
  dialog.dataset.view = 'list';
  dialog.setAttribute('aria-labelledby', 'outline-versions-title');
  dialog.innerHTML = `<header><h2 id="outline-versions-title">Versões anteriores</h2><button type="button" class="icon-button" data-version-close title="Fechar" aria-label="Fechar">${CLOSE}</button></header>
    <p class="outline-versions-message" role="status">Carregando as versões…</p>
    <div class="outline-versions-body" hidden>
      <nav class="outline-versions-list" aria-label="Versões por data"></nav>
      <section class="outline-version-view" aria-label="Versão escolhida">
        <div class="outline-version-bar">
          <button type="button" class="icon-button outline-version-back" data-version-back title="Todas as versões" aria-label="Todas as versões">${BACK}</button>
          <strong data-version-name></strong>
          <div class="outline-version-modes" role="group" aria-label="Como ver"><button type="button" data-version-mode="compare">Comparar</button><button type="button" data-version-mode="text">Só esta versão</button></div>
        </div>
        <p class="outline-version-legend"></p>
        <article class="outline-version-text" tabindex="0"></article>
        <footer><p>${words.kept}</p><button type="button" class="primary" data-version-restore>Recuperar esta versão</button></footer>
      </section>
    </div>`;
  document.body.append(dialog);
  dialog.addEventListener('close', () => dialog.remove());
  dialog.querySelector('[data-version-close]').onclick = () => dialog.close();
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
  dialog.showModal();

  const message = dialog.querySelector('.outline-versions-message'), body = dialog.querySelector('.outline-versions-body'), nav = dialog.querySelector('nav');
  const { versions, complete } = await load().catch(() => ({ versions: [], complete: false }));
  if (!dialog.isConnected) return;
  const now = sanitize(current), nowBlocks = outlineBlocks(now);
  const items = versions.map(version => { const html = sanitize(version.html); return { ...version, html, blocks: outlineBlocks(html) }; })
    .filter((version, index, all) => version.blocks.length && version.html !== all[index + 1]?.html);
  message.textContent = complete ? '' : items.length ? 'Sem acesso à sua conta agora. Estas são as versões guardadas neste aparelho.' : 'Não foi possível carregar as versões. Confira a conexão e tente de novo.';
  if (!items.length) {
    if (complete) message.textContent = words.none;
    return;
  }
  message.hidden = complete;
  body.hidden = false;

  let day = '', chosen = null, mode = 'compare';
  for (const item of items) {
    const label = dayLabel(item.at);
    if (label !== day) { const title = document.createElement('h3'); title.textContent = day = label; nav.append(title); }
    const button = document.createElement('button'), time = document.createElement('strong'), detail = document.createElement('span'), count = wordCount(item.blocks);
    button.type = 'button';
    time.textContent = clock(item.at);
    detail.textContent = item.html === now ? 'Igual ao atual' : `${count.toLocaleString('pt-BR')} ${count === 1 ? 'palavra' : 'palavras'}`;
    button.append(time, detail);
    button.onclick = () => { choose(item); dialog.dataset.view = 'version'; };
    item.button = button;
    nav.append(button);
  }
  const article = dialog.querySelector('article'), legend = dialog.querySelector('.outline-version-legend'), restoreButton = dialog.querySelector('[data-version-restore]');
  function draw() {
    for (const button of dialog.querySelectorAll('[data-version-mode]')) button.setAttribute('aria-pressed', String(button.dataset.versionMode === mode));
    const equal = chosen.html === now;
    if (mode === 'text') article.innerHTML = chosen.html;
    else article.replaceChildren(comparison(chosen.blocks, nowBlocks));
    const changed = Boolean(article.querySelector('ins, del'));
    legend.hidden = mode === 'text';
    if (changed) legend.innerHTML = `<span><del>Só nesta versão</del></span><span><ins>${words.only}</ins></span>`;
    else legend.textContent = equal ? words.equal : words.format;
    restoreButton.disabled = equal || !canRestore();
    restoreButton.title = !equal && !canRestore() ? 'Conecte-se à internet para recuperar' : '';
  }
  function choose(item) {
    chosen = item;
    for (const other of items) if (other === item) other.button.setAttribute('aria-current', 'true'); else other.button.removeAttribute('aria-current');
    dialog.querySelector('[data-version-name]').textContent = `${dayLabel(item.at)}, ${clock(item.at)}`;
    draw();
    article.scrollTop = 0;
  }
  for (const button of dialog.querySelectorAll('[data-version-mode]')) button.onclick = () => { mode = button.dataset.versionMode; draw(); };
  dialog.querySelector('[data-version-back]').onclick = () => { dialog.dataset.view = 'list'; chosen.button.focus(); };
  restoreButton.onclick = () => { if (restore(chosen) !== false) dialog.close(); };
  choose(items.find(item => item.html !== now) || items[0]);
}
