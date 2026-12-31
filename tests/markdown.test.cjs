// Regras puras de markdown: o que vira formatação, o que continua texto e o texto sem marcas usado nas buscas.
const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
const root = path.resolve(__dirname, '..');
const built = require('esbuild').buildSync({stdin: {contents: "export * from './outline-markdown.js'; export {plainMarkdown, markdownHtml} from './markdown-field.js';", resolveDir: root}, bundle: true, format: 'cjs', write: false, logLevel: 'error'});
const module_ = {exports: {}}; new Function('module', 'exports', built.outputFiles[0].text)(module_, module_.exports);
const {inlineMarkdown, markdownOutlineHtml, markdownHtml, plainMarkdown} = module_.exports;

test('marcas em linha', () => {
  assert.equal(inlineMarkdown('**a** *b* _c_ ~~d~~ ==e== `f*g*`'), '<strong>a</strong> <em>b</em> <em>c</em> <s>d</s> <mark>e</mark> <code>f*g*</code>');
  assert.equal(inlineMarkdown('***a*** **b _c_**'), '<strong><em>a</em></strong> <strong>b <em>c</em></strong>');
  assert.equal(inlineMarkdown('\\*a\\*'), '*a*');
});
test('texto comum não muda', () => {
  for (const text of ['2 * 3 * 4', '2*3*4', 'nome_do_arquivo_novo', 'a ** b ** c', 'x == y == z', '5 ~~ 6', '**', '* só um']) assert.equal(inlineMarkdown(text), text);
  assert.equal(inlineMarkdown('<b>&'), '&lt;b&gt;&amp;');
});
test('listas dentro de listas', () => {
  assert.equal(markdownOutlineHtml('- a\n  - b\n  - c\n- d'), '<ul><li>a<ul><li>b</li><li>c</li></ul></li><li>d</li></ul>');
  assert.equal(markdownOutlineHtml('- a\n\t- b\n\t\t1. c\n- d'), '<ul><li>a<ul><li>b<ol><li>c</li></ol></li></ul></li><li>d</li></ul>');
  assert.equal(markdownOutlineHtml('- a\n1. b\n2. c'), '<ul><li>a</li></ul><ol><li>b</li><li>c</li></ol>');
});
test('com `lines`, cada linha continua sendo uma linha', () => {
  assert.equal(markdownHtml('a\n\n  b\n# c\n> d\n---'), '<div>a</div><div><br></div><div>  b</div><h1>c</h1><blockquote>d</blockquote><hr>');
  assert.equal(markdownHtml('```\na'), '<div>```</div><div>a</div>');
  assert.equal(markdownHtml('3. a\n4. b'), '<ol start="3"><li>a</li><li>b</li></ol>');
});
test('texto sem marcas', () => {
  assert.equal(plainMarkdown('# Graça\n- **Jo 3:16**\n1. ==x==\n> y'), 'Graça\nJo 3:16\n1. x\ny');
  assert.equal(plainMarkdown('2 * 3 - 4_5'), '2 * 3 - 4_5');
  assert.equal(plainMarkdown(null), '');
});
