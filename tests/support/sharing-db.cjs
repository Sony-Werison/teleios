// Sobe um PostgreSQL temporário com o mínimo do Supabase para testar a migração de verdade.
const {execFileSync, spawnSync} = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

const MIGRATIONS = path.join(__dirname, '../../supabase/migrations');
const STUB = `
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key, email text unique, email_confirmed_at timestamptz default now(), raw_user_meta_data jsonb not null default '{}');
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.sub', true), '')::uuid $$;
grant usage on schema auth, public to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;
create publication supabase_realtime;`;

function findBin() {
  const root = '/usr/lib/postgresql';
  if (process.env.PG_BIN) return process.env.PG_BIN;
  if (!fs.existsSync(root)) return '';
  const version = fs.readdirSync(root).sort((a, b) => b - a)[0];
  return version ? path.join(root, version, 'bin') : '';
}

/** Devolve null quando não há PostgreSQL nesta máquina. */
function startDatabase() {
  const bin = findBin();
  if (!bin) return null;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'teleios-pg-')), port = String(20000 + Math.floor(Math.random() * 20000));
  const root = process.getuid?.() === 0, user = root ? 'postgres' : os.userInfo().username;
  if (root) execFileSync('chown', ['postgres', dir]);
  const run = (command, args, options = {}) => root ? execFileSync('runuser', ['-u', 'postgres', '--', command, ...args], {cwd: '/', ...options}) : execFileSync(command, args, options);
  run(path.join(bin, 'initdb'), ['-D', path.join(dir, 'data'), '-A', 'trust', '-U', 'postgres', '-E', 'UTF8', '--locale=C.UTF-8'], {stdio: 'ignore'});
  run(path.join(bin, 'pg_ctl'), ['-D', path.join(dir, 'data'), '-w', '-o', `-p ${port} -k ${dir} -c listen_addresses='' -c fsync=off`, '-l', path.join(dir, 'log'), 'start'], {stdio: 'ignore'});
  const psql = sql => {
    const result = spawnSync(path.join(bin, 'psql'), ['-h', dir, '-p', port, '-U', 'postgres', '-d', 'postgres', '-qAt', '-v', 'ON_ERROR_STOP=1'], {input: sql, encoding: 'utf8', maxBuffer: 1 << 28});
    if (result.status) throw Object.assign(new Error((/ERROR:\s+(.*)/.exec(result.stderr) || [, result.stderr])[1]), {stderr: result.stderr});
    return result.stdout.trim();
  };
  psql(STUB);
  for (const file of ['20261208000000_user_app_state.sql', '20261230000000_content_sharing.sql', '20261231000000_shared_history.sql']) psql(fs.readFileSync(path.join(MIGRATIONS, file), 'utf8'));
  const quote = value => value === null || value === undefined ? 'null' : Array.isArray(value) ? `array[${value.map(quote).join(',')}]::text[]` : typeof value === 'object' ? `${quote(JSON.stringify(value))}::jsonb` : typeof value === 'boolean' || typeof value === 'number' ? String(value) : `'${String(value).replace(/'/g, "''")}'`;
  /** Executa como um usuário conectado (ou anônimo, sem id) e devolve as linhas. */
  const as = (id, select) => { const out = psql(`begin; set local role ${id ? 'authenticated' : 'anon'}; select set_config('request.jwt.sub', ${quote(id || '')}, true) \\g /dev/null\n select coalesce(jsonb_agg(to_jsonb(q)), '[]') from (${select}) q; commit;`); return JSON.parse(out || '[]'); };
  const rpc = (id, name, args) => as(id, `select public.${name}(${Object.entries(args).map(([key, value]) => `${key} => ${quote(value)}`).join(', ')}) as result`)[0].result;
  return {
    psql, as, rpc, quote,
    addUser: (id, email, name = '', confirmed = true) => psql(`insert into auth.users values (${quote(id)}, ${quote(email)}, ${confirmed ? 'now()' : 'null'}, ${quote({full_name: name})})`),
    stop: () => { try { run(path.join(bin, 'pg_ctl'), ['-D', path.join(dir, 'data'), '-m', 'immediate', 'stop'], {stdio: 'ignore'}); } catch {} fs.rmSync(dir, {recursive: true, force: true}); }
  };
}
module.exports = {startDatabase};
