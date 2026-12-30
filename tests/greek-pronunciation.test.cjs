const {test} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const esbuild = require('esbuild');

const built = esbuild.buildSync({entryPoints: [path.join(__dirname, '..', 'greek-pronunciation.js')], bundle: true, format: 'cjs', write: false});
const module_ = {exports: {}}; new Function('module', 'exports', built.outputFiles[0].text)(module_, module_.exports);
const {iotacistTranslit} = module_.exports;
const check = pairs => { for (const [greek, wanted] of Object.entries(pairs)) assert.equal(iotacistTranslit(greek), wanted, greek); };

test('vogais e ditongos iotacistas', () => check({
  ἀγάπη: 'agápi', γενέσεως: 'yenéseos', υἱοῦ: 'iú', υἱός: 'iós', Ἰησοῦς: 'Iisús', καὶ: 'ké', χαῖρε: 'chére',
  οἶκος: 'íkos', εἰρήνη: 'iríni', κύριος: 'kírios', Οὐρίου: 'Uríu', ᾠδή: 'odí', τῷ: 'tó'
}));
test('αυ, ευ e ηυ seguem a letra seguinte', () => check({
  εὐαγγέλιον: 'evangélion', αὐτός: 'aftós', ταῦτα: 'táfta', πνεῦμα: 'pnévma', εὐθύς: 'efthís', Δαυὶδ: 'Davíd', ηὔξανεν: 'ífxanen', Λευΐ: 'Leví'
}));
test('trema, acento ou espírito na primeira vogal separam o ditongo', () => check({
  Ἠσαΐας: 'Isaías', Μωϋσῆς: 'Moisís', ἀΐδιος: 'aídios', ἄϋλος: 'áilos'
}));
test('consoantes', () => check({
  Βίβλος: 'Vívlos', φῶς: 'fós', ἅγιος: 'áyios', λόγος: 'lógos', γυνή: 'yiní', γάρ: 'gár', γοῦν: 'gún', ἄγγελος: 'ángelos',
  σπλάγχνα: 'splánchna', πάντα: 'pánda', ἀμπελών: 'ambelón', ῥῆμα: 'ríma', Χριστοῦ: 'Christú', ψυχή: 'psichí'
}));
test('preserva o que não é letra grega', () => check({ 'ἀλλ’': 'all’', 'εἰ μή': 'i mí', '': '' }));
