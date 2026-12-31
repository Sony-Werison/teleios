// Diário de oração: as entradas do caderno e as folhas manuscritas de cada uma.
// O texto fica em uma chave comum, que já sincroniza e funciona sem internet. O manuscrito é pesado:
// cada folha é um registro próprio na conta e mora no IndexedDB, para não encher o localStorage.
import { PRAYER_INK_PREFIX } from './cloud-codec.js';
import { merge3, same } from './share-merge.js';
import { dayKey } from './prayer.js';
import { plainMarkdown } from './markdown-field.js';

export const JOURNAL_KEY = 'canvas-biblico-prayer-journal-v1';
export const JOURNAL_SIDE_KEY = 'canvas-biblico-prayer-journal-side-v1';
export const TITLE_MAX = 200;
export const TEXT_MAX = 100000;
const isPlain = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const fold = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const newId = () => globalThis.crypto?.randomUUID?.() || `d-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export const isBlankEntry = entry => !entry?.title?.trim() && !entry?.text?.trim() && !entry?.strokes;
/** O nome da entrada nas listas: o título ou, sem ele, a primeira linha escrita. */
export const entryLabel = entry => entry.title?.trim() || plainMarkdown(entry.text).trim().split('\n')[0].slice(0, 120) || (entry.strokes ? 'Oração manuscrita' : 'Sem título');

/** Procura no título e no texto, sem diferenciar acentos. `inTitle` diz onde achou; `snippet` mostra o trecho do texto. */
export function searchEntries(entries, query) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return entries.map(entry => ({ entry, inTitle: false, snippet: '' }));
  return entries.flatMap(entry => {
    const title = fold(entry.title), text = fold(plainMarkdown(entry.text));
    if (!words.every(word => title.includes(word) || text.includes(word))) return [];
    const inTitle = words.every(word => title.includes(word));
    if (inTitle) return [{ entry, inTitle, snippet: '' }];
    const flat = plainMarkdown(entry.text).replace(/\s+/g, ' ').trim(), at = Math.max(0, Math.min(...words.map(word => fold(flat).indexOf(word)).filter(index => index >= 0)));
    const from = at > 40 ? flat.indexOf(' ', at - 40) + 1 : 0;
    return [{ entry, inTitle, snippet: `${from ? '…' : ''}${flat.slice(from, from + 140)}${flat.length > from + 140 ? '…' : ''}` }];
  }).sort((a, b) => Number(b.inTitle) - Number(a.inTitle));
}

export function createJournal(storage = localStorage, clock = () => new Date()) {
  const read = () => { try { const list = JSON.parse(storage.getItem(JOURNAL_KEY)); return Array.isArray(list) ? list.filter(item => isPlain(item) && item.id && item.date) : []; } catch { return []; } };
  const write = list => storage.setItem(JOURNAL_KEY, JSON.stringify(list));
  /** Da mais recente para a mais antiga. */
  const entries = () => read().sort((a, b) => b.date.localeCompare(a.date) || String(b.createdAt).localeCompare(String(a.createdAt)));
  const get = id => read().find(entry => entry.id === id) || null;
  /** Uma entrada que não existe (nova, ou excluída em outro aparelho enquanto era escrita) é criada. */
  function save(id, patch) {
    const all = read(), at = clock().toISOString(), known = all.find(entry => entry.id === id);
    const entry = { date: dayKey(clock()), title: '', text: '', strokes: 0, inkAt: '', createdAt: at, ...known, ...patch, id: id || newId(), updatedAt: at };
    entry.title = String(entry.title).slice(0, TITLE_MAX);
    entry.text = String(entry.text).slice(0, TEXT_MAX);
    write(known ? all.map(item => item.id === id ? entry : item) : [...all, entry]);
    return entry;
  }
  const remove = id => write(read().filter(entry => entry.id !== id));
  return { entries, get, save, remove, today: () => dayKey(clock()) };
}

/* Manuscrito */
const sheet = data => ({ template: data?.template || 'lined', strokes: Array.isArray(data?.strokes) ? data.strokes : [] });
/** Os pontos viram uma lista de diferenças em números inteiros, com menos da metade do tamanho. */
export function encodeInk(rev, data) {
  const { template, strokes } = sheet(data);
  return JSON.stringify({ rev, template, strokes: strokes.map(({ points, ...stroke }) => {
    let last = [0, 0, 0];
    return { ...stroke, d: points.flatMap(([x, y, p]) => { const now = [Math.round(x * 10), Math.round(y * 10), Math.round((p ?? .5) * 100)], step = now.map((value, index) => value - last[index]); last = now; return step; }) };
  }) });
}
export function decodeInk(raw) {
  const value = JSON.parse(raw);
  return { rev: String(value.rev || ''), data: { template: value.template || 'lined', strokes: (value.strokes || []).map(({ d, ...stroke }) => {
    const points = [], now = [0, 0, 0];
    for (let index = 0; index + 2 < d.length; index += 3) { for (let axis = 0; axis < 3; axis++) now[axis] += d[index + axis]; points.push([now[0] / 10, now[1] / 10, now[2] / 100]); }
    return { ...stroke, points };
  }) } };
}

const keyOf = id => PRAYER_INK_PREFIX + encodeURIComponent(id);

/** Folhas no aparelho. Cada registro tem a conta dona; o que ainda não subiu espera por ela, mesmo que outra entre. */
export function createInkDatabase(idb = globalThis.indexedDB) {
  let ready = null;
  const open = () => ready ||= new Promise((resolve, reject) => {
    const request = idb.open('teleios-prayer-ink-v1', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('ink', { keyPath: ['user', 'id'] });
    request.onsuccess = () => { request.result.onversionchange = () => { request.result.close(); ready = null; }; resolve(request.result); };
    request.onerror = () => { ready = null; reject(request.error); };
  });
  const run = async (mode, action) => {
    const tx = (await open()).transaction('ink', mode), result = action(tx.objectStore('ink'));
    return new Promise((resolve, reject) => { tx.oncomplete = () => resolve(result?.result); tx.onerror = tx.onabort = () => reject(tx.error); });
  };
  return {
    get: (user, id) => run('readonly', store => store.get([user, id])),
    all: user => run('readonly', store => store.getAll(IDBKeyRange.bound([user], [user, []]))),
    /** Lê e grava de uma vez: `change` recebe o registro atual e devolve o novo, ou null para apagar. */
    change: (user, id, change) => run('readwrite', store => {
      const request = store.get([user, id]);
      request.onsuccess = () => { const next = change(request.result); if (next) store.put({ ...next, user, id }); else if (next === null) store.delete([user, id]); };
    })
  };
}

const RETRIES = [4000, 15000, 60000];
/**
 * `rev` identifica o conteúdo de uma folha. A entrada guarda o seu em `inkAt`, e é assim que os outros
 * aparelhos descobrem que há traços novos para baixar.
 */
export function createJournalInk({ cloud, user, journal, db = createInkDatabase(), delay = 1500, now = () => new Date() }) {
  const listeners = new Set();
  let queue = Promise.resolve(), timer = 0, retry = 0, retries = 0, last = 0;
  const enqueue = task => { const result = queue.then(task); queue = result.catch(() => {}); return result; };
  const newRev = () => `${now().toISOString()}-${Math.random().toString(36).slice(2, 7)}`;
  const tell = id => { for (const listener of listeners) listener(id); };
  const schedule = () => { clearTimeout(timer); timer = setTimeout(() => void sync(), Math.max(delay, last + delay * 2 - Date.now())); };
  const owner = () => user() || 'local';

  /** O que há neste aparelho. `ready` é falso quando falta baixar a folha ou a versão mais nova dela. */
  async function load(id) {
    const record = await db.get(owner(), id), entry = journal.get(id);
    if (!record || record.forget) return { data: null, ready: !entry?.strokes };
    return { data: record.data, ready: Boolean(record.pending) || record.rev === entry?.inkAt };
  }
  async function save(id, data, rev = newRev()) {
    await db.change(owner(), id, record => ({ ...record, data: sheet(data), rev, pending: 1, forget: undefined }));
    schedule();
    return rev;
  }
  /** `rev` é a versão que a entrada conhecia, para o caso de a folha nunca ter sido baixada aqui. */
  const forget = async (id, rev) => { await db.change(owner(), id, record => ({ ...record, known: record?.known ?? rev, data: undefined, pending: 1, forget: 1 })); schedule(); };

  async function push(account) {
    for (const record of (await db.all(account)).filter(item => item.pending)) {
      const { id } = record, key = keyOf(id), [row] = await cloud().read([key]), remote = row ? decodeInk(row[1]) : null;
      if (record.forget) {
        // Outro aparelho escreveu na folha depois da última cópia daqui: a entrada voltou com ela.
        if (remote && remote.rev === record.known) await cloud().remove([key]);
        await db.change(account, id, current => current?.forget ? null : undefined);
        continue;
      }
      const news = remote && remote.rev !== record.known && remote.rev !== record.rev;
      const data = news ? sheet(merge3(record.base, record.data, remote.data)) : record.data, joined = !same(data, record.data), rev = joined ? newRev() : record.rev;
      await cloud().write([[key, encodeInk(rev, data)]]);
      // Durante o envio a pessoa pode ter escrito mais: esses traços continuam na fila.
      let current = rev;
      await db.change(account, id, latest => {
        if (!latest || latest.forget) return latest;
        if (latest.rev === record.rev) return { data, base: data, rev, known: rev };
        current = joined ? newRev() : latest.rev;
        return { data: joined ? sheet(merge3(record.data, latest.data, data)) : latest.data, base: data, rev: current, known: rev, pending: 1 };
      });
      if (joined) {
        const entry = journal.get(id), stored = await db.get(account, id);
        if (entry) journal.save(id, { inkAt: current, strokes: stored?.data?.strokes.length || 0 });
        tell(id);
      }
    }
  }

  async function pull(account) {
    const local = new Map((await db.all(account)).map(record => [record.id, record])), entries = journal.entries(), known = new Set(entries.map(entry => entry.id));
    for (const record of local.values()) if (!record.pending && !known.has(record.id)) await db.change(account, record.id, current => current?.pending ? undefined : null);
    const wanted = entries.filter(entry => entry.inkAt && !local.get(entry.id)?.pending && local.get(entry.id)?.rev !== entry.inkAt);
    let missing = 0;
    for (let index = 0; index < wanted.length; index += 10) {
      const batch = wanted.slice(index, index + 10), rows = new Map(await cloud().read(batch.map(entry => keyOf(entry.id))));
      for (const entry of batch) {
        const raw = rows.get(keyOf(entry.id)), remote = raw ? decodeInk(raw) : null;
        // A entrada pode chegar antes da folha dela.
        if (remote?.rev !== entry.inkAt) missing++;
        if (!remote || remote.rev === local.get(entry.id)?.rev) continue;
        await db.change(account, entry.id, current => current?.pending ? undefined : { data: remote.data, base: remote.data, rev: remote.rev, known: remote.rev });
        tell(entry.id);
      }
    }
    return missing;
  }

  /** Envia o que falta e baixa o que mudou, para o caderno inteiro abrir sem internet. */
  const sync = () => {
    clearTimeout(timer); clearTimeout(retry);
    return enqueue(async () => {
      const account = user();
      if (!account) return false;
      last = Date.now();
      await push(account);
      if (await pull(account)) { if (retries < RETRIES.length) retry = setTimeout(() => void sync(), RETRIES[retries++]); }
      else retries = 0;
      return true;
    }).catch(() => false);
  };

  /** Ao sair da conta: o que já subiu sai do aparelho; o que não subiu espera a mesma conta voltar. */
  async function clear() {
    await sync();
    clearTimeout(timer); clearTimeout(retry);
    const account = owner();
    await enqueue(async () => { for (const record of await db.all(account)) if (!record.pending) await db.change(account, record.id, () => null); }).catch(() => {});
  }

  /* Backup */
  const exportAll = async () => Object.fromEntries((await db.all(owner())).filter(record => record.data && journal.get(record.id)).map(record => [record.id, encodeInk(record.rev, record.data)]));
  /** Depois de restaurar as entradas: só entram as folhas que pertencem à versão que ficou. */
  async function importAll(sheets) {
    for (const [id, raw] of Object.entries(isPlain(sheets) ? sheets : {})) {
      let incoming; try { incoming = decodeInk(raw); } catch { continue; }
      if (journal.get(id)?.inkAt !== incoming.rev) continue;
      await db.change(owner(), id, record => record?.rev === incoming.rev && !record.forget ? undefined : { ...record, data: incoming.data, rev: incoming.rev, pending: 1, forget: undefined });
    }
  }

  return { load, save, forget, sync, clear, newRev, exportAll, importAll, onChange: listener => { listeners.add(listener); return () => listeners.delete(listener); } };
}
