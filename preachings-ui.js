// Painel do histórico de pregações, usado nas Propriedades e na janela aberta pela biblioteca.
import { preachingsOf, preachingSummary, repeatWarning, isoDate } from './preachings.js';

const PENCIL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 20 1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19l-4 1Z"/></svg>';
const TRASH = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>';

/**
 * getRecord devolve { data, lesson, canEdit } atual, ou null se o item sumiu;
 * onSave e onRemove gravam, e o painel se redesenha em seguida.
 */
export function mountPreachings(host, { getRecord, escapeHtml: esc, today, countdown, onSave, onRemove }) {
  const br = iso => iso.split('-').reverse().join('/');
  let editing = null; // null: lista; '': nova; id: alteração

  function row(item, canEdit, now) {
    const place = item.place || 'Local não informado', label = `${br(item.date)}, ${place}`, soon = item.date > now ? countdown(item.date) : '';
    return `<li class="preaching-item"><div class="preaching-text"><strong>${esc(place)}</strong><span>${br(item.date)}${soon ? ` <em>Marcada, ${esc(soon)}</em>` : ''}</span>${item.notes ? `<p>${esc(item.notes)}</p>` : ''}</div>${canEdit ? `<button type="button" data-preaching-edit="${esc(item.id)}" aria-label="Alterar ${esc(label)}" title="Alterar">${PENCIL}</button><button type="button" data-preaching-remove="${esc(item.id)}" aria-label="Excluir ${esc(label)}" title="Excluir">${TRASH}</button>` : ''}</li>`;
  }
  function form(item, lesson) {
    // Sem <form>: o painel também aparece dentro de telas que já têm o próprio formulário.
    return `<div class="preaching-form" role="group" aria-label="${item.id ? 'Alterar registro' : lesson ? 'Registrar aula' : 'Registrar pregação'}">
      <label>Igreja ou local<input data-preaching-field="place" list="preaching-places" maxlength="160" autocomplete="off" value="${esc(item.place)}" placeholder="Ex.: Igreja Batista Central"></label>
      <label>Data<input data-preaching-field="date" type="date" value="${esc(item.date)}"></label>
      <label class="is-wide">Observações<textarea data-preaching-field="notes" rows="3" maxlength="2000" placeholder="Ocasião, tempo de duração, o que mudar na próxima vez">${esc(item.notes)}</textarea></label>
      <p class="preaching-warning is-wide" role="status" hidden></p>
      <div class="preaching-form-actions is-wide"><button type="button" class="quiet-button" data-preaching-cancel>Cancelar</button><button type="button" class="primary" data-preaching-save>Salvar</button></div>
    </div>`;
  }
  function render(focus = '') {
    const record = getRecord();
    if (!record) { host.innerHTML = ''; return; }
    const { data, lesson, canEdit } = record, now = today(), list = preachingsOf(data);
    if (!canEdit || (editing && !list.some(item => item.id === editing))) editing = null;
    const current = editing ? list.find(item => item.id === editing) : { id: '', place: '', date: now, notes: '' };
    host.innerHTML = `<header class="preaching-header"><div><h2>${lesson ? 'Histórico de aulas' : 'Histórico de pregações'}</h2><p>${esc(preachingSummary(data, now, lesson) || (lesson ? 'Registre cada vez que der esta aula.' : 'Registre cada vez que pregar este sermão.'))}</p></div>${canEdit && editing === null ? `<button type="button" class="quiet-button" data-preaching-new>${lesson ? 'Registrar aula' : 'Registrar pregação'}</button>` : ''}</header>
      ${editing === null ? '' : form(current, lesson)}
      ${list.length ? `<ul class="preaching-list">${list.map(item => row(item, canEdit, now)).join('')}</ul>` : editing === null ? `<p class="preaching-empty">Nenhum registro ainda.</p>` : ''}`;
    host.querySelector('[data-preaching-new]')?.addEventListener('click', () => { editing = ''; render('[data-preaching-field="place"]'); });
    host.querySelectorAll('[data-preaching-edit]').forEach(button => { button.onclick = () => { editing = button.dataset.preachingEdit; render('[data-preaching-field="place"]'); }; });
    host.querySelectorAll('[data-preaching-remove]').forEach(button => { button.onclick = () => { onRemove(button.dataset.preachingRemove); render('[data-preaching-new]'); }; });
    if (editing !== null) bindForm(lesson);
    if (focus) host.querySelector(focus)?.focus();
  }
  function bindForm(lesson) {
    const field = name => host.querySelector(`[data-preaching-field="${name}"]`), place = field('place'), date = field('date'), save = host.querySelector('[data-preaching-save]'), warning = host.querySelector('.preaching-warning');
    const check = () => {
      const message = repeatWarning(getRecord()?.data, { id: editing, place: place.value }, today(), lesson);
      if (warning.textContent !== message) warning.textContent = message;
      warning.hidden = !message;
      save.textContent = message && !editing ? 'Registrar mesmo assim' : 'Salvar';
    };
    const submit = () => {
      date.setCustomValidity(isoDate(date.value) ? '' : 'Informe a data.');
      place.setCustomValidity(place.value.trim() ? '' : 'Informe a igreja ou o local.');
      if (!place.reportValidity() || !date.reportValidity()) return;
      const entry = { id: editing, place: place.value, date: date.value, notes: field('notes').value };
      editing = null;
      onSave(entry);
      render('[data-preaching-new]');
    };
    place.oninput = () => { place.setCustomValidity(''); check(); };
    date.oninput = () => date.setCustomValidity('');
    for (const input of [place, date]) input.onkeydown = event => { if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); submit(); } };
    host.querySelector('[data-preaching-cancel]').onclick = () => { editing = null; render('[data-preaching-new]'); };
    save.onclick = submit;
    check();
  }
  render();
  // Mudança vinda de fora não apaga o que está sendo digitado.
  return { host, refresh() { if (editing === null) render(); } };
}
