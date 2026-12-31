// De que lado fica o painel de escrita: ícones do botão que o move e a pergunta da primeira vez.
const icon = body => `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/>${body}</svg>`;
export const DOCK_ICONS = {
  left: icon('<path d="M9 4v16"/><path d="m15 9-3 3 3 3"/>'),
  right: icon('<path d="M15 4v16"/><path d="m9 9 3 3-3 3"/>'),
  top: icon('<path d="M3 10h18"/><path d="m9 16 3-3 3 3"/>'),
  bottom: icon('<path d="M3 14h18"/><path d="m9 8 3 3 3-3"/>')
};
export const oppositeSide = side => ({ left: 'right', right: 'left', top: 'bottom', bottom: 'top' })[side];

// Uma página com linhas de texto e o painel, com um traço à mão, no lado que a opção oferece.
const PICTURES = {
  left: ['0 0 112 72', '<rect class="pane" x="6" y="6" width="46" height="60" rx="4"/><path class="ink" d="m14 26 5-7 4 9 5-9 4 9 5-9 4 6"/><path class="text" d="M62 20h40M62 32h40M62 44h40M62 56h24"/>'],
  right: ['0 0 112 72', '<rect class="pane" x="60" y="6" width="46" height="60" rx="4"/><path class="ink" d="m68 26 5-7 4 9 5-9 4 9 5-9 4 6"/><path class="text" d="M10 20h40M10 32h40M10 44h40M10 56h24"/>'],
  top: ['-20 0 112 100', '<rect class="pane" x="6" y="6" width="60" height="41" rx="4"/><path class="ink" d="m18 28 5-7 4 9 5-9 4 9 5-9 4 6"/><path class="text" d="M10 60h52M10 72h52M10 84h30"/>'],
  bottom: ['-20 0 112 100', '<rect class="pane" x="6" y="53" width="60" height="41" rx="4"/><path class="ink" d="m18 75 5-7 4 9 5-9 4 9 5-9 4 6"/><path class="text" d="M10 16h52M10 28h52M10 40h30"/>']
};
const LABELS = { left: 'À esquerda', right: 'À direita', top: 'Em cima', bottom: 'Embaixo' };

/** Pergunta em que lado o painel fica. Fechar sem escolher mantém `current`. */
export function askPanelSide({ title, portrait, current }) {
  return new Promise(resolve => {
    const dialog = document.createElement('dialog'), [width, height] = portrait ? [72, 100] : [112, 72];
    dialog.className = 'app-modal-dialog panel-side-dialog';
    dialog.setAttribute('aria-labelledby', 'panel-side-title');
    dialog.innerHTML = `<h2 id="panel-side-title"></h2><p>Dá para trocar quando quiser, no botão do alto do painel.</p>
      <div class="panel-side-options">${(portrait ? ['top', 'bottom'] : ['left', 'right']).map(side => `<button type="button" data-side="${side}"><svg viewBox="${PICTURES[side][0]}" aria-hidden="true"><rect class="page" x="1" y="1" width="${width - 2}" height="${height - 2}" rx="8"/>${PICTURES[side][1]}</svg>${LABELS[side]}</button>`).join('')}</div>`;
    dialog.querySelector('h2').textContent = title;
    dialog.addEventListener('click', event => { const side = event.target.closest('[data-side]')?.dataset.side; if (side) dialog.close(side); });
    dialog.addEventListener('close', () => { dialog.remove(); resolve(oppositeSide(dialog.returnValue) ? dialog.returnValue : current); });
    document.body.append(dialog);
    dialog.showModal();
  });
}
