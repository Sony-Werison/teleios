# Configurar o backend do Téleios

O app usa Supabase Auth com GitHub e sincroniza as chaves `canvas-biblico-*` do armazenamento local para `public.user_app_state`. Cada usuário só pode ler ou alterar as próprias linhas; o isolamento é aplicado por Row Level Security (RLS). O cliente do navegador aceita apenas uma chave publicável/`anon`; nunca configure `service_role` no app.

## 1. Vincular o projeto Supabase ao GitHub

1. Crie ou abra o projeto no Supabase.
2. No Dashboard, abra **Project Settings → Integrations → GitHub Integration**, autorize o GitHub e conecte `Sony-Werison/teleios`.
3. Defina o diretório de trabalho como `.` (a pasta `supabase/` está na raiz) e habilite a integração/branching desejada.
4. Aplique a migration `supabase/migrations/20261208000000_user_app_state.sql` no SQL Editor do Supabase ou via Supabase CLI (`supabase link` e `supabase db push`).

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
2. Confirme a migração dos dados locais para a nuvem ou o uso dos dados já existentes na nuvem.
3. Para apontar uma instalação a outro projeto, escolha **Configurar nuvem** e informe o Project URL e a chave publicável (ou a antiga chave `anon`).

URL e chave publicável são guardadas neste navegador para iniciar o cliente Supabase. A sessão é mantida pelo Supabase Auth; os dados do app são sincronizados por usuário. Ao sair da conta, os dados locais desse usuário são removidos do dispositivo; a cópia remota permanece na conta.

## Dados e segurança

- A tabela `user_app_state` tem chave primária `(user_id, storage_key)` e políticas RLS que comparam `user_id` com `auth.uid()` em todas as operações.
- Remoções locais são sincronizadas como valores nulos para que não reapareçam em outro dispositivo.
- Alterações recebidas de outro dispositivo são sincronizadas e o app avisa quando a página precisa ser recarregada para refletir mudanças que já estão em memória.
- Não há chave administrativa ou acesso service-role no cliente.
