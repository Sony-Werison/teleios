// Backup dos dados do usuário. A restauração só acrescenta: nunca apaga nem
// troca um item por uma versão mais antiga.
import { isCloudKey, isShardKey, stripShared } from './cloud-codec.js';

export const BACKUP_FORMAT = 'teleios-backup';
const SERMONS = 'canvas-biblico-sermon-library-v1';
const TRASH = 'canvas-biblico-sermon-trash-v1';
const isPlain = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const parse = raw => { try { return JSON.parse(raw); } catch { return undefined; } };
const time = item => Date.parse(item?.updatedAt || item?.createdAt || '') || 0;
const hasIds = list => Array.isArray(list) && list.every(item => isPlain(item) && item.id);
const backupKey = key => isCloudKey(key) && !isShardKey(key);

export function createBackup(storage, now = new Date()) {
  const data = {};
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index);
    if (backupKey(key)) data[key] = stripShared(key, storage.getItem(key)); // o que é de outra pessoa não entra
  }
  return { format: BACKUP_FORMAT, version: 1, createdAt: now.toISOString(), data };
}

export function mergeBackupValue(currentRaw, incomingRaw) {
  if (currentRaw === null || currentRaw === undefined) return incomingRaw;
  const current = parse(currentRaw), incoming = parse(incomingRaw);
  if (hasIds(current) && hasIds(incoming)) {
    const merged = new Map(current.map(item => [item.id, item]));
    for (const item of incoming) {
      const existing = merged.get(item.id);
      if (!existing || time(item) > time(existing)) merged.set(item.id, item);
    }
    return JSON.stringify([...merged.values()]);
  }
  if (Array.isArray(current) && Array.isArray(incoming) && [...current, ...incoming].every(item => typeof item === 'string')) {
    return JSON.stringify([...new Set([...current, ...incoming])]);
  }
  if (isPlain(current) && isPlain(incoming)) {
    const merged = { ...incoming, ...current };
    // Coleções aninhadas: capítulos anotados (cache) e estruturas (profiles).
    if (isPlain(current.cache) && isPlain(incoming.cache)) merged.cache = { ...incoming.cache, ...current.cache };
    if (hasIds(current.profiles) && hasIds(incoming.profiles)) merged.profiles = parse(mergeBackupValue(JSON.stringify(current.profiles), JSON.stringify(incoming.profiles)));
    return JSON.stringify(merged);
  }
  return currentRaw;
}

export function readBackup(text) {
  const backup = parse(text);
  if (backup?.format !== BACKUP_FORMAT || backup.version !== 1 || !isPlain(backup.data)) {
    throw new Error('Este arquivo não é um backup do Téleios.');
  }
  const entries = Object.entries(backup.data).filter(([key, value]) => backupKey(key) && typeof value === 'string');
  if (!entries.length) throw new Error('O backup está vazio.');
  const sermons = entries.find(([key]) => key === SERMONS);
  if (sermons && !hasIds(parse(sermons[1]))) throw new Error('A lista de sermões do backup está danificada.');
  return { createdAt: backup.createdAt || '', entries, prayerInk: backup.prayerInk };
}

export function planRestore(storage, entries) {
  const next = new Map();
  for (const [key, value] of entries) {
    const current = storage.getItem(key), merged = mergeBackupValue(current, value);
    if (merged !== current) next.set(key, merged);
  }
  // Um sermão restaurado não pode continuar também na lixeira.
  const read = key => parse(next.get(key) ?? storage.getItem(key) ?? '[]') || [];
  const library = new Set(read(SERMONS).map(item => item.id)), trash = read(TRASH);
  const kept = trash.filter(item => !library.has(item.id));
  if (kept.length !== trash.length) next.set(TRASH, JSON.stringify(kept));
  return next;
}
