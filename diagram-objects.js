export const diagramShapeGroups = [
  ['Básicas', [
    ['text', 'Caixa de texto', '', 'M2 3h20v18H2z M7 8h10m-5 0v9m-2 0h4'],
    ['rect', 'Retângulo', 'rect', 'M2 3h20v18H2Z'],
    ['rounded', 'Retângulo arredondado', 'roundRect', 'M6 3h12q4 0 4 4v10q0 4-4 4H6q-4 0-4-4V7q0-4 4-4Z'],
    ['ellipse', 'Elipse', 'ellipse', 'M2 12a10 9 0 1 0 20 0 10 9 0 1 0-20 0Z'],
    ['triangle', 'Triângulo', 'triangle', 'M12 2 23 22H1Z'],
    ['diamond', 'Losango', 'diamond', 'M12 2 22 12 12 22 2 12Z'],
    ['hexagon', 'Hexágono', 'hexagon', 'M6 3h12l5 9-5 9H6l-5-9Z']
  ]],
  ['Linhas e setas', [
    ['line', 'Linha diagonal', 'line', 'M2 2 22 22'],
    ['arrow', 'Seta para a direita', 'rightArrow', 'M2 8h11V2l10 10-10 10v-6H2Z'],
    ['leftArrow', 'Seta para a esquerda', 'leftArrow', 'M22 8H11V2L1 12l10 10v-6h11Z'],
    ['downArrow', 'Seta para baixo', 'downArrow', 'M8 2h8v11h6L12 23 2 13h6Z'],
    ['doubleArrow', 'Seta dupla', 'leftRightArrow', 'M1 12 7 5v4h10V5l6 7-6 7v-4H7v4Z']
  ]],
  ['Chamadas e símbolos', [
    ['callout', 'Balão de texto', 'wedgeRectCallout', 'M2 3h20v14H10l-5 5v-5H2Z'],
    ['star', 'Estrela', 'star5', 'm12 1 3.2 7 7.8 1-5.7 5.5 1.4 8-6.7-3.8-6.7 3.8 1.4-8L1 9l7.8-1Z'],
    ['plus', 'Sinal de mais', 'plus', 'M9 2h6v7h7v6h-7v7H9v-7H2V9h7Z']
  ]],
  ['Fluxograma', [
    ['start', 'Início ou fim', 'flowChartTerminator', 'M8 4h8a8 8 0 0 1 0 16H8A8 8 0 0 1 8 4Z'],
    ['data', 'Entrada ou saída', 'flowChartInputOutput', 'M6 3h17l-5 18H1Z'],
    ['document', 'Documento', 'flowChartDocument', 'M2 3h20v16c-7-6-13 7-20 2Z']
  ]]
];

export const diagramShapes = Object.fromEntries(diagramShapeGroups.flatMap(([, shapes]) => shapes.map(
  ([id, label, powerpoint, path]) => [id, {label, powerpoint, path}]
)));

export const isDiagramObject = item => item.kind === 'shape' || item.kind === 'textbox' || item.kind === 'mindmap';
export const diagramObjectDefaults = {width:180, height:100, size:22, fill:'#dcebe4', stroke:'#416457', color:'#202b38'};

export function diagramObjectSvg(shape, icon = false) {
  const type = Object.hasOwn(diagramShapes, shape) ? diagramShapes[shape] : diagramShapes.rect;
  const mode = icon ? '' : ' preserveAspectRatio="none"';
  return `<svg viewBox="0 0 24 24"${mode} aria-hidden="true"><path vector-effect="non-scaling-stroke" d="${type.path}"/></svg>`;
}
