// Ligação com os apps Android e Windows (pastas android/ e windows/). No navegador nada aqui tem efeito.
// Cada app injeta seu objeto só nesta origem; as mensagens são JSON com um campo "type".
// O do Windows usa apenas o login; widgets, lembretes e S Pen são do Android.
export const isAndroidApp = typeof globalThis.TeleiosAndroid?.postMessage === 'function';
export const isWindowsApp = !isAndroidApp && typeof globalThis.TeleiosWindows?.postMessage === 'function';
export const isNativeApp = isAndroidApp || isWindowsApp;
const bridge = isAndroidApp ? globalThis.TeleiosAndroid : globalThis.TeleiosWindows;
const handlers = new Map();

export function androidSend(type, data = {}) {
  if (!isNativeApp) return;
  try { bridge.postMessage(JSON.stringify({ ...data, type })); } catch { /* O app está fechando. */ }
}
export function androidOn(type, handler) { handlers.set(type, handler); }

if (isNativeApp) {
  bridge.onmessage = event => {
    let message = null;
    try { message = JSON.parse(event.data); } catch { return; }
    handlers.get(message?.type)?.(message);
  };
  globalThis.document?.documentElement.classList.add(isAndroidApp ? 'android-app' : 'windows-app');
}

export const REMINDERS = [
  { id: 'reading', label: 'Leitura', hint: 'Avisa o próximo capítulo do plano, se você ainda não leu no dia.', time: '07:00' },
  { id: 'prayer', label: 'Oração', hint: 'Avisa quem está na lista do dia, se ainda faltar alguém.', time: '21:00' },
  { id: 'sermon', label: 'Pregação', hint: 'Avisa na véspera de cada pregação ou aula com data marcada.', time: '18:00' }
];

export function normalizeReminders(value) {
  return REMINDERS.map(({ id, time }) => {
    const saved = Array.isArray(value) ? value.find(item => item?.id === id) : null;
    return { id, on: saved?.on === true, time: /^([01]\d|2[0-3]):[0-5]\d$/.test(saved?.time || '') ? saved.time : time };
  });
}

/**
 * Mantém os widgets em dia, abre o que foi tocado fora do app e mostra os lembretes nas Configurações.
 * getSnapshot devolve o resumo do dia ou null sem conta; applyMarks grava o que foi marcado nos widgets; isReady diz se a biblioteca já está aberta.
 */
export function connectAndroidApp({ getSnapshot, applyMarks, open, isReady, settingsAnchor }) {
  if (!isAndroidApp) return;
  let last = '', ready = false, reminders = normalizeReminders(), section = null;

  function sync() {
    if (!ready || !isReady()) return;
    let snapshot = null;
    try { snapshot = getSnapshot(); } catch { return; }
    const next = JSON.stringify(snapshot);
    if (next === last) return;
    last = next;
    androidSend('snapshot', { snapshot });
  }

  function start() {
    if (ready || !isReady()) return;
    ready = true;
    // O app responde com o estado dos lembretes e, se houver, com o que a pessoa tocou no widget.
    androidSend('ready');
    setTimeout(sync, 1500);
  }

  function drawReminders(allowed) {
    if (!section) return;
    for (const { id, on, time } of reminders) {
      const row = section.querySelector(`[data-reminder="${id}"]`);
      row.querySelector('[type="checkbox"]').checked = on;
      const input = row.querySelector('[type="time"]');
      if (document.activeElement !== input) input.value = time;
      input.disabled = !on;
    }
    section.querySelector('[data-reminder-blocked]').hidden = allowed !== false || !reminders.some(item => item.on);
  }

  if (settingsAnchor) {
    section = document.createElement('section');
    section.className = 'cloud-profile-editor teleios-focus-settings teleios-android-reminders';
    section.setAttribute('aria-label', 'Lembretes');
    section.innerHTML = `<h3>Lembretes</h3><p>Notificações neste aparelho, mesmo com o Téleios fechado.</p>${REMINDERS.map(({ id, label, hint, time }) => `<div class="teleios-focus-settings-row" data-reminder="${id}">
      <div><h3>${label}</h3><p>${hint}</p></div>
      <input type="time" value="${time}" aria-label="Horário do lembrete de ${label.toLowerCase()}" disabled>
      <label class="teleios-switch" aria-label="Lembrete de ${label.toLowerCase()}"><input type="checkbox"><span class="teleios-switch-track" aria-hidden="true"></span></label></div>`).join('')}
      <p data-reminder-blocked hidden>As notificações do Téleios estão desligadas neste aparelho. <button type="button">Permitir</button></p>`;
    settingsAnchor.after(section);
    section.addEventListener('change', event => {
      const id = event.target.closest('[data-reminder]')?.dataset.reminder;
      if (!id) return;
      reminders = normalizeReminders(reminders.map(item => item.id !== id ? item
        : event.target.type === 'checkbox' ? { ...item, on: event.target.checked } : { ...item, time: event.target.value || item.time }));
      drawReminders();
      androidSend('reminders', { reminders });
    });
    section.querySelector('[data-reminder-blocked] button').addEventListener('click', () => androidSend('notification-settings'));
  }

  androidOn('state', message => { reminders = normalizeReminders(message.reminders); drawReminders(message.notifications); });
  androidOn('marks', message => {
    const done = applyMarks(message.marks);
    if (!done) return;
    sync();
    // O mesmo cuidado de baixo: o app só esquece as marcas depois de a página seguir aberta.
    setTimeout(() => androidSend('marks-done', { ids: done }), 1500);
  });
  androidOn('open', message => {
    // A restauração dos dados pode recarregar a página logo depois; o app só esquece o pedido com esta confirmação.
    void open(message).finally(() => setTimeout(() => androidSend('opened', { target: message.target }), 1500));
  });
  document.addEventListener('visibilitychange', () => { sync(); });
  window.addEventListener('pagehide', sync);
  new MutationObserver(start).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  start();
  return { sync, signedOut() { last = ''; androidSend('snapshot', { snapshot: null }); } };
}
