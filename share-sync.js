// Mantém iguais, entre as pessoas, os registros compartilhados. Funciona dos dois lados:
// o dono publica o que compartilhou; quem recebe vê os registros nas próprias telas.
import { isSharedId, mayHoldShared } from './cloud-codec.js';
import { same, merge3, cleanRecord } from './share-merge.js';
import { KINDS, NOTES, PAGES, isPageRecord, ITEMS, LIST_KEYS, collect, apply, applyPersonal, applySeries, settlePrayer, settleSeries, protect, covers, localId, parseLocalId, notebookKey, recordKey, kindOfKey } from './share-model.js';

const SHARES_KEY = 'teleios-shares-v1';
const DB_NAME = 'teleios-sharing-v1';
const PUSH_DELAY = 400;
const missingTable = error => ['PGRST205', 'PGRST202', '42P01', '42883'].includes(error?.code) || Number(error?.status) === 404;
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

export function createSharing({ storage = localStorage, store = createStore(), onChange = () => {}, onBlocked = () => {}, onApplied = () => {} } = {}) {
  const tab = Math.random().toString(36).slice(2) + Date.now().toString(36);
  let client = null, user = null, channel = null, broadcast = null, releaseLock = null, generation = 0;
  let leader = false, applying = false, pulled = false, available = null, pushTimer = 0, poll = 0, failures = 0, queue = Promise.resolve();
  let shares = (() => { try { return JSON.parse(storage.getItem(SHARES_KEY)) || []; } catch { return []; } })();
  const remote = new Map(), warned = new Set();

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

  const setBase = row => {
    const key = recordKey(row.owner_id, row.kind, row.record_id);
    const record = { key, owner: row.owner_id, kind: row.kind, recordId: row.record_id, rev: Number(row.rev), parents: row.parents || [], deleted: Boolean(row.deleted), value: row.deleted ? null : cleanRecord(row.value) };
    remote.set(key, record);
    void store.put(record);
    return record;
  };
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
        const news = rows.filter(row => row.kind === kind && Number(row.rev) > (remote.get(recordKey(row.owner_id, kind, row.record_id))?.rev || 0));
        if (!news.length) continue;
        const local = localEntries(kind), changes = [];
        for (const row of news) {
          const key = recordKey(row.owner_id, kind, row.record_id), previous = remote.get(key), mine = local.get(key), own = row.owner_id === user.id;
          const base = setBase(row), target = { owner: own ? '' : row.owner_id, recordId: row.record_id, passageId: previous?.value?.passageId || mine?.value?.passageId };
          if (base.deleted) { if (!own) changes.push({ ...target, value: null }); continue; }
          if (!mine) {
            // Excluído aqui pelo dono: o envio seguinte leva a exclusão.
            if (own && (previous?.value || row.updated_by === user.id)) { again = true; continue; }
            changes.push({ ...target, value: base.value });
            continue;
          }
          const editable = own || roleOf(row.owner_id, kind, row.record_id, base.parents) === 'edit';
          const value = editable ? merge3(previous?.value ?? undefined, mine.value, base.value) : base.value;
          if (!same(value, base.value)) again = true;
          if (!same(value, mine.value) || !own) changes.push({ ...target, value });
        }
        touched.push(...apply(storage, kind, changes, nameFor));
      }
      return touched;
    });
    announce(keys);
    if (again) schedulePush();
  }

  const COLUMNS = 'owner_id,kind,record_id,parents,value,deleted,rev,updated_by,client';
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
      if (Number(row.rev) <= (remote.get(key)?.rev || 0)) continue;
      const group = `${row.owner_id}|${row.kind}`;
      wanted.set(group, [...(wanted.get(group) || []), row]);
    }
    for (const rows of wanted.values()) for (let at = 0; at < rows.length; at += 40) {
      const part = rows.slice(at, at + 40);
      receive(check(await client.from('shared_records').select(COLUMNS).eq('owner_id', part[0].owner_id).eq('kind', part[0].kind).in('record_id', part.map(row => row.record_id))) || []);
    }
    for (const key of [...remote.keys()]) if (!present.has(key)) dropBase(key);
    restoreAndSweep();
    pulled = true;
  }

  const hasSharedLocally = () => [NOTES, PAGES, ITEMS, ...Object.values(LIST_KEYS)].some(key => String(storage.getItem(key) || '').includes('"s~'));

  // Repõe o que sumiu deste navegador e retira o que deixou de ser compartilhado.
  function restoreAndSweep() {
    announce(write(() => KINDS.flatMap(kind => {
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
      return apply(storage, kind, changes, nameFor);
    })));
  }

  async function push() {
    if (!pulled || !user || !shares.length) return;
    if (incoming().some(share => share.kind === 'prayer')) write(() => settlePrayer(storage, (owner, parents) => roleOf(owner, 'prayer', '', parents) === 'edit'));
    if (incoming().some(share => share.kind === 'sermon')) write(() => settleSeries(storage));
    const mine = outgoing(), kinds = new Set([...mine, ...incoming().filter(share => share.role === 'edit')].map(share => share.kind));
    for (const kind of kinds) {
      const local = localEntries(kind);
      for (const [key, entry] of local) {
        const base = remote.get(key), own = entry.owner === user.id;
        if (own ? !mine.some(share => covers(share, kind, entry.recordId, entry.parents)) && !(base && !base.deleted) : roleOf(entry.owner, kind, entry.recordId, base?.parents || entry.parents) !== 'edit') continue;
        if (base && !base.deleted && same(base.value, entry.value) && same(base.parents, entry.parents)) continue;
        await save(key, kind, entry);
      }
      // Sem a chave local não há como saber o que foi excluído.
      const loaded = kind === 'notebook' ? NOTES : kind === 'prayer' ? ITEMS : LIST_KEYS[kind];
      if (storage.getItem(loaded) === null) continue;
      for (const base of [...remote.values()]) {
        if (base.kind === kind && base.owner === user.id && !base.deleted && !local.has(base.key) && !(kind === 'notebook' && isPageRecord(base.recordId) && storage.getItem(PAGES) === null)) await save(base.key, kind, { owner: user.id, recordId: base.recordId, parents: base.parents, value: null });
      }
    }
  }

  async function save(key, kind, entry) {
    for (let attempt = 0; attempt < 6; attempt++) {
      const base = remote.get(key);
      const result = check(await client.rpc('save_shared_record', { p_owner: entry.owner, p_kind: kind, p_record: entry.recordId, p_parents: entry.parents, p_value: entry.value, p_rev: base?.rev || 0, p_deleted: !entry.value, p_client: tab }));
      const row = { owner_id: entry.owner, kind, record_id: entry.recordId };
      if (result.status === 'saved') { setBase({ ...row, rev: result.rev, parents: entry.parents, value: entry.value, deleted: !entry.value }); return; }
      if (result.status === 'too_large') { if (!warned.has(key)) { warned.add(key); onBlocked('Este item é grande demais para compartilhar.'); } return; }
      if (result.status !== 'conflict') { await loadShares(); return; }
      const incomingRow = { ...row, rev: result.rev, value: result.value, deleted: result.deleted, parents: result.parents, updated_by: 'other' };
      if (!entry.value) { setBase(incomingRow); continue; } // o dono excluiu: a exclusão vale sobre a última versão
      if (result.deleted && entry.owner === user.id) { setBase(incomingRow); continue; } // o dono recuperou o item da lixeira
      if (Number(result.rev) <= (base?.rev || 0)) return;
      receive([incomingRow]);
      const next = localEntries(kind).get(key), current = remote.get(key);
      if (!next || !current || current.deleted || same(current.value, next.value) && same(current.parents, next.parents)) return;
      entry = next;
    }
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
        void enqueue(async () => {
          // Registros grandes chegam sem o conteúdo.
          const full = row.deleted || row.value ? [row] : check(await client.from('shared_records').select(COLUMNS).eq('owner_id', row.owner_id).eq('kind', row.kind).eq('record_id', row.record_id)) || [];
          if (full[0] && full[0].owner_id !== user.id && !roleOf(full[0].owner_id, full[0].kind, full[0].record_id, full[0].parents)) await loadShares();
          receive(full);
        });
      })
      .subscribe(status => { if (status === 'SUBSCRIBED') refresh(); });
  }
  const onVisible = () => { if (document.visibilityState === 'visible' && leader && failures < 8) void enqueue(async () => { await pull(); await push(); }); else if (document.visibilityState === 'hidden' && leader && pushTimer) { clearTimeout(pushTimer); void enqueue(push); } };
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
    clearTimeout(pushTimer); clearInterval(poll);
    if (channel) void client?.removeChannel(channel);
    broadcast?.close(); releaseLock?.();
    window.removeEventListener('online', onOnline);
    window.removeEventListener('storage', onStorage);
    document.removeEventListener('visibilitychange', onVisible);
    channel = broadcast = releaseLock = client = user = null; remote.clear(); queue = Promise.resolve();
  }
  async function clear() { stop(); shares = []; storage.removeItem(SHARES_KEY); await store.clear(); }

  const call = async (name, args) => {
    if (!client) throw new Error('Entre na sua conta para compartilhar.');
    const { data, error } = await client.rpc(name, args);
    if (error) {
      if (missingTable(error)) { available = false; throw new Error('O compartilhamento ainda não foi ativado no servidor.'); }
      throw new Error(error.message || 'Não foi possível concluir agora. Tente de novo.');
    }
    await loadShares();
    if (leader) await enqueue(async () => { await pull(); await push(); });
    return data;
  };

  return {
    start, stop, clear, guard, changed, info,
    outgoing, incoming, pending, available: () => available, signedIn: () => Boolean(client),
    canEdit: (kind, id, parents) => { const found = info(kind, id, parents); return !found || found.canEdit; },
    /** Convites que dão acesso a um item meu, incluindo os que cobrem o módulo inteiro. */
    sharesFor: (kind, itemId, parents = []) => outgoing().filter(share => covers(share, kind, itemId, parents)),
    invite: ({ kind, itemId = '', title = '', email, role }) => call('share_content', { p_kind: kind, p_item: itemId, p_title: title, p_email: email, p_role: role }),
    setRole: (id, role) => call('update_share', { p_id: id, p_role: role }),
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
    isSharedId, localId, me, sync: () => enqueue(async () => { await pull(); await push(); })
  };
}
