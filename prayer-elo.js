// Traz categorias, pessoas, motivos e histórico de oração do aplicativo Elo.
import { createClient } from '@supabase/supabase-js';
import { dayKey } from './prayer.js';

// Endereço e chave pública do Elo, os mesmos que o site dele entrega ao navegador.
// Sem o login do dono da conta, essa chave não lê nenhum dado.
const ELO_URL = 'https://jzvzngexvgfxgrlbmdht.supabase.co';
const ELO_PUBLIC_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imp6dnpuZ2V4dmdmeGdybGJtZGh0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQyODE1NDMsImV4cCI6MjEwOTg1NzU0M30.g3YH46X1rWrBMLKlH4BcNzOfPdD-igOgnUOEsh0XDK8';
const PAGE = 1000;
const text = (value, limit) => String(value ?? '').trim().slice(0, limit);
const iso = value => Number.isFinite(Date.parse(value || '')) ? new Date(value).toISOString() : '';

/** Converte as tabelas do Elo (login ou arquivo de exportação) para o formato do Téleios. */
export function convertEloData(data) {
  if (!data || !Array.isArray(data.collections) || !Array.isArray(data.items)) throw new Error('Este arquivo não é uma exportação do Elo.');
  // O arquivo do Elo traz a conta inteira; aqui só entra o que é de oração e do próprio usuário.
  const own = row => row && typeof row === 'object' && row.id && !row.shared;
  const collections = data.collections.filter(row => own(row) && row.kind === 'prayer');
  const categories = collections.filter(row => !row.is_inbox && text(row.name, 100)).map(row => ({ id: String(row.id), name: text(row.name, 100), updatedAt: iso(row.updated_at) }));
  const categoryIds = new Set(categories.map(category => category.id));
  const rows = data.items.filter(row => own(row) && ['person', 'reason'].includes(row.kind) && text(row.title, 300));
  const people = new Map(rows.filter(row => row.kind === 'person').map(row => [row.id, row]));
  const items = rows.map(row => {
    const person = row.kind === 'reason' ? people.get(row.parent_id) : null;
    const category = String((person || row).collection_id || '');
    const resolved = row.kind === 'reason' && (row.resolved_at || row.completed);
    return {
      id: String(row.id), kind: row.kind, title: text(row.title, 300), notes: String(row.notes || ''),
      categoryId: categoryIds.has(category) ? category : '', personId: person ? String(person.id) : '',
      dueDate: /^\d{4}-\d{2}-\d{2}/.test(row.due_date || '') ? row.due_date.slice(0, 10) : '',
      starred: row.kind === 'reason' && Boolean(row.starred || Number(row.priority) === 3), emoji: text(row.emoji, 16),
      cycleDone: Boolean(row.cycle_done), prayedAt: iso(row.prayed_at), resolvedAt: resolved ? iso(row.resolved_at) || iso(row.updated_at) || new Date().toISOString() : '',
      position: Number(row.position) || 0, createdAt: iso(row.created_at), updatedAt: iso(row.updated_at), source: 'elo'
    };
  });
  const history = {};
  const events = (data.prayer_history || []).filter(own).sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')));
  const undo = { unpray: 'pray', reopen: 'resolve' };
  for (const row of events) {
    const day = dayKey(row.prayed_on || row.created_at), id = String(row.item_id || '');
    if (!day || !text(row.title_snapshot, 300)) continue;
    const month = history[day.slice(0, 7)] ||= [];
    if (undo[row.action]) {
      const index = month.findLastIndex(event => event.i === id && event.d === day && event.a === undo[row.action]);
      if (index >= 0) month.splice(index, 1);
    } else if (['pray', 'resolve'].includes(row.action)) {
      month.push({ d: day, a: row.action, i: id, t: text(row.title_snapshot, 300), ...(row.person_snapshot ? { p: text(row.person_snapshot, 300) } : {}) });
    }
  }
  for (const month of Object.keys(history)) if (!history[month].length) delete history[month];
  const settings = Array.isArray(data.settings) ? data.settings[0] : data.settings;
  return { categories, items, history, sessionSize: Math.min(50, Math.max(0, Number(settings?.prayer_session_size) || 0)) };
}

export function readEloFile(content) {
  let data;
  try { data = JSON.parse(content); } catch { throw new Error('Este arquivo não é uma exportação do Elo.'); }
  return convertEloData(data);
}

async function readAll(query) {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await query().order('id').range(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
}

/** Entra no Elo só para ler as orações; nem a senha nem a sessão ficam guardadas. */
export async function fetchFromElo(email, password) {
  const client = createClient(ELO_URL, ELO_PUBLIC_KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'teleios-elo-import' } });
  const login = await client.auth.signInWithPassword({ email, password });
  if (login.error) {
    if (login.error.code === 'invalid_credentials' || login.error.status === 400) throw new Error('E-mail ou senha do Elo incorretos.');
    throw new Error('Não foi possível entrar no Elo. Verifique a conexão e tente de novo.');
  }
  try {
    const [collections, items, prayer_history, settings] = await Promise.all([
      readAll(() => client.from('collections').select('*').eq('kind', 'prayer')),
      readAll(() => client.from('items').select('*').in('kind', ['person', 'reason'])),
      readAll(() => client.from('prayer_history').select('*')),
      readAll(() => client.from('settings').select('*'))
    ]);
    return convertEloData({ collections, items, prayer_history, settings });
  } catch {
    throw new Error('O Elo não respondeu como esperado. Tente de novo ou importe pelo arquivo.');
  } finally {
    await client.auth.signOut({ scope: 'local' }).catch(() => {});
  }
}
