// Mural de oração: cada categoria é um envelope preso na parede, com papel, cor, selo e fixação à escolha.
const attr = value => String(value ?? '').replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);

export const ENVELOPE_COLORS = ['Laranja', 'Azul', 'Verde', 'Magenta', 'Mostarda', 'Turquesa', 'Violeta', 'Rosa', 'Grafite', 'Areia'];
export const ENVELOPE_PAPERS = [{ id: 'liso', label: 'Liso' }, { id: 'kraft', label: 'Kraft' }, { id: 'aereo', label: 'Correio aéreo' }, { id: 'claro', label: 'Claro' }, { id: 'estampado', label: 'Estampado' }];
export const ENVELOPE_FASTENERS = [{ id: 'percevejo', label: 'Percevejo' }, { id: 'fita', label: 'Fita' }];
export const FASTENER_COLORS = [{ id: 'vermelho', label: 'Vermelho' }, { id: 'amarelo', label: 'Amarelo' }, { id: 'azul', label: 'Azul' }, { id: 'verde', label: 'Verde' }, { id: 'branco', label: 'Branco' }];
// O match sugere o selo pelo nome da categoria enquanto a pessoa não escolhe outro.
export const ENVELOPE_SEALS = [
  { id: '', label: 'Sem selo', path: '<path d="M7 12h10"/>' },
  { id: 'coracao', label: 'Coração', match: /amig|casament|namor|filh/, path: '<path d="M12 20S3.5 15 3.5 9.2A4.6 4.6 0 0 1 12 6.7a4.6 4.6 0 0 1 8.5 2.5C20.5 15 12 20 12 20Z"/>' },
  { id: 'casa', label: 'Casa', match: /famil|casa|lar\b|vizinh/, path: '<path d="m3.5 11.5 8.5-7.5 8.5 7.5M6 9.5V20h12V9.5M10 20v-5.5h4V20"/>' },
  { id: 'cruz', label: 'Cruz', match: /igrej|celul|minist|pastor|disc[ií]p/, path: '<path d="M12 3v18M6.5 8.5h11"/>' },
  { id: 'globo', label: 'Globo', match: /miss|nac|pais|mundo|evang/, path: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c5 5.5 5 11.5 0 17M12 3.5c-5 5.5-5 11.5 0 17"/>' },
  { id: 'saude', label: 'Saúde', match: /saude|doen|enferm|cura/, path: '<path d="M3 12.5h4l2.5-6 4 11.5 2.5-5.5h5"/>' },
  { id: 'maleta', label: 'Trabalho', match: /trabalh|empreg|profiss|empresa|financ/, path: '<rect x="3.5" y="8" width="17" height="11.5" rx="2"/><path d="M9 8V5h6v3M3.5 13h17"/>' },
  { id: 'livro', label: 'Livro', match: /estud|escola|facul|ensin|seminar/, path: '<path d="M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5Zm0 0v13"/>' },
  { id: 'chama', label: 'Chama', match: /espirit|avivament|jejum/, path: '<path d="M12 3c.5 3.5 5.5 5.5 5.5 11a5.5 5.5 0 0 1-11 0c0-2.5 1.5-4 2.5-5.5.5 1.5 1.2 2.2 2 2.5C11.5 8.5 11 6 12 3Z"/>' },
  { id: 'folha', label: 'Folha', match: /pessoa(l|is)|cresciment|carater/, path: '<path d="M5 19C4 10 9 4.5 20 4c.5 10-4.5 15.5-13 14.5M5 20.5C7 15 10 11.5 14.5 9"/>' },
  { id: 'estrela', label: 'Estrela', match: /gratid|louvor/, path: '<path d="m12 4 2.5 5.1 5.6.8-4 4 .9 5.6-5-2.7-5 2.7.9-5.6-4-4 5.6-.8Z"/>' }
];
const fold = text => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const oneOf = (list, id, fallback) => list.some(item => item.id === id) ? id : fallback;
export const sealFor = name => ENVELOPE_SEALS.find(item => item.match?.test(fold(name)))?.id || '';

/** Aparência do envelope. Sem escolha feita, varia com a ordem de criação para o mural não ficar repetido. */
export function envelopeLook(look, index = 0, name = '') {
  const saved = look && typeof look === 'object' ? look : {};
  return {
    color: Number.isInteger(saved.color) && ENVELOPE_COLORS[saved.color] ? saved.color : index % 8,
    paper: oneOf(ENVELOPE_PAPERS, saved.paper, ENVELOPE_PAPERS[index % 5].id),
    fastener: oneOf(ENVELOPE_FASTENERS, saved.fastener, index % 3 === 1 ? 'fita' : 'percevejo'),
    fastenerColor: oneOf(FASTENER_COLORS, saved.fastenerColor, FASTENER_COLORS[index % 3 === 1 ? 1 : index % 4].id),
    seal: oneOf(ENVELOPE_SEALS, saved.seal, sealFor(name))
  };
}
// Envelopes que o app cria sozinho.
export const FIXED_LOOKS = {
  starred: { color: 4, paper: 'liso', fastener: 'percevejo', fastenerColor: 'vermelho', seal: 'estrela' },
  none: { color: 9, paper: 'claro', fastener: 'fita', fastenerColor: 'branco', seal: '' }
};

const symbol = path => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
export const fastenerMarkup = look => `<span class="env-${look.fastener}" data-fastener="${look.fastenerColor}" aria-hidden="true"></span>`;
/** O envelope desenhado. O nome sai como texto, e o resto é enfeite. */
export function envelopeMarkup(name, look, { people = '', className = '' } = {}) {
  const seal = look.seal && ENVELOPE_SEALS.find(item => item.id === look.seal), longest = Math.max(1, ...String(name).split(/\s+/).map(word => word.length));
  return `<span class="env is-${look.paper} ${className}" data-color="${look.color}" style="--env-fit:${Math.max(6.5, Math.min(11, 84 / (longest * .58))).toFixed(1)}cqw"><span class="env-back"></span><span class="env-letter" aria-hidden="true">${attr(people)}</span><span class="env-front"></span><span class="env-flap"></span><strong class="env-name"><span>${attr(name)}</span></strong>${seal ? `<span class="env-seal">${symbol(seal.path)}</span>` : ''}${fastenerMarkup(look)}</span>`;
}

/** Janela de nome e aparência, para criar ou mudar uma categoria. */
export function openEnvelopeDialog({ makeDialog, closeIcon, category = null, index = 0, onSave }) {
  const initial = category?.look || envelopeLook(null, index);
  let look = { ...initial }, sealed = Boolean(category);
  const choice = (group, id, label, inner, extra = '') => `<label class="env-choice ${extra}" title="${label}"><input type="radio" name="${group}" value="${id}" aria-label="${label}"${String(look[group]) === String(id) ? ' checked' : ''}>${inner}</label>`;
  const row = (title, body) => `<fieldset><legend>${title}</legend><div class="env-choices">${body}</div></fieldset>`;
  const words = (group, list) => list.map(item => choice(group, item.id, item.label, `<span>${item.label}</span>`, 'is-text')).join('');
  const dialog = makeDialog(`<form class="app-modal-card rp-modal-card env-dialog" novalidate><div class="rp-modal-head"><h2>${category ? 'Nome e envelope' : 'Nova categoria'}</h2><button type="button" class="rp-icon-btn" data-pr-cancel aria-label="Fechar">${closeIcon}</button></div>
    <div class="env-dialog-grid"><div class="env-preview" data-env-preview aria-hidden="true"></div><div class="env-fields">
      <label class="rp-field"><span>Nome</span><input name="name" maxlength="100" autocomplete="off" placeholder="Ex.: Família, igreja, missões" value="${attr(category?.name || '')}"></label>
      ${row('Papel', words('paper', ENVELOPE_PAPERS))}
      ${row('Cor', ENVELOPE_COLORS.map((label, id) => choice('color', id, label, `<span class="env-swatch" data-color="${id}"></span>`)).join(''))}
      ${row('Selo', ENVELOPE_SEALS.map(item => choice('seal', item.id, item.label, `<span class="env-symbol">${symbol(item.path)}</span>`)).join(''))}
      ${row('Preso com', `${words('fastener', ENVELOPE_FASTENERS)}<span class="env-gap"></span>${FASTENER_COLORS.map(item => choice('fastenerColor', item.id, item.label, `<span class="env-swatch" data-fastener="${item.id}"></span>`)).join('')}`)}
    </div></div>
    <p class="rp-modal-error" role="alert" hidden></p>
    <div class="pr-dialog-actions"><button type="button" class="rp-secondary-btn" data-pr-cancel>Cancelar</button><button type="submit" class="rp-primary-btn">${category ? 'Salvar' : 'Criar'}</button></div></form>`);
  const form = dialog.querySelector('form'), field = form.elements.name;
  const draw = () => { dialog.querySelector('[data-env-preview]').innerHTML = envelopeMarkup(field.value.trim() || 'Nome da categoria', look); };
  form.addEventListener('input', event => {
    const { name, value } = event.target;
    if (name === 'name') {
      dialog.showError('');
      if (!sealed) { look.seal = sealFor(value); form.elements.seal.value = look.seal; }
    } else look = { ...look, [name]: name === 'color' ? Number(value) : value };
    if (name === 'seal') sealed = true;
    draw();
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    // Só o nome mudou: a categoria continua sem aparência própria.
    try { onSave({ id: category?.id, name: field.value, ...(!category || JSON.stringify(look) !== JSON.stringify(initial) ? { look } : {}) }); dialog.close(); } catch (error) { dialog.showError(error.message); field.focus(); }
  });
  draw();
  field.focus();
}

/** Ao abrir, a aba se levanta, a carta sobe e o envelope dá lugar aos cartões. Mede o envelope agora e devolve quem anima depois da troca de tela. */
export function playOpening(source, screen) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  const box = source.getBoundingClientRect(), ghost = source.cloneNode(true);
  ghost.classList.add('is-opening');
  ghost.setAttribute('aria-hidden', 'true');
  Object.assign(ghost.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px` });
  return () => {
    screen.append(ghost);
    ghost.animate([{ transform: 'none', opacity: 1 }, { transform: 'scale(1.12)', opacity: 1, offset: .6 }, { transform: 'scale(1.3)', opacity: 0 }], { duration: 520, easing: 'ease-in-out', fill: 'forwards' }).finished.finally(() => ghost.remove());
    screen.querySelector('.pr-list')?.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: 220, easing: 'cubic-bezier(.2, .7, .3, 1)', fill: 'backwards' });
  };
}
