// Divide as listas do caderno aberto em páginas que cabem na tela. Só contas, sem tocar na tela.

/** Índices que cabem em cada página. `first` e `rest` são as alturas livres da primeira página e das demais. */
export function fillPages(heights, first, rest = first) {
  const pages = [[]];
  let left = first;
  heights.forEach((height, index) => {
    if (height > left && pages.at(-1).length) { pages.push([]); left = rest; }
    pages.at(-1).push(index);
    left -= height;
  });
  return pages;
}

/**
 * sections: [{id, head, extra, heights, lead}] — head é a altura do título, extra a do botão da primeira página
 * e lead a do aviso de lista vazia. Devolve páginas; cada uma é uma lista de trechos {id, lines, first}.
 */
export function layoutPages(sections, room, columns) {
  if (columns === 2) {
    const flows = sections.map(section => section.heights.length
      ? fillPages(section.heights, room - section.head - (section.extra || 0), room - section.head).map((lines, index) => [{ id: section.id, lines, first: index === 0 }])
      : [[{ id: section.id, lines: [], first: true }]]);
    if (flows.length === 1) { const pages = flows[0]; return pages.length % 2 ? [...pages, []] : pages; }
    // Notas à esquerda e capítulos à direita; quando um lado acaba, o outro ocupa as duas páginas.
    const both = Math.min(flows[0].length, flows[1].length), pages = [];
    for (let index = 0; index < both; index++) pages.push(flows[0][index], flows[1][index]);
    pages.push(...flows[0].slice(both), ...flows[1].slice(both));
    return pages.length % 2 ? [...pages, []] : pages;
  }
  // Uma coluna: as listas correm em sequência, e um título nunca fica sozinho no fim da página.
  const pages = [[]];
  let left = room;
  const turn = () => { pages.push([]); left = room; };
  for (const section of sections) {
    const opening = section.head + (section.extra || 0) + (section.heights.length ? section.heights.slice(0, 2).reduce((sum, height) => sum + height, 0) : section.lead || 0);
    if (opening > left && pages.at(-1).length) turn();
    if (!section.heights.length) { pages.at(-1).push({ id: section.id, lines: [], first: true }); left -= opening; continue; }
    const parts = fillPages(section.heights, left - section.head - (section.extra || 0), room - section.head);
    parts.forEach((lines, index) => {
      if (index) turn();
      pages.at(-1).push({ id: section.id, lines, first: index === 0 });
      left -= section.head + (index ? 0 : section.extra || 0) + lines.reduce((sum, line) => sum + section.heights[line], 0);
    });
  }
  return pages;
}
/** Em qual abertura (uma ou duas páginas) está a linha pedida. */
export function openingOf(pages, columns, anchor) {
  if (!anchor) return 0;
  const at = pages.findIndex(page => page.some(part => part.id === anchor.id && part.lines.includes(anchor.line)));
  return at < 0 ? 0 : Math.floor(at / columns);
}
