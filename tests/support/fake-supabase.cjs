// Responde pelo Supabase usando o PostgreSQL temporário: REST, RPC e avisos em tempo real, por usuário.
const REF = 'jddepijzyaiufsaaazxn';
const CORS = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*'};
const TABLES = {user_app_state: "user_id::text || '|' || storage_key", content_shares: 'id::text', shared_records: 'id::text'};

function createBackend(db, base) {
  const sockets = new Set(), offline = new Set();
  const snapshot = () => Object.fromEntries(Object.entries(TABLES).map(([table, key]) => [table, new Map(JSON.parse(db.psql(`select coalesce(jsonb_agg(jsonb_build_array(${key}, md5(t::text))), '[]') from public.${table} t`)))]));
  let last = snapshot();
  function publish() {
    const next = snapshot();
    for (const [table, key] of Object.entries(TABLES)) {
      const changed = [...next[table]].filter(([id, hash]) => last[table].get(id) !== hash).map(([id]) => id), removed = [...last[table].keys()].filter(id => !next[table].has(id));
      for (const socket of sockets) for (const [topic, bindings] of socket.topics) {
        const ids = bindings.filter(item => item.table === table).map(item => item.id);
        if (!ids.length || offline.has(socket.user.id)) continue;
        const visible = changed.length ? db.as(socket.user.id, `select * from public.${table} where ${key} in (${changed.map(db.quote).join(',')})`) : [];
        const send = (type, record, old_record) => socket.ws.send(JSON.stringify([null, null, topic, 'postgres_changes', {ids, data: {schema: 'public', table, commit_timestamp: new Date().toISOString(), type, columns: Object.keys(record).map(name => ({name, type: name === 'value' && table === 'user_app_state' ? 'text' : 'json'})), record, old_record, errors: null}}]));
        for (const row of visible) if (table !== 'user_app_state' || row.user_id === socket.user.id) send(last[table].has(row.id) ? 'UPDATE' : 'INSERT', row, {});
        if (table !== 'user_app_state') for (const id of removed) send('DELETE', {}, {id});
      }
    }
    last = next;
  }
  const condition = (column, raw) => {
    if (raw.startsWith('not.')) return `not (${condition(column, raw.slice(4))})`;
    const [, operator, value] = /^(\w+)\.(.*)$/s.exec(raw);
    if (operator === 'like') return `${column}::text like ${db.quote(value)}`;
    if (operator === 'eq') return `${column}::text = ${db.quote(value)}`;
    if (operator === 'in') return `${column}::text in (${[...value.slice(1, -1).matchAll(/"((?:[^"\\]|\\.)*)"|([^,]+)/g)].map(match => db.quote((match[1] ?? match[2]).replace(/\\(.)/g, '$1'))).join(',')})`;
    throw new Error('Filtro não previsto: ' + raw);
  };
  function rest(user, request, url) {
    const [, , , table, fn] = url.pathname.split('/'), method = request.method();
    if (table === 'rpc') { const args = request.postDataJSON(); if (args.p_value !== undefined && args.p_value !== null) args.p_value = Object(args.p_value); const result = db.rpc(user.id, fn, args); publish(); return result; }
    if (!TABLES[table]) return [];
    const reserved = ['select', 'order', 'offset', 'limit'], params = url.searchParams;
    const where = [...params].filter(([name]) => !reserved.includes(name) && name !== 'on_conflict' && name !== 'columns').map(([name, value]) => condition(name, value)).join(' and ') || 'true';
    if (method === 'GET') {
      const order = (params.get('order') || '').split(',').filter(Boolean).map(item => item.split('.').slice(0, 2).join(' ')).join(', ');
      return db.as(user.id, `select ${params.get('select')} from public.${table} where ${where} ${order ? `order by ${order}` : ''} limit ${params.get('limit') || 1000} offset ${params.get('offset') || 0}`);
    }
    if (table !== 'user_app_state') throw new Error('permission denied');
    if (method === 'DELETE') { db.psql(`delete from public.user_app_state where user_id = ${db.quote(user.id)} and ${where}`); publish(); return []; }
    for (const row of [].concat(request.postDataJSON() || [])) db.psql(`insert into public.user_app_state values (${db.quote(user.id)}, ${db.quote(row.storage_key)}, ${db.quote(row.value)}, ${db.quote(row.updated_at)}) on conflict (user_id, storage_key) do update set value = excluded.value, updated_at = excluded.updated_at`);
    publish();
    return [];
  }
  return {
    seed: (user, key, value) => { db.psql(`insert into public.user_app_state values (${db.quote(user.id)}, ${db.quote(key)}, ${db.quote(JSON.stringify(value))})`); last = snapshot(); },
    setOffline: (user, value) => { if (value) offline.add(user.id); else offline.delete(user.id); },
    async connect(context, user) {
      const profile = {id: user.id, email: user.email, user_metadata: {full_name: user.name}};
      await context.routeWebSocket(/supabase\.co/, ws => {
        const socket = {ws, user, topics: new Map()};
        sockets.add(socket);
        ws.onClose(() => sockets.delete(socket));
        ws.onMessage(raw => {
          const [join, ref, topic, event, payload] = JSON.parse(raw), reply = response => ws.send(JSON.stringify([join, ref, topic, 'phx_reply', {status: 'ok', response}]));
          if (event === 'phx_join') { const bindings = (payload.config.postgres_changes || []).map((item, index) => ({...item, id: Number(`${sockets.size}${socket.topics.size}${index}`) + 1})); socket.topics.set(topic, bindings); reply({postgres_changes: bindings}); }
          else { if (event === 'phx_leave') socket.topics.delete(topic); reply({}); }
        });
      });
      await context.route('**/*', route => {
        const request = route.request(), url = new URL(request.url());
        if (url.href.startsWith(base)) return route.continue();
        if (!url.hostname.endsWith('supabase.co')) return route.abort();
        if (offline.has(user.id)) return route.abort();
        if (request.method() === 'OPTIONS') return route.fulfill({headers: CORS, body: ''});
        if (url.pathname.startsWith('/rest/v1/')) {
          try { return route.fulfill({headers: CORS, json: rest(user, request, url)}); } catch (error) { return route.fulfill({status: 400, headers: CORS, json: {code: 'P0001', message: error.message}}); }
        }
        if (url.pathname.includes('/auth/v1/user')) return route.fulfill({headers: CORS, json: profile});
        return route.abort();
      });
      await context.addInitScript(({ref, profile}) => {
        if (localStorage.getItem(`sb-${ref}-auth-token`)) return;
        const token = `${btoa('{"alg":"none"}')}.${btoa(JSON.stringify({sub: profile.id, exp: 4102444800}))}.test`;
        localStorage.setItem(`sb-${ref}-auth-token`, JSON.stringify({access_token: token, refresh_token: 'test', expires_at: 4102444800, expires_in: 999999, token_type: 'bearer', user: profile}));
      }, {ref: REF, profile});
    }
  };
}
module.exports = {createBackend};
