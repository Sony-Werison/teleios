// Chromium com as explicações da primeira visita desligadas, para os testes de cada módulo começarem direto na tela.
const { chromium } = require('playwright');
module.exports.chromium = {
  async launch(options) {
    const browser = await chromium.launch(options), newContext = browser.newContext.bind(browser);
    browser.newContext = async settings => {
      const { tabs = false, ...options } = settings || {}, context = await newContext(options);
      // Sem as abas, a página principal é o próprio app; tests/tabs-flow.cjs é quem as liga.
      await context.addInitScript(tabs => { try { localStorage.setItem('teleios-module-intros', 'off'); if (!tabs) localStorage.setItem('teleios-abas', 'off'); } catch { /* página sem armazenamento */ } }, tabs);
      return context;
    };
    return browser;
  }
};
