// Histórico de alterações do que é compartilhado: quem mudou, quando e o quê.
// O banco registra cada gravação; aqui ela vira frases e trechos comparados.
import { ITEMS, CATEGORIES, localId, parseLocalId } from './share-model.js';
import { compareOutlines, outlineBlocks } from './outline-versions.js';
import { versionLabel } from './outline-versions-ui.js';

const svg = (body, size = 16) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
export const HISTORY_ICON = svg('<path d="M4 12a8 8 0 1 0 2.6-5.9L4 8.5"/><path d="M4 4v4.5h4.5"/><path d="M12 8v4.5l3 1.8"/>');
const CLOSE_ICON = svg('<path d="M18 6 6 18M6 6l12 12"/>', 14);
const PAGE = 30, MAX_ROWS = 12, CONTEXT = 60;
const ACTIONS = { shared: 'compartilhou', created: 'criou', edited: 'alterou', deleted: 'excluiu', restored: 'recuperou' };
const KIND_NAMES = { sermon: 'Sermão ou aula', notebook: 'Caderno', plan: 'Plano de leitura', book: 'Livro', prayer: 'Oração' };
const STATUS = { reading: 'Lendo', partial: 'Parcialmente lido', read: 'Lido', want: 'Quero ler' };

// Nome de cada campo nas telas.
const LABELS = {
  prayer: { title: 'Título', name: 'Nome', notes: 'Anotações', dueDate: 'Prazo', answer: 'Resposta', categoryId: 'Categoria', personId: 'Pessoa', emoji: 'Símbolo', kind: 'Tipo' },
  plan: { name: 'Nome', title: 'Nome', range: 'Passagens', deadline: 'Prazo', notebook: 'Caderno ligado', completed: 'Capítulos lidos' },
  book: { title: 'Título', author: 'Autor', year: 'Ano', pages: 'Páginas', publisher: 'Editora', isbn: 'ISBN', coverUrl: 'Capa', status: 'Status', rating: 'Avaliação', tags: 'Etiquetas', finishedAt: 'Data de encerramento', notes: 'Observações', typedNotes: 'Anotações', handwriting: 'Escrita à mão', theme: 'Tema', thesis: 'Tese', argument: 'Argumento', name: 'Nome', chapters: 'Capítulos', sections: 'Seções' },
  sermon: { title: 'Nome', sermonTitle: 'Nome', kind: 'Tipo', sermonOutlineHtml: 'Esboço', h_texto: 'Texto bíblico', texto: 'Texto bíblico', h_livro: 'Autor do texto', h_data: 'Data', form_dataPregacao: 'Data da pregação', form_locais: 'Local', form_genre: 'Gênero do texto', preachingNotes: 'Anotações da pregação', preachings: 'Outras pregações', passages: 'Passagens', diagram: 'Diagrama' },
  notebook: { name: 'Nome do caderno', title: 'Título da nota', text: 'Nota', chapterNote: 'Nota do capítulo', breaks: 'Divisão em parágrafos', handwriting: 'Escrita à mão' }
};
const ITEM_NAMES = { updates: ['Nova novidade', 'Novidade excluída'], chapters: ['Novo capítulo', 'Capítulo excluído'], sections: ['Nova seção', 'Seção excluída'], preachings: ['Nova pregação', 'Pregação excluída'], notes: ['Nova nota', 'Nota excluída'], tabs: ['Nova passagem', 'Passagem retirada'] };
const HIDDEN = new Set(['preachingId', 'activeId', 'handwritingVersion', 'source', 'color']);

const day = value => { const [, y, m, d] = /^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(value); return d ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium' }).format(new Date(`${y}-${m}-${d}T12:00:00`)) : `${m}/${y}`; };
/** Um valor guardado como texto de leitura. */
export function readable(value) {
  if (value === null || value === undefined) return '';
  if (value === true) return 'Sim';
  if (value === false) return 'Não';
  if (typeof value !== 'object') { const text = String(value); return /^\d{4}-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01])(T[\d:.]+Z?)?)?$/.test(text) ? day(text) : text; }
  if (Array.isArray(value)) return value.map(readable).filter(Boolean).join('\n');
  return ['date', 'title', 'name', 'reference', 'place', 'text', 'argument', 'notes'].map(name => readable(value[name])).filter(Boolean).join(' · ');
}
const isHtml = text => /<\/?[a-z][^>]*>/i.test(text);
const blocksOf = text => isHtml(text) ? outlineBlocks(text) : text.split('\n').map(line => line.trim()).filter(Boolean).map(line => ({ tag: 'p', depth: 0, text: line }));

/** Só os parágrafos que mudaram, com poucas palavras em volta. */
export function changedRows(before, after) {
  const rows = compareOutlines(blocksOf(before), blocksOf(after)).filter(row => row.parts.some(part => part.type !== 'same' && part.text.trim()));
  // Um trecho curto que só ganhou ou perdeu palavras em uma ponta aparece uma vez, com a diferença marcada.
  for (let at = 0; at + 1 < rows.length; at++) {
    const [old] = rows[at].parts, [next] = rows[at + 1].parts;
    if (rows[at].parts.length > 1 || rows[at + 1].parts.length > 1 || old.type !== 'old' || next.type !== 'new') continue;
    const [short, long, type] = old.text.length < next.text.length ? [old.text, next.text, 'new'] : [next.text, old.text, 'old'];
    if (!short.trim() || !(long.startsWith(short) || long.endsWith(short))) continue;
    const same = { type: 'same', text: short };
    rows.splice(at, 2, { parts: long.startsWith(short) ? [same, { type, text: long.slice(short.length) }] : [{ type, text: long.slice(0, -short.length) }, same] });
  }
  return rows.map(({ parts }) => parts.map((part, index) => {
    if (part.type !== 'same' || part.text.length <= CONTEXT * 2) return part;
    const head = index ? part.text.slice(0, CONTEXT) : '', tail = index < parts.length - 1 ? part.text.slice(-CONTEXT) : '';
    return { ...part, text: `${head}…${tail}` };
  }));
}

/** Transforma as mudanças de uma entrada em linhas: { label, before, after, mixed, note }. */
export function describeChanges(entry, { chapterName = (book, chapter) => `${book} ${chapter}`, fieldLabel = () => '', nameOf = () => '' } = {}) {
  const lines = [], verses = new Set(), paths = new Set((entry.changes || []).map(change => change.p.join('/')));
  // Na ordem em que os campos aparecem nas telas, e não na do banco.
  const order = Object.keys(LABELS[entry.kind] || {}), rank = change => { const at = order.indexOf(change.p.filter(step => !step.startsWith('#')).at(-1)); return at < 0 ? order.length : at; };
  let other = false;
  for (const change of [...(entry.changes || [])].sort((a, b) => rank(a) - rank(b))) {
    const path = change.p || [], last = path.at(-1) || '', field = path.filter(step => !step.startsWith('#')).at(-1) || '', inItem = last.startsWith('#');
    if (change.more) { other = true; continue; }
    // A capa é um registro próprio do caderno; a foto dela não vira texto.
    if (entry.kind === 'notebook' && path.length === 1 && ['style', 'color', 'symbol', 'image'].includes(field)) {
      if (!lines.some(item => item.note === 'Mudou a capa')) lines.push({ note: 'Mudou a capa' });
      continue;
    }
    // `html` repete com formatação o que já está em `text`: a mudança aparece uma vez só.
    if (entry.kind === 'notebook' && path.length === 1 && (field === 'html' || field === 'paperColor')) {
      if (field === 'paperColor') lines.push({ note: 'Mudou a cor da folha' });
      else if (!paths.has('text')) lines.push({ note: 'Mudou a formatação da nota' });
      continue;
    }
    if (HIDDEN.has(field) || (path[1] === 'sermonTitle' && paths.has('title'))) continue;
    const before = readable(change.o), after = readable(change.n), line = { before, after, mixed: Boolean(change.mixed) };
    if (entry.kind === 'prayer' && field === 'resolvedAt') { lines.push({ note: change.n ? 'Marcou como respondido' : 'Voltou a orar por este motivo' }); continue; }
    if (entry.kind === 'prayer' && (field === 'categoryId' || field === 'personId')) {
      const name = id => id ? nameOf(field === 'categoryId' ? 'c:' : 'i:', id) || (field === 'categoryId' ? 'outra categoria' : 'outra pessoa') : field === 'categoryId' ? 'Sem categoria' : 'Sem pessoa';
      lines.push({ label: LABELS.prayer[field], swap: [name(change.o), name(change.n)] }); continue;
    }
    if (entry.kind === 'notebook' && path[1] === 'marks') { verses.add(Number(path[2]) || 0); continue; }
    if (entry.kind === 'notebook' && path[1] === 'notes') { lines.push({ ...line, label: `Nota no versículo ${path[2]}` }); continue; }
    if (field === 'completed') {
      const list = value => Array.isArray(value) ? value.map(String) : [], was = new Set(list(change.o)), now = new Set(list(change.n));
      const name = key => { const [book, chapter] = key.split(':'); return chapterName(book, chapter); };
      const names = keys => { const all = keys.map(name); return all.length > 8 ? `${all.slice(0, 8).join(', ')} e mais ${all.length - 8}` : all.join(', '); };
      const read = [...now].filter(key => !was.has(key)), unread = [...was].filter(key => !now.has(key));
      if (read.length) lines.push({ label: 'Marcou como lido', text: names(read), mixed: line.mixed });
      if (unread.length) lines.push({ label: 'Desmarcou', text: names(unread), mixed: line.mixed });
      continue;
    }
    if (path.includes('passages')) {
      const passage = value => value?.book ? chapterName(value.book, value.chapter) : '';
      if (inItem && (passage(change.o) || passage(change.n))) lines.push({ label: ITEM_NAMES.tabs[change.o ? 1 : 0], before: passage(change.o), after: passage(change.n) });
      else if (!lines.some(item => item.note === 'Mudou as passagens abertas')) lines.push({ note: 'Mudou as passagens abertas' });
      continue;
    }
    const inside = change.in && !inItem ? ` de “${change.in}”` : '';
    const base = LABELS[entry.kind]?.[field.split('::')[0]] || (entry.kind === 'sermon' && path[0] === 'data' && fieldLabel(field)) || (/handwriting/i.test(field) ? 'Escrita à mão' : '');
    if (change.order) { lines.push({ note: `Mudou a ordem: ${(base || 'itens').toLowerCase()}` }); continue; }
    if (inItem && change.o === null) { lines.push({ ...line, label: ITEM_NAMES[field]?.[0] || 'Novo item' }); continue; }
    if (inItem && change.n === null) { lines.push({ ...line, label: ITEM_NAMES[field]?.[1] || 'Item excluído' }); continue; }
    if (path.includes('updates')) { lines.push({ ...line, label: field === 'date' ? 'Data da novidade' : 'Novidade' }); continue; }
    if (!base) { other = true; continue; }
    if (change.big) { lines.push({ note: `${base}${inside}: alterado` }); continue; }
    if (field === 'status') { lines.push({ label: base, swap: [STATUS[change.o] || before, STATUS[change.n] || after] }); continue; }
    if (entry.kind === 'sermon' && field === 'kind') { lines.push({ note: change.n === 'lesson' ? 'Converteu em aula' : 'Converteu em sermão' }); continue; }
    const short = before && after && Math.max(before.length, after.length) <= 40 && !/note|text|argument|answer/i.test(field) && !before.startsWith(after) && !after.startsWith(before);
    lines.push(short ? { label: base + inside, swap: [before, after], mixed: line.mixed } : { ...line, label: base + inside });
  }
  const marked = [...verses].filter(Boolean).sort((a, b) => a - b);
  if (verses.size) lines.push({ note: marked.length ? `Mudou os realces ${marked.length === 1 ? 'do versículo' : 'dos versículos'} ${marked.join(', ')}` : 'Mudou os realces' });
  if (other || (!lines.length && entry.action === 'edited')) lines.push({ note: lines.length ? 'E outros detalhes' : 'Mudou outros detalhes' });
  return lines;
}

export function createHistoryUI({ sharing, escapeHtml, chapterName, fieldLabel, passageName = () => '' }) {
  const esc = value => escapeHtml(String(value ?? ''));
  const nameFor = entry => (prefix, id) => {
    const key = prefix === 'c:' ? CATEGORIES : ITEMS, wanted = entry.owner_id === sharing.me() ? id : localId(entry.owner_id, prefix + id);
    try { const found = JSON.parse(localStorage.getItem(key) || '[]').find(item => item.id === wanted); return found?.name || found?.title || ''; } catch { return ''; }
  };
  const partMarkup = ({ type, text }) => type === 'same' ? esc(text) : type === 'old' ? `<del>${esc(text)}</del>` : `<ins>${esc(text)}</ins>`;
  function lineMarkup(line) {
    if (line.note) return `<li>${esc(line.note)}</li>`;
    const mixed = line.mixed ? '<small>Outra pessoa mexeu neste campo no mesmo período; o trecho pode incluir mudanças dela.</small>' : '';
    if (line.text) return `<li><b>${esc(line.label)}</b><p>${esc(line.text)}</p>${mixed}</li>`;
    if (line.swap) return `<li><b>${esc(line.label)}</b><p>${line.swap[0] ? `<del>${esc(line.swap[0])}</del> ` : ''}${line.swap[1] ? `<ins>${esc(line.swap[1])}</ins>` : ''}</p>${mixed}</li>`;
    const rows = changedRows(line.before, line.after), shown = rows.slice(0, MAX_ROWS);
    return `<li><b>${esc(line.label)}</b>${shown.map(parts => `<p>${parts.map(partMarkup).join('')}</p>`).join('') || (line.before && line.after ? '<p>Só a formatação mudou.</p>' : '')}${rows.length > MAX_ROWS ? `<small>E mais ${rows.length - MAX_ROWS} trechos.</small>` : ''}${mixed}</li>`;
  }
  function entryMarkup(entry, subject) {
    const part = entry.kind === 'notebook' ? entry.record_id.slice(entry.record_id.lastIndexOf('|') + 1) : '';
    const passage = part === 'capa' ? 'capa' : part.startsWith('nota:') ? 'nota livre' : part && passageName(part);
    const title = [entry.title || 'Sem título', passage].filter(Boolean).join(' · ');
    // No histórico de um item só, repetir o nome dele em cada linha não ajuda.
    const target = subject.recordId === entry.record_id ? '' : ` “${esc(title)}”`;
    const late = entry.made_at ? `<small>Feita ${esc(versionLabel(entry.made_at))}; chegou depois, quando o aparelho voltou a sincronizar.</small>` : '';
    const lines = entry.action === 'edited' ? describeChanges(entry, { chapterName, fieldLabel, nameOf: nameFor(entry) }) : [];
    return `<li class="history-entry" data-action="${esc(entry.action)}">
      <div class="history-head"><span><strong>${entry.actor_id && entry.actor_id === sharing.me() ? 'Você' : esc(entry.actor_name || 'Alguém')}</strong> ${ACTIONS[entry.action] || 'alterou'}${target}</span><time datetime="${esc(entry.updated_at)}">${esc(versionLabel(entry.updated_at))}</time></div>
      ${subject.recordId ? '' : `<small>${KIND_NAMES[entry.kind] || ''}</small>`}${late}
      ${lines.length ? `<ul class="history-changes">${lines.map(lineMarkup).join('')}</ul>` : ''}</li>`;
  }

  /** Sem id, abre a atividade recente de tudo o que é compartilhado. */
  function open({ kind = '', id = '', title = '' } = {}) {
    const parsed = parseLocalId(id), raw = parsed?.recordId || id;
    // Um caderno é um registro por capítulo: o histórico é o do caderno inteiro.
    const recordId = parsed && kind === 'notebook' ? raw.slice(0, raw.lastIndexOf('|')) : raw;
    const subject = { owner: id ? parsed?.owner || sharing.me() : null, kind: kind || null, recordId };
    const dialog = document.createElement('dialog');
    dialog.className = 'app-modal-dialog history-dialog';
    dialog.setAttribute('aria-labelledby', 'history-title');
    dialog.innerHTML = `<div class="app-modal-card share-card"><header class="rp-modal-head"><div><h2 id="history-title">${id ? 'Histórico de alterações' : 'Alterações recentes'}</h2><p>${id ? esc(title || 'Sem título') : 'Tudo o que você compartilha ou recebeu.'}</p></div><button type="button" class="rp-icon-btn" data-history="close" aria-label="Fechar">${CLOSE_ICON}</button></header>
      <p class="share-status" role="status"></p><ol class="history-list"></ol>
      <button type="button" class="rp-secondary-btn" data-history="more" hidden></button>
      <p class="share-help">Ficam guardadas as 100 últimas alterações de cada item. Quem recebe um convite vê as que aconteceram depois dele.</p></div>`;
    document.body.append(dialog);
    const status = dialog.querySelector('.share-status'), list = dialog.querySelector('.history-list'), more = dialog.querySelector('[data-history="more"]');
    let last = null;
    const load = async () => {
      status.dataset.error = 'false'; status.textContent = 'Carregando…'; more.disabled = true;
      try {
        const entries = await sharing.history({ ...subject, before: last, limit: PAGE });
        if (!dialog.isConnected) return;
        list.insertAdjacentHTML('beforeend', entries.map(entry => entryMarkup(entry, subject)).join(''));
        last = entries.at(-1) || last;
        more.hidden = entries.length < PAGE; more.textContent = 'Ver mais antigas';
        status.textContent = list.children.length ? '' : 'Nenhuma alteração registrada ainda. As próximas aparecem aqui, com o nome de quem mudou.';
      } catch (error) {
        if (!dialog.isConnected) return;
        status.dataset.error = 'true'; status.textContent = error.message;
        more.hidden = Boolean(error.inactive); more.textContent = 'Tentar de novo';
      }
      more.disabled = false;
    };
    dialog.addEventListener('close', () => dialog.remove());
    dialog.addEventListener('click', event => {
      const action = event.target === dialog ? 'close' : event.target.closest('[data-history]')?.dataset.history;
      if (action === 'close') dialog.close(); else if (action === 'more') void load();
    });
    dialog.showModal();
    void load();
  }
  return { open };
}
