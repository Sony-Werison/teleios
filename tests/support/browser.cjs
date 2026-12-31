// Chromium com as explicações da primeira visita desligadas, para os testes de cada módulo começarem direto na tela.
const { chromium } = require('playwright');
module.exports.chromium = {
  async launch(options) {
    const browser = await chromium.launch(options), newContext = browser.newContext.bind(browser);
    browser.newContext = async settings => {
      const context = await newContext(settings);
      await context.addInitScript(() => { try { localStorage.setItem('teleios-module-intros', 'off'); } catch { /* página sem armazenamento */ } });
      return context;
    };
    return browser;
  }
};
