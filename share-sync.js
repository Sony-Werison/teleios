// Mantém iguais, entre as pessoas, os registros compartilhados. Funciona dos dois lados:
// o dono publica o que compartilhou; quem recebe vê os registros nas próprias telas.
import { isSharedId, mayHoldShared } from './cloud-codec.js';
import { same, merge3, cleanRecord, sendable } from './share-merge.js';
import { KINDS, NOTES, PAGES, isPageRecord, ITEMS, LIST_KEYS, collect, apply, applyPersonal, applySeries, settlePrayer, settleSeries, protect, covers, relinkPrayer, titleOf, localId, parseLocalId, notebookKey, recordKey, kindOfKey } from './share-model.js';

const SHARES_KEY = 'teleios-shares-v1';
const DB_NAME = 'teleios-sharing-v1';
const PUSH_DELAY = 400;
const RECEIVE_DELAY = 120;
const PARALLEL = 6;
const PAGE_ITEMS = 40, PAGE_CHARS = 6000; // o endereço de cada leitura tem limite de tamanho
const SETTLE_MS = 10 * 60000;
const missingTable = error => ['PGRST205', 'PGRST202', '42P01', '42883'].includes(error?.code) || Number(error?.status) === 404;
const isFull = error => /quota/i.test(`${error?.name || ''} ${error?.message || ''}`) || error?.code === 22;
// Recusas que não mudam ao tentar de novo: valor inválido, regra da tabela.
const isPermanent = error => /^(22|23|P0001|PGRST1)/.test(String(error?.code || '')) || Number(error?.status) === 413;
/** Executa uma tarefa por item, algumas por vez. A primeira falha impede as que ainda não começaram. */
async function pool(items, task) {
  let next = 0, failure = null;
  await Promise.all(Array.from({ length: Math.min(PARALLEL, items.length) }, async () => {
    while (next < items.length && !failure) { const item = items[next++]; try { await task(item); } catch (error) { failure ||= error; } }
  }));
  if (failure) throw failure;
}
const firstName = value => String(value || '').trim().split(/\s+/)[0] || 'outra pessoa';

/** Última versão comum de cada registro, por aparelho. Sem ela a junção de edições não sabe o que mudou. */
function createStore() {
  let ready = null;
  const open = () => ready ||= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => { request.result.createObjectStore('records', { keyPath: 'key' }); request.result.createObjectStore('meta'); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const run = async (mode, action) => {
    const tx = (await open()).transaction(['records', 'meta'], mode), result = action(tx.objectStore('records'), tx.objectStore('meta'));
    return new Promise((resolve, reject) => { tx.oncomplete = () => resolve(result?.result); tx.onerror = tx.onabort = () => reject(tx.error); });
  };
  const quiet = promise => promise.catch(() => undefined);
  return {
    async load(user) {
      const owner = await quiet(run('readonly', (records, meta) => meta.get('user')));
      if (owner !== user) { await quiet(run('readwrite', (records, meta) => { records.clear(); meta.put(user, 'user'); })); return []; }
      return await quiet(run('readonly', records => records.getAll())) || [];
    },
    put: record => quiet(run('readwrite', records => records.put(record))),
    remove: key => quiet(run('readwrite', records => records.delete(key))),
    clear: () => quiet(run('readwrite', (records, meta) => { records.clear(); meta.clear(); }))
  };
}

export function createSharing({ storage = localStorage, store = createStore(), onChange = () => {}, onBlocked = () => {}, onApplied = () => {}, onProgress = () => {} } = {}) {
  const tab = Math.random().toString(36).slice(2) + Date.now().toString(36);
  let client = null, user = null, channel = null, broadcast = null, releaseLock = null, generation = 0;
  let leader = false, applying = false, pulled = false, available = null, pushTimer = 0, poll = 0, failures = 0, queue = Promise.resolve();
  let shares = (() => { try { return JSON.parse(storage.getItem(SHARES_KEY)) || []; } catch { return []; } })();
  const remote = new Map(), warned = new Set(), full = new Set(), refused = new Map();
  let inbox = [], inboxTimer = 0, sending = { total: 0, sent: 0, active: false };

  const me = () => user?.id || shares.me || '';
  const outgoing = () => shares.filter(share => share.owner_id === user?.id);
  const incoming = () => shares.filter(share => share.owner_id !== user?.id && share.status === 'accepted');
  const pending = () => shares.filter(share => share.owner_id !== user?.id && share.status === 'pending');
  const grants = (owner, kind, recordId, parents) => shares.filter(share => share.owner_id === owner && share.status === 'accepted' && covers(share, kind, recordId, parents));
  const roleOf = (owner, kind, recordId, parents) => { const found = grants(owner, kind, recordId, parents); return found.some(share => share.role === 'edit') ? 'edit' : found.length ? 'view' : ''; };
  const ownerName = owner => { const share = shares.find(item => item.owner_id === owner); return share?.owner_name || share?.owner_email || 'outra pessoa'; };
  const nameFor = (owner, name) => name === undefined ? firstName(ownerName(owner)) : `${name} · ${firstName(ownerName(owner))}`;
  const parentsOf = (kind, recordId, parents) => kind === 'notebook' ? [recordId.slice(0, recordId.lastIndexOf('|'))] : parents || [];

  /** Quem compartilhou um item recebido e o que a pessoa pode fazer com ele. */
  function info(kind, id, parents = []) {
    const parsed = parseLocalId(id);
    if (!parsed) return null;
    const role = roleOf(parsed.owner, kind, parsed.recordId, parentsOf(kind, parsed.recordId, parents.map(parent => parseLocalId(parent)?.recordId || parent)));
    return { ...parsed, ownerName: ownerName(parsed.owner), role: role || 'view', canEdit: role === 'edit' };
  }

  function write(action) {
    applying = true;
    try { return action(); } finally { applying = false; }
  }
  function announce(keys) {
    if (!keys.length) return;
    onApplied(keys);
    broadcast?.postMessage({ keys });
  }

  function guard(key, previous, next) {
    if (applying || typeof previous !== 'string' || !previous.includes('"s~') || !mayHoldShared(key)) return next;
    const kind = kindOfKey(key), result = protect(key, previous, next, (id, parents) => !info(kind, id, parents)?.canEdit);
    // Abrir um sermão já regrava dados auxiliares; lá o próprio editor fica bloqueado.
    if (result.blocked && kind !== 'sermon') onBlocked();
    return result.raw;
  }
  function changed(key) {
    if (applying || !kindOfKey(key) || !shares.length) return;
    if (leader) schedulePush();
  }
  function schedulePush(delay = PUSH_DELAY) {
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => void enqueue(push), delay);
  }
  // Uma operação por vez: receber e enviar nunca se atropelam.
  function enqueue(task) {
    const at = generation;
    return queue = queue.then(async () => {
      if (at !== generation || !client) return;
      try { await task(); failures = 0; } catch (error) {
        if (missingTable(error)) { available = false; onChange(); return; }
        failures++;
        if (failures < 8 && at === generation) setTimeout(() => { if (at === generation) void enqueue(async () => { await pull(); await push(); }); }, Math.min(60000, 2000 * 2 ** failures));
      }
    });
  }
  const check = ({ data, error }) => { if (error) throw error; return data; };

  async function loadShares() {
    const rows = check(await client.from('content_shares').select('*').order('created_at', { ascending: false }).limit(1000)) || [];
    available = true;
    const before = JSON.stringify(shares);
    shares = rows;
    if (before !== JSON.stringify(rows)) {
      try { storage.setItem(SHARES_KEY, JSON.stringify(rows)); } catch { /* sem espaço: a lista volta na próxima abertura */ }
      broadcast?.postMessage({ shares: true });
    }
    onChange();
  }

  // here: este aparelho já teve o registro; só então a falta dele aqui é uma exclusão.
  const toBase = (row, here) => ({ key: recordKey(row.owner_id, row.kind, row.record_id), owner: row.owner_id, kind: row.kind, recordId: row.record_id, rev: Number(row.rev), parents: row.parents || [], deleted: Boolean(row.deleted), value: row.deleted ? null : cleanRecord(row.value), here, at: row.updated_at || new Date().toISOString() });
  const keep = record => { remote.set(record.key, record); void store.put(record); return record; };
  const setBase = (row, here = true) => keep(toBase(row, here));
  const removedHere = base => base.here !== false || Date.now() - Date.parse(base.at) > SETTLE_MS;
  // Um motivo pode chegar antes da pessoa ou da categoria dele: ao chegarem, os dois se ligam.
  const relink = () => relinkPrayer(storage, id => { const parsed = parseLocalId(id); return remote.get(recordKey(parsed.owner, 'prayer', parsed.recordId))?.value; }, nameFor);
  /** Grava o que chegou. Sem espaço no aparelho, avisa e deixa de insistir até a próxima abertura. */
  function storeLocally(kind, changes) {
    try { return [...new Set([...apply(storage, kind, changes, nameFor), ...(kind === 'prayer' ? relink() : [])])]; } catch (error) {
      if (!isFull(error)) throw error;
      full.add(kind);
      onBlocked('Este aparelho está sem espaço para guardar tudo o que compartilharam com você. Libere espaço no navegador e abra o app de novo.');
      return null;
    }
  }
  const dropBase = key => { remote.delete(key); void store.remove(key); };

  /** O que está neste navegador para um registro, já sem o que é só da tela de quem recebe. */
  function localEntries(kind) {
    const entries = new Map();
    for (const entry of collect(storage, kind, false)) entries.set(recordKey(user.id, kind, entry.recordId), { ...entry, owner: user.id });
    for (const entry of collect(storage, kind, true)) {
      const key = recordKey(entry.owner, kind, entry.recordId), base = remote.get(key);
      if (kind === 'notebook') entry.value.name = base?.value?.name || [...remote.values()].find(item => item.owner === entry.owner && item.kind === kind && item.parents[0] === entry.parents[0] && item.value)?.value.name || entry.value.name;
      if (kind === 'prayer' && base?.value && entry.recordId.startsWith('i:')) {
        // Categoria ou pessoa que quem recebeu não vê continua como o dono deixou.
        entry.value.categoryId ||= base.value.categoryId || '';
        entry.value.personId ||= base.value.personId || '';
        entry.parents = [entry.value.categoryId && `c:${entry.value.categoryId}`, entry.value.personId && `i:${entry.value.personId}`].filter(Boolean);
      }
      entries.set(key, entry);
    }
    return entries;
  }

  /** Aplica versões do servidor, juntando com o que ainda não foi enviado daqui. */
  function receive(rows) {
    let again = false;
    const keys = write(() => {
      const touched = [];
      for (const kind of KINDS) {
        const news = rows.filter(row => row.kind === kind && !full.has(kind) && Number(row.rev) > (remote.get(recordKey(row.owner_id, kind, row.record_id))?.rev || 0));
        if (!news.length) continue;
        const local = localEntries(kind), changes = [], bases = [];
        for (const row of news) {
          const key = recordKey(row.owner_id, kind, row.record_id), previous = remote.get(key), mine = local.get(key), own = row.owner_id === user.id;
          const base = toBase(row, Boolean(mine) || (previous ? previous.here !== false : false)), target = { owner: own ? '' : row.owner_id, recordId: row.record_id, passageId: previous?.value?.passageId || mine?.value?.passageId };
          bases.push(base);
          if (base.deleted) { if (!own) changes.push({ ...target, value: null }); continue; }
          if (!mine) {
            // Excluído aqui pelo dono, e o envio seguinte leva a exclusão; ou criado em outro aparelho dele, e chega pela conta.
            if (own && (previous?.value || row.updated_by === user.id)) { again = true; continue; }
            base.here = true;
            changes.push({ ...target, value: base.value });
            continue;
          }
          const editable = own || roleOf(row.owner_id, kind, row.record_id, base.parents) === 'edit';
          const value = editable ? merge3(previous?.value ?? undefined, mine.value, base.value) : base.value;
          if (!same(value, base.value)) again = true;
          if (!same(value, mine.value) || !own) changes.push({ ...target, value });
        }
        const written = storeLocally(kind, changes);
        if (!written) continue;
        bases.forEach(keep);
        touched.push(...written);
      }
      return touched;
    });
    announce(keys);
    if (again) schedulePush();
  }

  const COLUMNS = 'owner_id,kind,record_id,parents,value,deleted,rev,updated_by,updated_at,client';
  async function pull() {
    await loadShares();
    if (!shares.length && !remote.size && !hasSharedLocally()) { pulled = true; return; }
    const index = [];
    for (let from = 0; ; from += 1000) {
      const page = check(await client.from('shared_records').select('owner_id,kind,record_id,rev').order('owner_id').order('kind').order('record_id').range(from, from + 999)) || [];
      index.push(...page);
      if (page.length < 1000) break;
    }
    const wanted = new Map(), present = new Set();
    for (const row of index) {
      const key = recordKey(row.owner_id, row.kind, row.record_id);
      present.add(key);
      if (full.has(row.kind) || Number(row.rev) <= (remote.get(key)?.rev || 0)) continue;
      const group = `${row.owner_id}|${row.kind}`;
      wanted.set(group, [...(wanted.get(group) || []), row]);
    }
    const pages = [];
    for (const rows of wanted.values()) {
      let page = [], size = 0;
      for (const row of rows) {
        const length = encodeURIComponent(row.record_id).length + 9;
        if (page.length && (page.length >= PAGE_ITEMS || size + length > PAGE_CHARS)) { pages.push(page); page = []; size = 0; }
        page.push(row); size += length;
      }
      if (page.length) pages.push(page);
    }
    // Tudo entra de uma vez nas telas; se a conexão cair no meio, o que já veio não se perde.
    const received = [];
    try {
      await pool(pages, async page => { received.push(...check(await client.from('shared_records').select(COLUMNS).eq('owner_id', page[0].owner_id).eq('kind', page[0].kind).in('record_id', page.map(row => row.record_id))) || []); });
    } finally { if (received.length && user) receive(received); }
    for (const key of [...remote.keys()]) if (!present.has(key)) dropBase(key);
    restoreAndSweep();
    pulled = true;
  }

  const hasSharedLocally = () => [NOTES, PAGES, ITEMS, ...Object.values(LIST_KEYS)].some(key => String(storage.getItem(key) || '').includes('"s~'));

  // Repõe o que sumiu deste navegador e retira o que deixou de ser compartilhado.
  function restoreAndSweep() {
    announce(write(() => KINDS.filter(kind => !full.has(kind)).flatMap(kind => {
      const local = localEntries(kind), changes = [];
      for (const base of remote.values()) {
        if (base.kind !== kind || base.owner === user.id || base.deleted || !roleOf(base.owner, kind, base.recordId, base.parents)) continue;
        if (!local.has(base.key)) changes.push({ owner: base.owner, recordId: base.recordId, value: base.value });
      }
      for (const [key, entry] of local) {
        if (entry.owner === user.id) continue;
        const base = remote.get(key), role = roleOf(entry.owner, kind, entry.recordId, base?.parents || entry.parents);
        const isNew = !base && role === 'edit' && ['prayer', 'notebook'].includes(kind);
        if (!role || base?.deleted || (!base && !isNew)) changes.push({ owner: entry.owner, recordId: entry.recordId, value: null, passageId: entry.value.passageId });
      }
      return storeLocally(kind, changes) || [];
    })));
  }

  async function push() {
    if (!pulled || !user || !shares.length) return;
    if (incoming().some(share => share.kind === 'prayer')) write(() => settlePrayer(storage, (owner, parents) => roleOf(owner, 'prayer', '', parents) === 'edit'));
    if (incoming().some(share => share.kind === 'sermon')) write(() => settleSeries(storage));
    const mine = outgoing(), kinds = new Set([...mine, ...incoming().filter(share => share.role === 'edit')].map(share => share.kind)), jobs = [];
    for (const kind of kinds) {
      const local = localEntries(kind);
      for (const [key, entry] of local) {
        const base = remote.get(key), own = entry.owner === user.id;
        if (own && base?.here === false) keep({ ...base, here: true });
        if (own ? !mine.some(share => covers(share, kind, entry.recordId, entry.parents)) && !(base && !base.deleted) : roleOf(entry.owner, kind, entry.recordId, base?.parents || entry.parents) !== 'edit') continue;
        if (base && !base.deleted && same(base.parents, entry.parents) && (same(base.value, entry.value) || same(base.value, cleanRecord(entry.value)))) continue;
        jobs.push({ key, kind, entry });
      }
      // Sem a chave local não há como saber o que foi excluído.
      const loaded = kind === 'notebook' ? NOTES : kind === 'prayer' ? ITEMS : LIST_KEYS[kind];
      if (storage.getItem(loaded) === null) continue;
      for (const base of remote.values()) {
        if (base.kind === kind && base.owner === user.id && !base.deleted && !local.has(base.key) && removedHere(base) && !(kind === 'notebook' && isPageRecord(base.recordId) && storage.getItem(PAGES) === null)) jobs.push({ key: base.key, kind, entry: { owner: user.id, recordId: base.recordId, parents: base.parents, value: null } });
      }
    }
    for (const key of [...refused.keys()]) if (!jobs.some(job => job.key === key)) refused.delete(key);
    // O que o servidor recusou só é tentado de novo depois de mudar.
    const waiting = jobs.filter(({ key, entry }) => !refused.has(key) || !same(refused.get(key).value, entry.value));
    if (!waiting.length) { if (sending.active) report({ active: false }); return; }
    // Na retomada, a contagem continua de onde parou.
    report(sending.active && sending.total > waiting.length ? { sent: sending.total - waiting.length } : { total: waiting.length, sent: 0, active: true });
    const at = generation;
    await pool(waiting, async ({ key, kind, entry }) => {
      if (at !== generation) return;
      let problem = '';
      try { problem = await save(key, kind, entry) || ''; } catch (error) { if (!isPermanent(error)) throw error; problem = 'recusado'; }
      if (at !== generation) return;
      if (problem) refused.set(key, { value: entry.value, title: titleOf(kind, entry.value), kind, reason: problem }); else refused.delete(key);
      failures = 0;
      report({ sent: sending.sent + 1 });
    });
    report({ active: false });
  }
  const progress = () => ({ ...sending, failed: [...refused.values()].map(({ title, kind, reason }) => ({ title, kind, reason })) });
  function report(change) { sending = { ...sending, ...change }; onProgress(progress()); }

  /** Devolve o motivo quando o servidor não aceita o registro. */
  async function save(key, kind, entry) {
    for (let attempt = 0; attempt < 6; attempt++) {
      const base = remote.get(key);
      const result = check(await client.rpc('save_shared_record', { p_owner: entry.owner, p_kind: kind, p_record: entry.recordId, p_parents: entry.parents, p_value: sendable(entry.value), p_rev: base?.rev || 0, p_deleted: !entry.value, p_client: tab }));
      const row = { owner_id: entry.owner, kind, record_id: entry.recordId };
      if (result.status === 'saved') { setBase({ ...row, rev: result.rev, parents: entry.parents, value: entry.value, deleted: !entry.value }); return; }
      if (result.status === 'too_large') { if (!warned.has(key)) { warned.add(key); onBlocked(`“${titleOf(kind, entry.value) || 'Um item'}” é grande demais para compartilhar.`); } return 'grande demais'; }
      if (result.status !== 'conflict') { await loadShares(); return; }
      const incomingRow = { ...row, rev: result.rev, value: result.value, deleted: result.deleted, parents: result.parents, updated_by: 'other' };
      if (!entry.value) { setBase(incomingRow); continue; } // o dono excluiu: a exclusão vale sobre a última versão
      if (result.deleted && entry.owner === user.id) { setBase(incomingRow); continue; } // o dono recuperou o item da lixeira
      if (Number(result.rev) <= (base?.rev || 0)) return;
      receive([incomingRow]);
      const next = localEntries(kind).get(key), current = remote.get(key);
      if (!next || !current || current.deleted || same(current.value, cleanRecord(next.value)) && same(current.parents, next.parents)) return;
      entry = next;
    }
  }

  async function readInbox() {
    const rows = inbox; inbox = [];
    try {
      // Registros grandes chegam sem o conteúdo.
      const missing = rows.filter(row => !row.deleted && !row.value), whole = rows.filter(row => row.deleted || row.value);
      await pool(missing, async row => { whole.push(...check(await client.from('shared_records').select(COLUMNS).eq('owner_id', row.owner_id).eq('kind', row.kind).eq('record_id', row.record_id)) || []); });
      if (whole.some(row => row.owner_id !== user.id && !roleOf(row.owner_id, row.kind, row.record_id, row.parents))) await loadShares();
      // De várias versões do mesmo registro, vale a mais nova.
      const latest = new Map();
      for (const row of whole) { const key = recordKey(row.owner_id, row.kind, row.record_id); if (Number(row.rev) > Number(latest.get(key)?.rev || 0)) latest.set(key, row); }
      receive([...latest.values()]);
    } catch (error) { inbox = [...rows, ...inbox]; throw error; }
  }
  function subscribe() {
    const refresh = () => void enqueue(async () => { await pull(); await push(); });
    channel = client.channel(`sharing-${user.id}-${tab}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'content_shares' }, payload => {
        // Exclusões chegam só com o id; as de outras pessoas não interessam.
        if (payload.eventType === 'DELETE' && !shares.some(share => share.id === payload.old?.id)) return;
        refresh();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shared_records' }, payload => {
        const row = payload.new;
        if (payload.eventType === 'DELETE' || !row?.record_id || row.client === tab) return;
        // Avisos próximos entram juntos, para as telas não se redesenharem a cada item.
        inbox.push(row);
        inboxTimer ||= setTimeout(() => { inboxTimer = 0; void enqueue(readInbox); }, RECEIVE_DELAY);
      })
      .subscribe(status => { if (status === 'SUBSCRIBED') refresh(); });
  }
  const onVisible = () => { if (document.visibilityState === 'visible' && leader) { failures = 0; void enqueue(async () => { await pull(); await push(); }); } else if (document.visibilityState === 'hidden' && leader && pushTimer) { clearTimeout(pushTimer); void enqueue(push); } };
  const onOnline = () => { failures = 0; if (leader) void enqueue(async () => { await pull(); await push(); }); };
  const onStorage = event => { if (leader && event.key && kindOfKey(event.key) && shares.length) schedulePush(); };

  async function lead(at) {
    leader = true;
    for (const record of await store.load(user.id)) if (at === generation) remote.set(record.key, record);
    if (at !== generation) return;
    await enqueue(async () => { await pull(); await push(); });
    if (at === generation && available !== false) subscribe();
    // Rede de segurança para quando o aviso em tempo real se perde.
    if (at === generation) poll = setInterval(() => { if (document.visibilityState === 'visible' && navigator.onLine !== false && shares.length) void enqueue(async () => { await pull(); await push(); }); }, 60000);
  }

  function start(nextClient, nextUser) {
    if (user?.id === nextUser.id && client) return;
    stop();
    client = nextClient; user = nextUser;
    const at = generation;
    window.addEventListener('online', onOnline);
    window.addEventListener('storage', onStorage);
    document.addEventListener('visibilitychange', onVisible);
    if (!navigator.locks || typeof BroadcastChannel === 'undefined') { void lead(at); return; }
    // Uma aba por conta conversa com o servidor; as outras recebem dela.
    broadcast = new BroadcastChannel(`teleios-sharing:${user.id}`);
    broadcast.onmessage = ({ data }) => {
      if (at !== generation) return;
      if (data.keys) onApplied(data.keys);
      if (data.shares) { try { shares = JSON.parse(storage.getItem(SHARES_KEY)) || []; } catch { /* mantém a lista atual */ } onChange(); }
    };
    void loadShares().catch(error => { if (missingTable(error)) { available = false; onChange(); } });
    navigator.locks.request(`teleios-sharing:${user.id}`, async () => {
      if (at !== generation) return;
      await lead(at);
      await new Promise(resolve => { releaseLock = resolve; if (at !== generation) resolve(); });
    }).catch(() => { if (at === generation && !leader) void lead(at); });
  }
  function stop() {
    generation++; leader = false; pulled = false; failures = 0;
    clearTimeout(pushTimer); clearTimeout(inboxTimer); clearInterval(poll);
    inbox = []; inboxTimer = 0; full.clear(); refused.clear(); warned.clear(); sending = { total: 0, sent: 0, active: false };
    if (channel) void client?.removeChannel(channel);
    broadcast?.close(); releaseLock?.();
    window.removeEventListener('online', onOnline);
    window.removeEventListener('storage', onStorage);
    document.removeEventListener('visibilitychange', onVisible);
    channel = broadcast = releaseLock = client = user = null; remote.clear(); queue = Promise.resolve();
  }
  async function clear() { stop(); shares = []; storage.removeItem(SHARES_KEY); await store.clear(); }

  const request = async (name, args) => {
    if (!client) throw new Error('Entre na sua conta para compartilhar.');
    const { data, error } = await client.rpc(name, args);
    if (error) {
      if (missingTable(error)) { available = false; throw new Error('O compartilhamento ainda não foi ativado no servidor.'); }
      throw new Error(error.message || 'Não foi possível concluir agora. Tente de novo.');
    }
    return data;
  };
  const syncNow = () => enqueue(async () => { await pull(); await push(); });
  const call = async (name, args, wait = true) => {
    const data = await request(name, args);
    await loadShares();
    if (leader) { const done = syncNow(); if (wait) await done; }
    return data;
  };
  /**
   * Convida para vários itens e retira os convites que a escolha nova dispensa. O envio
   * do conteúdo segue depois, com o andamento em progress(). Os convites novos entram
   * antes de os antigos saírem, para o que continua compartilhado não ser apagado.
   */
  async function inviteAll({ email, role, items, drop = [] }) {
    try {
      await pool(items, ({ kind, itemId = '', title = '' }) => request('share_content', { p_kind: kind, p_item: itemId, p_title: sendable(title), p_email: email, p_role: role }));
      await pool(drop, id => request('remove_share', { p_id: id }));
    } finally { if (client) { await loadShares(); if (leader) void syncNow(); } }
  }

  return {
    start, stop, clear, guard, changed, info,
    outgoing, incoming, pending, available: () => available, signedIn: () => Boolean(client),
    canEdit: (kind, id, parents) => { const found = info(kind, id, parents); return !found || found.canEdit; },
    /** Convites que dão acesso a um item meu, incluindo os que cobrem o módulo inteiro. */
    sharesFor: (kind, itemId, parents = []) => outgoing().filter(share => covers(share, kind, itemId, parents)),
    inviteAll, progress,
    /** Alterações registradas pelo servidor, da mais nova para a mais antiga; before é a última já mostrada. */
    async history({ owner = null, kind = null, recordId = '', before = null, limit = 30 }) {
      if (!client) throw new Error('Entre na sua conta e conecte-se à internet para ver o histórico.');
      const { data, error } = await client.rpc('read_shared_history', { p_owner: owner, p_kind: kind, p_record: recordId || null, p_before: before?.updated_at || null, p_before_id: before?.id || null, p_limit: limit });
      if (error) throw Object.assign(new Error(missingTable(error) ? 'O histórico de alterações ainda não foi ativado no servidor.' : 'Não foi possível carregar o histórico. Confira a conexão e tente de novo.'), { inactive: missingTable(error) });
      return data || [];
    },
    setRole: (id, role) => call('update_share', { p_id: id, p_role: role }, false),
    setRoles: async (ids, role) => { try { await pool(ids, id => request('update_share', { p_id: id, p_role: role })); } finally { if (client) { await loadShares(); if (leader) void syncNow(); } } },
    acceptAll: async ids => { try { await pool(ids, id => request('accept_share', { p_id: id })); } finally { if (client) { await loadShares(); if (leader) await syncNow(); } } },
    removeAll: async ids => { try { await pool(ids, id => request('remove_share', { p_id: id })); } finally { if (client) { await loadShares(); if (leader) await syncNow(); } } },
    accept: id => call('accept_share', { p_id: id }),
    remove: id => call('remove_share', { p_id: id }),
    /** Convites pelos quais recebi um item, para poder sair. */
    received: (kind, id, parents = []) => { const parsed = parseLocalId(id); return parsed ? grants(parsed.owner, kind, parsed.recordId, parentsOf(kind, parsed.recordId, parents.map(parent => parseLocalId(parent)?.recordId || parent))) : []; },
    /** Um caderno recebido, pelo nome mostrado; permite abrir capítulos novos dentro dele. */
    async renameNotebook(oldName, newName) {
      for (const share of outgoing().filter(item => item.kind === 'notebook' && item.item_id === notebookKey(oldName))) await call('update_share', { p_id: share.id, p_title: newName, p_item: notebookKey(newName) });
    },
    personalChanged() { announce(write(() => applyPersonal(storage) ? [ITEMS] : [])); },
    seriesChanged() { announce(write(() => applySeries(storage) ? [LIST_KEYS.sermon] : [])); },
    ownerFirstName: owner => firstName(ownerName(owner)),
    isSharedId, localId, me, sync: syncNow
  };
}
