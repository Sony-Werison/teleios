// Recursos do navegador que o WebView não tem: baixar arquivos, imprimir, compartilhar e manter a tela acesa.
(() => {
  const send = (type, data = {}) => window.TeleiosAndroid.postMessage(JSON.stringify({ ...data, type }));
  const PART = 2 ** 20 * 3;

  async function save(link) {
    const { href, download } = link;
    try {
      const blob = await (await fetch(href)).blob();
      const base64 = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1] || ''); reader.onerror = reject; reader.readAsDataURL(blob); });
      const id = Date.now() + '-' + Math.random();
      for (let at = 0, last = false; !last; at += PART) {
        last = at + PART >= base64.length;
        send('download', { id, name: download || 'teleios', mime: blob.type.split(';')[0], data: base64.slice(at, at + PART), last });
      }
    } catch { send('download-failed'); }
  }
  const local = link => link?.hasAttribute('download') && /^(blob|data):/.test(link.href);
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (local(this)) save(this); else click.call(this); };
  document.addEventListener('click', event => {
    const link = event.target.closest?.('a[download]');
    if (event.isTrusted && local(link)) { event.preventDefault(); save(link); }
  }, true);

  window.print = () => send('print', { title: document.title });

  Object.defineProperty(navigator, 'share', { configurable: true, value: async ({ title = '', text = '', url = '' } = {}) => {
    send('share', { title, text: [text, url].filter(Boolean).join('\n') });
  } });

  const locks = new Set();
  class Lock extends EventTarget {
    released = false;
    type = 'screen';
    async release() {
      if (this.released) return;
      this.released = true;
      locks.delete(this);
      if (!locks.size) send('keep-awake', { on: false });
      this.dispatchEvent(new Event('release'));
    }
  }
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { async request() {
    const lock = new Lock();
    locks.add(lock);
    send('keep-awake', { on: true });
    return lock;
  } } });
  document.addEventListener('visibilitychange', () => { if (document.hidden) for (const lock of [...locks]) lock.release(); });

  const theme = () => send('theme', { dark: document.documentElement.dataset.theme === 'dark' });
  const watch = () => { new MutationObserver(theme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); theme(); };
  document.addEventListener('DOMContentLoaded', watch, { once: true });
})();
