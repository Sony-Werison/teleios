// Tabelas em markdown, sem navegador: leitura, células, planilhas e junção de edições.
const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
const built = require('esbuild').buildSync({stdin: {contents: "export * from './markdown-table.js'; export {markdownOutlineHtml} from './outline-markdown.js'; export {plainMarkdown} from './markdown-field.js'; export {mergeText} from './share-merge.js';", resolveDir: path.resolve(__dirname, '..')}, bundle: true, format: 'cjs', write: false, logLevel: 'error'});
const module_ = {exports: {}}; new Function('module', 'exports', built.outputFiles[0].text)(module_, module_.exports);
const {tableAt, cellPoint, sheetToMarkdown, tableRowText, markdownOutlineHtml, plainMarkdown, mergeText} = module_.exports;
test('lê tabelas de markdown e deixa o resto do texto como está', () => {
  const lines = ['antes', '| Texto | Tema |', '| --- | :-: |', '| Jo 3 | a \\| b |', '| só uma |', 'depois | fora'];
  assert.equal(tableAt(lines, 0), null);
  assert.deepEqual(tableAt(lines, 1), {end: 5, align: ['', 'center'], rows: [['Texto', 'Tema'], ['Jo 3', 'a | b'], ['só uma', '']]});
  assert.equal(tableAt(['eu | você', 'nós'], 0), null); assert.equal(tableAt(['| a | b |', '| --- |'], 0), null); assert.equal(tableAt(['- a | b', '--- | ---'], 0), null);
  assert.equal(markdownOutlineHtml('| a | **b** |\n|-|-|\n| <i> | |', {lines: true}), '<table><tbody><tr><th>a</th><th><strong>b</strong></th></tr><tr><td>&lt;i&gt;</td><td><br></td></tr></tbody></table>');
});
test('acha a célula do cursor e converte planilhas', () => {
  assert.deepEqual(cellPoint('| ab | c \\| d |', 3), {column: 0, text: 'ab', at: 1});
  assert.deepEqual(cellPoint('| ab | c \\| d |', 12), {column: 1, text: 'c | d', at: 4});
  assert.equal(sheetToMarkdown('A\tB\r\n1*\t2|3\n'), '| A | B |\n| --- | --- |\n| 1\\* | 2\\|3 |'); assert.equal(sheetToMarkdown('A\tB'), null);
  assert.equal(tableRowText('| a | b |'), 'a | b');
});
test('o texto sem marcas de uma tabela serve para busca e trechos', () => {
  assert.equal(plainMarkdown('x\n| **a** | b |\n| --- | --- |\n| 1 | 2 |\nfim | aqui'), 'x\na | b\n\n1 | 2\nfim | aqui');
});
test('duas pessoas mudam linhas diferentes da mesma tabela', () => {
  const table = (...rows) => `<table><tbody>${rows.map(row => `<tr><td>${row}</td></tr>`).join('')}</tbody></table>`;
  assert.equal(mergeText(table('um', 'dois', 'três'), table('um mais', 'dois', 'três'), table('um', 'dois', 'três', 'quatro')), table('um mais', 'dois', 'três', 'quatro'));
});
