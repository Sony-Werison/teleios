// Regras de acesso do compartilhamento, contra a migração real em um PostgreSQL temporário.
const test = require('node:test'), assert = require('node:assert/strict');
const {startDatabase} = require('./support/sharing-db.cjs');

const ANA = '00000000-0000-4000-8000-00000000000a', BETO = '00000000-0000-4000-8000-00000000000b', CAIO = '00000000-0000-4000-8000-00000000000c', DUDA = '00000000-0000-4000-8000-00000000000d';
const db = startDatabase();
const skip = db ? false : 'PostgreSQL não está instalado';
if (db) {
  db.addUser(ANA, 'Ana@exemplo.com', 'Ana Lima'); db.addUser(BETO, 'beto@exemplo.com', 'Beto'); db.addUser(CAIO, 'caio@exemplo.com', 'Caio');
  db.addUser(DUDA, 'duda@exemplo.com', 'Duda', false);
  test.after(() => db.stop());
}
const share = (kind, item, email, role) => db.rpc(ANA, 'share_content', {p_kind: kind, p_item: item, p_title: item, p_email: email, p_role: role});
const save = (user, kind, record, value, {rev = 0, parents = [], deleted = false, owner = ANA} = {}) => db.rpc(user, 'save_shared_record', {p_owner: owner, p_kind: kind, p_record: record, p_parents: parents, p_value: deleted ? null : value, p_rev: rev, p_deleted: deleted, p_client: 't'});
const records = user => db.as(user, 'select kind, record_id from public.shared_records order by 1, 2').map(row => `${row.kind}:${row.record_id}`);
const accept = (user, row) => db.rpc(user, 'accept_share', {p_id: row.id});

test('só o item compartilhado aparece, e só depois de aceito', {skip}, () => {
  const invite = share('sermon', 's1', ' BETO@exemplo.com ', 'view');
  assert.equal(invite.invitee_email, 'beto@exemplo.com');
  assert.equal(invite.owner_name, 'Ana Lima');
  assert.equal(save(ANA, 'sermon', 's1', {title: 'Um'}).status, 'saved');
  assert.equal(save(ANA, 'sermon', 's2', {title: 'Dois'}).status, 'denied', 'o que não foi compartilhado nem entra na tabela');
  assert.deepEqual(records(BETO), []);
  assert.equal(accept(CAIO, invite), false, 'convite de outra pessoa');
  assert.equal(accept(BETO, invite), true);
  assert.deepEqual(records(BETO), ['sermon:s1']);
  assert.deepEqual(records(CAIO), []);
  assert.throws(() => db.as('', 'select * from public.shared_records'), /permission denied/);
});

test('visualizar não altera; colaborar altera; ninguém além do dono exclui', {skip}, () => {
  assert.equal(save(BETO, 'sermon', 's1', {title: 'x'}, {rev: 1}).status, 'denied');
  const [invite] = db.as(BETO, "select id from public.content_shares where item_id = 's1'");
  assert.equal(db.rpc(BETO, 'update_share', {p_id: invite.id, p_role: 'edit'}), false, 'quem recebe não muda a própria permissão');
  assert.equal(db.rpc(ANA, 'update_share', {p_id: invite.id, p_role: 'edit'}), true);
  assert.deepEqual(save(BETO, 'sermon', 's1', {title: 'Do Beto'}, {rev: 1}), {status: 'saved', rev: 2});
  const conflict = save(ANA, 'sermon', 's1', {title: 'Da Ana'}, {rev: 1});
  assert.equal(conflict.status, 'conflict'); assert.deepEqual(conflict.value, {title: 'Do Beto'});
  assert.equal(save(BETO, 'sermon', 's1', null, {rev: 2, deleted: true}).status, 'denied');
  assert.equal(save(BETO, 'sermon', 's9', {title: 'novo'}).status, 'denied', 'colaborador não cria sermões na conta do dono');
  assert.throws(() => db.psql(`begin; set local role authenticated; select set_config('request.jwt.sub','${BETO}',true); update public.shared_records set value='{}'; commit;`), /permission denied/);
  assert.throws(() => db.psql(`begin; set local role authenticated; select set_config('request.jwt.sub','${BETO}',true); insert into public.content_shares(owner_id,kind,invitee_email,invitee_id,status) values ('${ANA}','prayer','beto@exemplo.com','${BETO}','accepted'); commit;`), /permission denied/);
});

test('compartilhar tudo cobre o que for criado depois', {skip}, () => {
  accept(CAIO, share('plan', '', 'caio@exemplo.com', 'view'));
  save(ANA, 'plan', 'p1', {name: 'Antigo'}); save(ANA, 'plan', 'p2', {name: 'Novo'});
  assert.deepEqual(records(CAIO), ['plan:p1', 'plan:p2']);
  assert.deepEqual(records(BETO), ['sermon:s1']);
});

test('categoria de oração dá acesso aos motivos dela e só a eles', {skip}, () => {
  accept(BETO, share('prayer', 'c:familia', 'beto@exemplo.com', 'edit'));
  save(ANA, 'prayer', 'c:familia', {name: 'Família'});
  save(ANA, 'prayer', 'i:1', {title: 'Mãe'}, {parents: ['c:familia']});
  assert.equal(save(ANA, 'prayer', 'i:2', {title: 'Trabalho'}, {parents: ['c:trabalho']}).status, 'denied');
  assert.equal(save(BETO, 'prayer', 'i:3', {title: 'Irmã'}, {parents: ['c:familia']}).status, 'saved', 'colaborador cria dentro da categoria');
  assert.equal(save(BETO, 'prayer', 'i:4', {title: 'x'}, {parents: ['c:trabalho']}).status, 'denied');
  assert.equal(save(BETO, 'prayer', 'i:1', {title: 'Mãe'}, {rev: 1, parents: ['c:trabalho']}).status, 'denied', 'não leva para fora do que recebeu');
  assert.equal(save(BETO, 'prayer', 'c:outra', {name: 'x'}, {parents: ['c:familia']}).status, 'denied');
  assert.deepEqual(records(BETO).filter(id => id.startsWith('prayer')), ['prayer:c:familia', 'prayer:i:1', 'prayer:i:3']);
});

test('convite de um caderno não alcança outro', {skip}, () => {
  accept(BETO, share('notebook', 'romanos', 'beto@exemplo.com', 'edit'));
  assert.equal(save(BETO, 'notebook', 'romanos|ROM.1', {name: 'Romanos'}, {parents: ['romanos']}).status, 'saved');
  assert.equal(save(BETO, 'notebook', 'diario|ROM.1', {name: 'Diário'}, {parents: ['romanos']}).status, 'denied');
  assert.equal(save(BETO, 'notebook', 'diario|ROM.1', {name: 'Diário'}, {parents: ['diario']}).status, 'denied');
});

test('revogar corta o acesso e apaga a cópia; sair também', {skip}, () => {
  const [invite] = db.as(ANA, "select id from public.content_shares where item_id = 's1'");
  assert.equal(db.rpc(CAIO, 'remove_share', {p_id: invite.id}), false);
  assert.equal(db.rpc(ANA, 'remove_share', {p_id: invite.id}), true);
  assert.ok(!records(BETO).includes('sermon:s1'));
  assert.equal(db.psql("select count(*) from public.shared_records where kind = 'sermon'"), '0');
  const [mine] = db.as(CAIO, 'select id from public.content_shares');
  assert.equal(db.rpc(CAIO, 'remove_share', {p_id: mine.id}), true);
  assert.deepEqual(records(CAIO), []);
});

test('e-mail sem confirmação não recebe convites, e o próprio e-mail é recusado', {skip}, () => {
  const invite = share('book', 'b1', 'duda@exemplo.com', 'view');
  assert.deepEqual(db.as(DUDA, 'select id from public.content_shares'), []);
  assert.equal(accept(DUDA, invite), false);
  assert.throws(() => share('book', 'b1', 'ana@exemplo.com', 'view'), /próprio e-mail/);
  assert.throws(() => share('book', 'b1', 'sem-arroba', 'view'), /e-mail válido/);
  assert.throws(() => share('book', 'b1', 'x@y.com', 'dono'), /violates check/);
  assert.throws(() => db.rpc('', 'share_content', {p_kind: 'book', p_item: '', p_title: '', p_email: 'x@y.com', p_role: 'view'}), /permission denied/);
});

test('a migração pode ser aplicada de novo e entra no tempo real', {skip}, () => {
  db.psql(require('node:fs').readFileSync(require('node:path').join(__dirname, '../supabase/migrations/20261230000000_content_sharing.sql'), 'utf8'));
  assert.equal(db.psql("select string_agg(tablename, ',' order by tablename) from pg_publication_tables where pubname = 'supabase_realtime'"), 'content_shares,shared_records,user_app_state');
});
