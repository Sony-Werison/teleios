// Roda antes da página, só no endereço do Téleios: abre a conversa com o app e conta quando o tema muda. `windows` diz que este app sabe abrir abas em outra janela.
(() => {
  const host = window.chrome?.webview;
  if (!host || window !== window.top) return;
  const app = { onmessage: null, windows: true, postMessage: text => host.postMessage(String(text)) };
  host.addEventListener('message', event => app.onmessage?.({ data: event.data }));
  Object.defineProperty(window, 'TeleiosWindows', { value: app });

  const theme = () => app.postMessage(JSON.stringify({ type: 'theme', dark: document.documentElement.dataset.theme === 'dark' }));
  document.addEventListener('DOMContentLoaded', () => {
    new MutationObserver(theme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    theme();
  }, { once: true });
})();
