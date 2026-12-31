# Configurar o backend do Téleios

O app usa Supabase Auth com GitHub e sincroniza as chaves `canvas-biblico-*` do armazenamento local para `public.user_app_state`. Cada usuário só pode ler ou alterar as próprias linhas; o isolamento é aplicado por Row Level Security (RLS). O cliente do navegador aceita apenas uma chave publicável/`anon`; nunca configure `service_role` no app.

## 1. Vincular o projeto Supabase ao GitHub

1. Crie ou abra o projeto no Supabase.
2. No Dashboard, abra **Project Settings → Integrations → GitHub Integration**, autorize o GitHub e conecte `Sony-Werison/teleios`.
3. Defina o diretório de trabalho como `.` (a pasta `supabase/` está na raiz) e habilite a integração/branching desejada.
4. Aplique as migrations `supabase/migrations/20261208000000_user_app_state.sql`, `supabase/migrations/20261210000000_private_bible_library.sql` e `supabase/migrations/20261217000000_shared_structure_profiles.sql` no SQL Editor do Supabase ou via Supabase CLI (`supabase link` e `supabase db push`). A última cria o catálogo compartilhado de perfis de fluxo exegético com leitura pública e escrita restrita ao autor.

O workflow existente publica o app pelo GitHub Pages quando há push em `main`. A integração do repositório no Supabase é separada desse deploy do site.

## 2. Ativar entrada com GitHub

1. No Supabase, abra **Authentication → Sign In / Providers → GitHub** e copie a URL de callback exibida para o projeto (`https://<project-ref>.supabase.co/auth/v1/callback`).
2. Crie uma OAuth App em **GitHub → Settings → Developer settings → OAuth Apps**. Use a URL do GitHub Pages como Homepage e a callback do Supabase como Authorization callback URL.
3. Copie o Client ID e gere um Client Secret. Cadastre os dois no provider GitHub do Supabase e habilite o provider.
4. Configure o Site URL para `https://sony-werison.github.io/teleios/` e confirme a allow list de redirects para `https://sony-werison.github.io/teleios/`, `https://teleios-sony-werisons-projects.vercel.app/` e `http://localhost:3000/`. Mantenha também os endereços antigos durante a transição.

O Client Secret do GitHub fica somente no Supabase. Não o adicione ao repositório, ao `index.html` ou ao bundle do navegador.

## 3. Ativar entrada com Google

1. No Google Cloud Console, crie um cliente OAuth do tipo **Aplicativo da Web** e configure a tela de consentimento.
2. Cadastre como URI de redirecionamento autorizado a URL de callback exibida em **Supabase → Authentication → Sign In / Providers → Google** (`https://<project-ref>.supabase.co/auth/v1/callback`).
3. No Supabase, habilite **Google** e informe o Client ID e o Client Secret do cliente OAuth. Mantenha o segredo somente no Supabase.
4. Em **Authentication → URL Configuration**, mantenha as URLs `https://sony-werison.github.io/teleios/`, `http://localhost:3000/` e `https://teleios-sony-werisons-projects.vercel.app/` na lista de redirecionamentos permitidos. Mantenha também os endereços antigos durante a transição.

## 4. Conectar o app

1. O app publicado já inclui o Project URL e a chave publicável deste projeto Supabase; escolha **Entrar** e depois Google ou GitHub.
2. Ao entrar, o app carrega automaticamente os dados da nuvem, sem confirmação. A conta é a fonte principal, mesmo quando vazia; dados antigos exclusivos do navegador não são enviados durante a entrada. As edições feitas após a sincronização continuam sendo salvas na nuvem.
3. Para apontar uma instalação a outro projeto, escolha **Configurar nuvem** e informe o Project URL e a chave publicável (ou a antiga chave `anon`).

URL e chave publicável são guardadas neste navegador para iniciar o cliente Supabase. A sessão é mantida pelo Supabase Auth; os dados do app são sincronizados por usuário. Ao sair da conta, os dados locais desse usuário são removidos do dispositivo; a cópia remota permanece na conta.

## 5. Ativar o compartilhamento

Aplique `supabase/migrations/20261230000000_content_sharing.sql` no SQL Editor. Ela só acrescenta tabelas e funções, não altera `user_app_state` e pode ser executada de novo. Enquanto não for aplicada, o app funciona normalmente e a janela de compartilhar avisa que o recurso não foi ativado.

Depois, aplique `supabase/migrations/20261231000000_shared_history.sql` para ativar o histórico de alterações. Ela também só acrescenta e pode ser executada de novo. O histórico começa a contar nesse momento.

- `shared_history` registra quem gravou cada mudança. Quem escreve é o próprio banco, a partir da conta que gravou; o app não consegue mudar nem apagar uma entrada. O dono lê tudo; quem recebeu lê o que aconteceu depois do convite e dentro do que ele alcança. São guardadas 100 entradas por item, que continuam com o dono quando o acesso é revogado.
- `content_shares` guarda os convites e `shared_records`, uma cópia apenas do que foi compartilhado. As contas continuam sem acesso às linhas de `user_app_state` umas das outras.
- As tabelas só permitem leitura, limitada por RLS a quem participa. Toda escrita passa por funções que conferem o papel de quem chama.
- O convite só aparece para uma conta com o e-mail confirmado. Ao revogar o último acesso, a cópia é apagada.

## Dados e segurança

### Sincronização econômica (formato v2)

- A tabela existente e suas políticas RLS continuam sendo usadas; não é necessária outra migration SQL.
- Sermões, capítulos anotados, perfis de estrutura e caches de leitores são separados em registros `canvas-biblico-cloud-record-v2:*`. A chave original guarda um índice pequeno para reconstruir o conjunto no navegador.
- Dados no formato anterior continuam legíveis. A conversão ocorre na próxima alteração daquela coleção; nenhuma biblioteca é importada do dispositivo durante a entrada.
- Apenas registros alterados são enviados, com agrupamento de alterações por 1,2 segundo. Valores idênticos não geram gravações.
- Ao recarregar a aba, o app consulta chaves e revisões e baixa apenas os valores diferentes do cache de nuvem da sessão. Sem cache, faz uma leitura completa paginada. O cache é separado por projeto e usuário e removido ao sair da conta.
- Tema, zoom, ajustes do púlpito, sermão ativo e seleções temporárias não geram novas gravações na nuvem. As notas dos leitores continuam sincronizadas.
- Erros temporários usam espera progressiva de 2 a 60 segundos e param após seis falhas. Erros permanentes não são repetidos automaticamente. Os dados pendentes são mantidos em memória; tentar sincronizar novamente primeiro procura salvá-los, sem substituí-los pelos remotos.
- Abas da mesma conta e origem compartilham uma assinatura Realtime quando Web Locks e BroadcastChannel estão disponíveis. Outras origens, dispositivos ou navegadores sem suporte mantêm assinaturas independentes.
- Ao publicar esta versão, atualize as abas e instalações que editam a mesma conta: versões anteriores do app não entendem os índices v2. Não abra uma versão antiga para editar dados já convertidos.

Essas medidas reduzem o consumo futuro; não descontam tráfego já registrado nas cotas do Supabase.

- A tabela `user_app_state` tem chave primária `(user_id, storage_key)` e políticas RLS que comparam `user_id` com `auth.uid()` em todas as operações.
- Remoções locais são sincronizadas como valores nulos para que não reapareçam em outro dispositivo.
- Alterações recebidas de outro dispositivo são sincronizadas e o app avisa quando a página precisa ser recarregada para refletir mudanças que já estão em memória.
- Não há chave administrativa ou acesso service-role no cliente.

## Sincronização privada de Bíblias

A lista de versões bíblicas escolhidas é sincronizada como um pequeno valor de estado da conta. Os textos das edições são baixados diretamente do repositório para o IndexedDB de cada dispositivo; o app não os envia ao Supabase Storage.
