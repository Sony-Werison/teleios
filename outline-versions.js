// Versões anteriores do esboço: guarda o texto como estava antes de cada nova rodada de mudanças.
// Cada versão é um registro próprio na conta. Ele fica fora da sincronização geral e só é
// baixado quando a pessoa abre a lista, para não ocupar o armazenamento do navegador.
import { OUTLINE_VERSION_PREFIX } from './cloud-codec.js';
import { matches } from './share-merge.js';

const DB_NAME = 'teleios-outline-versions-v1';
const GAP = 10 * 60 * 1000; // escrevendo sem parar, uma versão a cada dez minutos
const BIG_CUT = 80; // letras apagadas de uma vez que já merecem uma versão
const RECENT = 48 * 60 * 60 * 1000;
const MAX_VERSIONS = 60;

const prefixOf = id => `${OUTLINE_VERSION_PREFIX}${encodeURIComponent(id)}|`;
const keyOf = (id, at) => prefixOf(id) + at;
const timeOf = key => key.slice(key.lastIndexOf('|') + 1);
const dayOf = at => { const date = new Date(at); return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`; };
const textLength = html => String(html || '').replace(/<[^>]*>|&nbsp;|\s/g, '').length;

/** Das versões guardadas, as que podem sair: tudo dos últimos dois dias fica; antes disso, a última de cada dia. */
export function expiredVersions(times, now = Date.now()) {
  const days = new Set();
  const kept = [...times].sort().reverse().filter(at => {
    if (now - Date.parse(at) < RECENT) return true;
    const day = dayOf(at);
    return !days.has(day) && days.add(day);
  }).slice(0, MAX_VERSIONS);
  return times.filter(at => !kept.includes(at));
}

/** Guarda neste aparelho o que ainda não subiu e o que já foi baixado. */
function createStore() {
  let ready = null;
  const open = () => ready ||= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('versions', { keyPath: 'key' }).createIndex('pending', 'pending');
      request.result.createObjectStore('meta');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const run = async (mode, action) => {
    const tx = (await open()).transaction(['versions', 'meta'], mode), result = action(tx.objectStore('versions'), tx.objectStore('meta'));
    return new Promise((resolve, reject) => { tx.oncomplete = () => resolve(result?.result); tx.onerror = tx.onabort = () => reject(tx.error); });
  };
  const range = prefix => IDBKeyRange.bound(prefix, `${prefix}\uffff`);
  return {
    owner: () => run('readonly', (versions, meta) => meta.get('user')),
    setOwner: user => run('readwrite', (versions, meta) => { meta.put(user, 'user'); }),
    pending: () => run('readonly', versions => versions.index('pending').getAll()),
    list: prefix => run('readonly', versions => versions.getAll(range(prefix))),
    put: records => run('readwrite', versions => { for (const record of records) versions.put(record); }),
    remove: keys => run('readwrite', versions => { for (const key of keys) versions.delete(key); }),
    removeAll: prefix => run('readwrite', versions => { versions.delete(range(prefix)); }),
    clear: () => run('readwrite', (versions, meta) => { versions.clear(); meta.clear(); })
  };
}

export function createOutlineVersions({ cloud, store = createStore(), now = Date.now, delay = 3000 }) {
  const lastTaken = new Map();
  let queue = Promise.resolve(), timer = 0;
  const enqueue = task => { const result = queue.then(task); queue = result.catch(() => {}); return result; };
  const schedule = () => { clearTimeout(timer); timer = setTimeout(() => void flush(), delay); };

  /** `before` é o esboço que está prestes a ser trocado por `after`. */
  function capture(id, before, after, { force = false } = {}) {
    if (!id || !textLength(before.html) || before.html === after) return false;
    const written = Date.parse(before.at) || now(), last = lastTaken.get(id) ?? -Infinity;
    const cut = textLength(before.html) - textLength(after) >= BIG_CUT;
    if (!force && !cut && written - last < GAP && now() - written < GAP) return false;
    lastTaken.set(id, Math.max(written, last));
    const at = new Date(written).toISOString();
    enqueue(() => store.put([{ key: keyOf(id, at), sermonId: id, html: before.html, pending: 1 }])).then(schedule, () => {});
    return true;
  }

  async function push() {
    const pending = await store.pending();
    for (const { key, forget } of pending) if (forget) { await cloud().removePrefix(prefixOf(forget)); await store.remove([key]); }
    const versions = pending.filter(item => !item.forget);
    if (!versions.length) return;
    await cloud().write(versions.map(({ key, html }) => [key, JSON.stringify({ html })]));
    await store.put(versions.map(({ key, sermonId, html }) => ({ key, sermonId, html })));
    for (const id of new Set(versions.map(item => item.sermonId))) {
      const keys = await cloud().list(prefixOf(id)), old = new Set(expiredVersions(keys.map(timeOf), now()));
      const expired = keys.filter(key => old.has(timeOf(key)));
      if (expired.length) { await cloud().remove(expired); await store.remove(expired); }
    }
  }
  const flush = () => { clearTimeout(timer); return enqueue(push).then(() => true, () => false); };

  /** Versões de um esboço, da mais nova para a mais antiga. Sem conexão, só as deste aparelho. */
  const list = id => enqueue(async () => {
    const prefix = prefixOf(id);
    const local = new Map((await store.list(prefix).catch(() => [])).map(item => [item.key, item]));
    let complete = true;
    try {
      const keys = await cloud().list(prefix), remote = new Set(keys);
      const missing = keys.filter(key => !local.has(key));
      const found = (await cloud().read(missing)).map(([key, value]) => ({ key, sermonId: id, html: String(JSON.parse(value).html || '') }));
      const gone = [...local.values()].filter(item => !item.pending && !remote.has(item.key)).map(item => item.key);
      for (const item of found) local.set(item.key, item);
      for (const key of gone) local.delete(key);
      await Promise.all([store.put(found), store.remove(gone)]).catch(() => {});
    } catch { complete = false; }
    const versions = [...local.values()].map(({ key, html }) => ({ key, at: timeOf(key), html })).sort((a, b) => b.at.localeCompare(a.at));
    return { complete, versions };
  });

  /** O sermão foi excluído de vez: as versões dele vão junto, mesmo que a exclusão só chegue à conta depois. */
  function forget(ids) {
    for (const id of ids) {
      lastTaken.delete(id);
      enqueue(async () => { await store.removeAll(prefixOf(id)); await store.put([{ key: `forget:${id}`, forget: id, pending: 1 }]); }).then(schedule, () => {});
    }
  }

  /** Começa a enviar quando a conta entra; o que era de outra conta neste aparelho não sobe. */
  const start = user => enqueue(async () => {
    const owner = await store.owner();
    if (owner && owner !== user) await store.clear();
    if (owner !== user) await store.setOwner(user);
  }).then(flush, () => false);
  const clear = async () => { await flush(); clearTimeout(timer); lastTaken.clear(); await enqueue(() => store.clear()).catch(() => {}); };

  return { capture, list, forget, flush, start, clear };
}

/* Comparação */
const BLOCKS = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'UL', 'OL', 'BLOCKQUOTE', 'PRE', 'HR', 'TABLE']);
/** O esboço como uma lista de parágrafos, títulos e itens, só com o texto. */
export function outlineBlocks(html) {
  const blocks = [];
  let open = null;
  const walk = (node, tag, depth) => {
    for (const child of node.childNodes) {
      if (child.nodeType === 3) {
        const text = child.data.replace(/\u200b/g, '').replace(/\s+/g, ' ');
        if (!open && !text.trim()) continue;
        if (!open) blocks.push(open = { tag, depth, text: '' });
        open.text += text;
      } else if (child.nodeName === 'BR') open = null;
      else if (child.nodeName === 'TR') { open = null; blocks.push({ tag: 'p', depth, text: [...child.children].map(cell => cell.textContent.replace(/[\s\u200b]+/g, ' ').trim()).join(' | ').replace(/^[ |]+$/, '') }); }
      else if (BLOCKS.has(child.nodeName)) {
        open = null;
        if (child.nodeName === 'HR') { blocks.push({ tag: 'hr', depth: 0, text: '' }); continue; }
        const list = child.nodeName === 'UL' || child.nodeName === 'OL', name = child.nodeName.toLowerCase();
        walk(child, list || ((name === 'p' || name === 'div' || name === 'table') && tag !== 'p') ? tag : name === 'div' || name === 'table' ? 'p' : name, depth + (list ? 1 : 0));
        open = null;
      } else if (child.nodeType === 1) walk(child, tag, depth);
    }
  };
  walk(new DOMParser().parseFromString(String(html || ''), 'text/html').body, 'p', 0);
  return blocks.map(block => ({ ...block, text: block.text.trim() })).filter(block => block.text || block.tag === 'hr');
}
export const outlineText = html => outlineBlocks(html).map(block => block.text).join('\n');

const words = text => text.split(/(\s+|[.,;:!?…]+)/).filter(Boolean);
function wordParts(before, after) {
  const a = words(before), b = words(after), parts = [];
  const add = (type, text) => { if (!text) return; const last = parts.at(-1); if (last?.type === type) last.text += text; else parts.push({ type, text }); };
  let i = 0, j = 0, shared = 0;
  for (const [x, y] of [...matches(a, b), [a.length, b.length]]) {
    add('old', a.slice(i, x).join('')); add('new', b.slice(j, y).join(''));
    if (x < a.length) { add('same', a[x]); if (a[x].trim()) shared += a[x].length; }
    i = x + 1; j = y + 1;
  }
  return { parts, likeness: shared * 2 / Math.max(1, before.replace(/\s/g, '').length + after.replace(/\s/g, '').length) };
}

/** Compara uma versão com o esboço atual: 'old' só existe na versão, 'new' só existe no atual. */
export function compareOutlines(version, current) {
  const id = block => `${block.tag}|${block.text}`, rows = [];
  const whole = (type, block) => rows.push({ ...block, parts: [{ type, text: block.text }] });
  let i = 0, j = 0;
  for (const [x, y] of [...matches(version.map(id), current.map(id)), [version.length, current.length]]) {
    // Entre dois trechos iguais, um parágrafo reescrito aparece uma vez só, com as palavras trocadas marcadas.
    for (; i < x; i++) {
      let found = -1, pair = null;
      for (let at = j; at < y && found < 0; at++) { pair = wordParts(version[i].text, current[at].text); if (pair.likeness >= .5) found = at; }
      if (found < 0) { whole('old', version[i]); continue; }
      while (j < found) whole('new', current[j++]);
      rows.push({ ...current[j++], parts: pair.parts });
    }
    while (j < y) whole('new', current[j++]);
    if (x < version.length) whole('same', current[y]);
    i = x + 1; j = y + 1;
  }
  return rows;
}
