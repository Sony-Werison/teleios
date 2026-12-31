# Téleios

Repositório: [Sony-Werison/teleios](https://github.com/Sony-Werison/teleios). App publicado: [teleios-sony-werisons-projects.vercel.app](https://teleios-sony-werisons-projects.vercel.app/).

Editor independente que funciona no navegador, sem Obsidian, Excalidraw ou servidor de aplicação. Cole um texto, organize as palavras por arrasto, selecione várias com Shift e aplique cores e realces. Adicione notas e alterne entre as posições originais e as organizadas.

A barra lateral organiza as ferramentas nas abas Texto, Realces, Setas, Anotações, Verso e Layout. O quadro mostra os limites de cada slide 16:9; linhas de texto adicionadas ou reorganizadas são ajustadas para não atravessar esses limites.

Use Ctrl+Z para desfazer alterações do quadro e Ctrl+Shift+Z ou Ctrl+Y para refazê-las. Na aba Layout, selecione uma palavra e use **Dividir antes da palavra** para iniciar outro trecho na exportação; a divisão fica salva no projeto. Se um trecho ultrapassar um slide, a divisão automática continua em funcionamento.

**Salvar projeto** baixa um arquivo `.json`; use **Abrir projeto** para continuar editando em outro momento ou dispositivo. Arquivos `.canvasbiblico` criados anteriormente também podem ser abertos. O navegador guarda automaticamente uma cópia local, que pode ser apagada ao limpar os dados do navegador. Mantenha um arquivo salvo como cópia de segurança.

**Exportar PowerPoint** divide o texto longo em trechos, criando para cada trecho um slide com as posições originais e outro com o quadro organizado. Esta versão ainda não implementa todos os recursos do plugin original e não importa arquivos de desenhos do Excalidraw.

**Imagem da tela inicial:** nos créditos, a referência abre a passagem da cena no leitor e **Ver imagem** (o olho, no celular) oculta os elementos e mostra só a arte. Um toque na imagem, **Voltar** ou Esc trazem a tela de volta.

**Atalhos da tela inicial:** começam vazios; cada pessoa adiciona até 8 cartões e os organiza em **Personalizar**. Os automáticos seguem uma condição (próxima pregação, última passagem aberta, planos em andamento) e agrupam de 1 a 10 itens, à escolha da pessoa (as próximas pregações aparecem todas); os manuais abrem um item específico. O de oração mostra se a pessoa já orou hoje e há quantos dias seguidos.

**Busca rápida:** Ctrl+K abre a busca por sermões, cadernos, planos, livros, telas e referências (ex.: `Jo 3:16`). Também procura no que você digitou nos cadernos, nas notas livres e nos livros da Estante, mostra o trecho e abre na anotação. Texto manuscrito não entra na busca. A tecla `?` mostra os atalhos.

**Markdown ao digitar:** `# `, `- `, `1. `, `> `, `**negrito**`, `*itálico*`, `~~tachado~~`, `==realce==`, crases e `---` viram formatação na hora no esboço, nas anotações da Bíblia, na Estante e na oração. No esboço, o resultado é guardado em HTML. Nos demais, o texto guardado é o próprio markdown: um `<textarea data-markdown>` continua sendo a fonte do valor e `markdown-field.js` mostra uma folha editável no lugar dele (nos testes, `[campo] + .md-surface`). Para listas, buscas e trechos, use `plainMarkdown`.

**Tabelas:** `| a | b |`, Enter, `| --- | --- |`, Enter montam uma tabela em qualquer desses editores e nas notas dos cadernos; o botão da barra e uma planilha colada também. Tab passa de célula e cria linha no fim. Nos campos de markdown a tabela é guardada em markdown; no esboço e nas notas, em HTML (`markdown-table.js`).

**Texto justificado:** no esboço e nas notas dos cadernos vale por parágrafo. Nos outros campos digitados é uma preferência do aparelho (`text-size.js`), que não altera o texto guardado.

**Backup:** em Configurações, **Salvar backup** baixa um arquivo com sermões, cadernos, planos e livros. **Restaurar** só acrescenta ou atualiza itens, nunca apaga. As versões da Bíblia não entram no arquivo.

**Destaque ao abrir um texto:** quem chega à Bíblia por uma busca, pela imagem da tela inicial, por uma referência ou por uma nota vê o trecho no meio da tela com um realce leve, que some em 4,5 segundos (`revealVerses` em `src.js`). Nada fica selecionado nem é gravado.

## Letras e tamanho do texto

A letra do app é a **Atkinson Hyperlegible Next**, em `--font-sans` e `--font-reading` (`style.css`). O texto grego usa Gentium Plus (`--font-greek`), o hebraico usa Noto Serif Hebrew (`--font-hebrew`), e a Noto Sans cobre o grego no meio de uma frase e as letras de transliteração que faltam na Atkinson, como ḥ e ʾ. A Lora fica nos títulos. O diagrama continua em Arial e o mapa mental em Poppins, porque as medidas salvas e o PowerPoint dependem delas. Todas ficam em `assets/fonts` e funcionam sem internet.

A barra de zoom do rodapé, igual à da Bíblia, muda o tamanho do texto nos painéis laterais, nas perguntas do sermão e nos campos de anotação de cadernos, livros e oração. O valor é um só, também aparece em Configurações e vale por aparelho (`teleios-text-size`). Em um painel novo, chame `addTextSize(painel)` de `text-size.js`: o que não for `<header>` acompanha o tamanho. Folhas manuscritas ficam de fora, porque o traço depende da escala.

## Abas

No computador e no tablet, a janela tem abas (`tabs.js` e `tabs.css`); no celular o app continua com uma tela só. **Configurações > Abas** desliga.

- **Abrir:** o **+** da tira, `Ctrl` + clique ou o botão do meio em um item, ou o menu do botão direito (nova aba, à direita, abaixo, outra janela).
- **Dividir:** arraste a aba para uma beirada da tela; a linha entre as áreas muda o tamanho.
- **Empilhar:** no menu **∨** da tira. As abas viram folhas que deslizam, com o título na lombada.
- **Outra janela:** arraste a aba para fora ou use o menu dela.
- **Atalhos:** `Alt+T` nova, `Alt+W` fechar, `Alt+Shift+T` reabrir, `Ctrl+Tab` próxima, `Alt+1` a `Alt+9`, `Alt+\` dividir. No aplicativo do Windows, `Ctrl` também vale.

Cada aba é o app inteiro em um iframe da mesma origem, com histórico e sessão próprios. O script do início de `index.html` escolhe entre a moldura e o app; `tabs-pane.js` é o lado do app. O que uma aba grava chega às outras pelo evento `storage`, e `cloud-storage.js` deixa uma aba por vez falar com a conta.

## Celular deitado

O celular deitado usa o mesmo desenho do celular em pé: uma barra no alto e, na Bíblia, outra embaixo. Por isso, toda regra de celular no `style.css` com `max-width` de 640 a 900px leva também a condição do aparelho deitado (menos a tela de login, que tem desenho próprio): `@media (max-width: 640px), (max-width: 960px) and (max-height: 500px)`. O que muda só deitado (linhas únicas de busca e filtros, espaço do recorte da câmera) fica no bloco **Celular deitado**, no fim do arquivo. O teste é `tests/landscape-phone-flow.cjs`.

## Primeira visita a cada módulo

Na primeira vez em cada módulo (e no editor), uma janela curta diz para que ele serve e por onde começar. **Conta > Como funciona** mostra de novo. Os textos ficam em `module-intro.js`, e o que já foi visto acompanha a conta (`canvas-biblico-module-intros-v1`). A explicação espera qualquer janela aberta fechar; o que abre janela ao entrar em um módulo deve passar por `moduleIntro.after(tela, função)`. Os testes usam `tests/support/browser.cjs`, que desliga essas janelas.

## Séries e aulas

A biblioteca reúne **sermões** e **aulas**. Cada tipo tem sua aba. A aula tem Bíblia, Diagrama, Esboço e Apresentação; o fluxo exegético fica só nos sermões. O menu de cada item converte um tipo no outro sem apagar conteúdo.

Em **Séries**, cada série é uma pasta e pode ter subpastas. Arraste para mudar a ordem ou para guardar em outra pasta, ou use **Sequência**. O que você cria com uma pasta aberta nasce dentro dela. Excluir uma pasta não exclui o que está nela. Os dados ficam em `canvas-biblico-sermon-series-v1` (nome e `parentId`, a pasta de fora; a ordem da lista é a ordem das pastas) e nos campos `kind`, `seriesId` e `seriesOrder` de cada registro da biblioteca.

## Histórico de pregações

O menu de cada sermão ou aula e o marcador de lugar ao lado da data, no sermão aberto, abrem o **Histórico**: cada registro tem igreja ou local, data e observações. Ao escolher um lugar onde o sermão já foi pregado, o app avisa e mostra as datas; acentos, maiúsculas e pontuação não contam na comparação. Trocar a data de uma pregação já feita por uma nova guarda a anterior no histórico.

A pregação principal (a próxima marcada ou, sem nenhuma, a última feita) continua em `form_dataPregacao` e `form_locais`, com as observações em `preachingNotes`; as demais ficam em `data.preachings`. Quem recebe o sermão compartilhado vê o histórico; cópias começam sem ele.

## Busca de livros

**Estante > Adicionar livro** consulta Google Books, Apple Books e Open Library (e BrasilAPI para ISBN). Na Vercel, a consulta passa pelas funções em `api/`, que usam o mesmo código do `server.mjs`; no GitHub Pages, que não tem servidor e é o endereço dos apps de Windows e Android, a busca chama as funções de `teleios-bible.vercel.app`. Só o servidor lê o número de páginas na loja da Apple; se ele não responder, o navegador consulta os catálogos direto, sem esse dado. O Google Books recusa consultas sem chave: para incluí-lo, crie a variável `GOOGLE_BOOKS_API_KEY` no projeto da Vercel. Sem ela, os outros catálogos respondem.

Na estante (Capas ou Lombadas), cada prateleira de um agrupamento tem o seu espaço de adicionar: o livro novo já vem com a tag, o autor, a editora, o ano, a avaliação ou o status dela. Na prateleira cheia, esse espaço encolhe no canto.

## Tags dos livros

O botão **Tags**, ao lado de Agrupar e Ordenar na Estante, lista as tags com a quantidade de livros e permite renomear e excluir. A mudança vale para todos os livros que usam a tag, e o aviso no fim permite desfazer. Dar a uma tag o nome de outra junta as duas. Excluir tira a tag dos livros, sem apagar nenhum. Livros recebidos só para leitura ficam como estão. O código está em `book-tags.js`.

## Anotações dos livros

Na ficha de cada livro, a aba **Anotações** tem um campo geral e seções criadas pela pessoa: o próximo capítulo (sugerido pelo Fluxo de resumo), o dia de hoje ou um título livre. Cada uma aceita texto e escrita à mão, pode ser recolhida e muda de lugar pela alça. Uma nota nova começa no formato usado por último naquele aparelho. O texto entra na busca rápida e em "O que já tenho sobre este texto".

O campo geral usa `typedNotes` e `handwriting` do livro, onde já estavam as anotações antigas; as seções ficam em `noteSections` (`book-notes.js`).

## Metas de livros nos planos

Um livro com **Meta de leitura** aparece sozinho em **Planos**, junto dos planos da Bíblia, com andamento, prazo e ritmo. A tela abre em **Ativos**. Nas metas por capítulo, o cartão marca o próximo, e o total de páginas (opcional, `pageTotal`) faz o ritmo sair em páginas, na proporção dos capítulos que faltam; nas metas por página, abre o livro para registrar. A meta entra também na contagem da tela inicial e no atalho **Planos em andamento**. Nada é copiado: o cartão lê e grava o próprio livro (`getGoalPlans()` em `bookshelf.js`), então remover a meta tira o cartão. O widget de leitura do app Android mostra as metas junto dos planos.

## Calendário

A tela **Calendário** abre pelo ícone no topo de qualquer tela (no celular, só no Início) e pela data da tela inicial (não é um módulo: fica fora dos ícones e do menu do logo). Ela reúne o que tem data no app: pregações, aulas, prazos de planos, metas e encerramento de livros, prazos, respostas e diário de oração. Tempo de estudo, novidades dos motivos, dias de oração e notas dos cadernos começam desligados. Cada item abre na tela dele; livros terminados só com o mês aparecem em "sem dia certo".

- **Filtrar** abre a lista de tipos. Os filtros valem na hora e somam tipos; não ficam guardados.
- **O que aparece**, no fim dessa lista, define os tipos que entram no calendário. A escolha acompanha a conta em `canvas-biblico-calendar-v1` (`types` guarda só o que mudou do padrão; `view` é Mês ou Lista).

O calendário não guarda cópia de nada: `collectCalendarEvents()`, em `calendar-events.js`, monta a lista a partir dos dados de cada tela. Um tipo novo entra em `CALENDAR_TYPES` e nessa função.

## Oração

A tela **Oração** reúne pessoas e motivos por categoria. Em **Hoje**, o app escolhe quem lembrar no dia: motivos marcados como "todos os dias" entram sempre, depois os prazos mais próximos e um sorteio equilibrado entre as categorias. Quem já foi lembrado só volta ao sorteio quando você começa um novo ciclo. Uma pessoa sem motivo cadastrado conta como um motivo. Em **Orar agora**, um item por vez, o círculo marca o motivo como respondido; ele continua na sessão atual, para agradecer, e no fim um botão marca todos como orados. Motivos respondidos e o histórico ficam guardados.

Um motivo de "todos os dias" volta a ficar pendente a cada dia. Isso é calculado na leitura (`items()` em `prayer.js`), sem gravar nada na virada do dia, para não disputar com uma oração marcada em outro aparelho.

Cada motivo guarda novidades com data em `updates`, à parte das anotações. **Ver a história** mostra o pedido, as novidades e a resposta em ordem. Cada novidade tem o seu `id`, então as que foram escritas em dois aparelhos sem internet se somam na volta.

Quando o prazo de um motivo passa, a aba **Hoje** pergunta se Deus respondeu, se é para mudar a data ou continuar sem prazo. A pergunta aparece uma por vez e só para quem pode editar o motivo.

Na primeira vez, a aba **Hoje** pergunta como montar a sessão: pedidos sorteados entre todos (e quantos), ou categorias ou pessoas que você escolhe a cada dia. Nesses dois modos, a pergunta volta todos os dias, e o que já foi orado neste ciclo aparece marcado, mas pode ser escolhido de novo. **Começar novo ciclo** limpa as marcas. A escolha fica em `canvas-biblico-prayer-session-v1` (`mode`, `size`, `categoryIds`, `personIds`, `configured`), e `pickedOn` diz em que dia as categorias ou pessoas foram escolhidas. As marcas vêm de `cycleDone`; o que foi escolhido para hoje conta como pendente até ser orado hoje, pela mesma regra dos motivos de "todos os dias".

A aba **Motivos**, a primeira da tela, é um mural: cada categoria é um envelope preso com percevejo ou fita, mais **Todos os dias** e **Sem categoria** quando há algo neles. A busca no mural alcança todos os envelopes; dentro de um, só ele. Quando há algo compartilhado, um filtro separa **Compartilhados** (recebidos ou enviados, inclusive pela pessoa, pela categoria ou pela lista inteira) de **Não compartilhados**.

Em **Nome e envelope**, no menu do envelope, a pessoa escolhe papel, cor, selo e como ele fica preso. A escolha fica no campo `look` da categoria e acompanha quem a recebeu por compartilhamento; sem escolha, `envelopeLook()` em `prayer-envelopes.js` dá uma aparência pela ordem de criação e pelo nome. Os cartões de pessoas e motivos, dentro dos envelopes e na aba **Hoje**, usam o papel, a cor e o percevejo ou a fita da categoria. O fundo do mural (cortiça, parede clara ou feltro escuro) vale só para o aparelho. Os atalhos de oração da tela inicial e do app Android abrem direto na aba **Hoje**.

Em **Hoje**, quem já foi orado se recolhe em **Já orados**. **Respondidas** é uma linha do tempo com o tempo entre o pedido e a resposta; uma resposta com mais de 30 dias reaparece em **Hoje** no aniversário dela e em cerca de um a cada três dias.

### Diário e caderno de oração

Em **Hoje**, em **Motivos** e em **Orar agora**, o botão **Diário** divide a tela com uma folha para digitar ou escrever à mão a oração do dia. Tudo fica na aba **Caderno**, com calendário, lista e busca por título e texto (a busca rápida também encontra). Um dia pode ter mais de uma oração, e o diário nunca entra nos compartilhamentos.

- Título, texto e data ficam em `canvas-biblico-prayer-journal-v1`. Cada entrada tem `id` próprio, então as que foram escritas em dois aparelhos sem internet se somam.
- Os traços não vão para o `localStorage`: cada folha é um registro da conta (`canvas-biblico-prayer-ink-v1:<id>`) com cópia no IndexedDB (`teleios-prayer-ink-v1`). `inkAt`, na entrada, diz qual versão da folha vale; ver `prayer-journal.js`.
- O painel fica dentro da tela, à esquerda ou à direita (em pé, em cima ou embaixo). `panel-side.js` pergunta o lado na primeira abertura, aqui e nas notas manuscritas da Bíblia. O lado do diário fica em `canvas-biblico-prayer-journal-side-v1`; o do manuscrito, nas preferências dele.
- A folha manuscrita tem sempre 680 de largura e muda só de escala (`pageWidth` em `createEmbeddedHandwritingPad`).

## Cadernos

A **Biblioteca de cadernos** abre como uma **Mesa**, com cada caderno representado pela capa. **Lista** mostra os mesmos cadernos em cartões e **Tabela** mostra uma linha por capítulo anotado ou nota livre. A escolha vale para os outros aparelhos da conta. A capa tem estilo, cor, símbolo e foto opcional; o caderno que ainda não foi personalizado recebe uma capa estável, calculada pelo nome.

Dentro do caderno ficam as **Notas**, livres de qualquer passagem, digitadas ou manuscritas, e os **Capítulos da Bíblia** anotados nele. Notas salvam sozinhas, e uma nota deixada em branco não fica guardada.

A nota digitada tem a mesma barra de ferramentas do esboço dos sermões (`rich-toolbar.js`), com versões anteriores e impressão. Referências com o nome do livro, como `Jo 3.16`, viram links que mostram o texto bíblico e permitem inseri-lo; é preciso ter uma Bíblia instalada. O texto formatado fica em `html`, e `text` guarda o mesmo conteúdo sem formatação, usado na busca e nos resumos.

O botão **Folha** muda a cor de fundo de uma nota, e **Usar como cor do caderno** a aplica às folhas sem cor própria (também em **Personalizar**). A cor fica em `paperColor`, na nota ou na capa. Sem cor escolhida, a folha segue o tema claro ou escuro. No computador, o botão ao lado de **Folha** alterna entre a largura padrão e a largura da tela; a escolha vale para todas as notas daquele aparelho.

O caderno aberto ocupa só a altura da tela. O que não cabe vai para as próximas páginas, que mudam com os botões, as setas do teclado, o seletor de página ou arrastando para o lado no toque (`notebook-pagination.js`).

As notas do caderno seguem a ordem escolhida no título **Notas**: mais recentes, data de criação, título ou **Minha ordem**. Arrastar uma nota pela alça (ou usar o menu dela e as setas do teclado) já passa para a ordem própria. Sobre as setas de página, a nota vai para a outra página. A ordem é de cada pessoa, mesmo em um caderno compartilhado (`notesSort` e `notesOrder` em `notebook-folders.js`).

**⋯ > Personalizar pasta** muda o nome, o modelo (com elástico, com aba, plástica ou couro), a cor e o símbolo.

**Pastas** e subpastas reúnem cadernos na Mesa e na Lista. Para guardar um caderno, arraste com o mouse ou use **⋯ > Mover para pasta**. Excluir uma pasta não exclui cadernos: eles sobem um nível. **Usar em capítulos da Bíblia**, em Personalizar, define se o caderno aparece no seletor da Bíblia. Desligado, ele ainda aparece nos capítulos em que já tem anotação. Pastas e essa opção são de cada pessoa, inclusive em cadernos recebidos, e ficam em `canvas-biblico-notebook-folders-v1` (`notebook-folders.js`).

Notas livres e capas ficam em `canvas-biblico-notebook-pages-v1`, uma lista com um item por nota e um por capa (`kind`), ligados ao caderno pelo nome. Cada item é um registro próprio na conta, então as notas criadas em dois aparelhos sem internet se somam. As anotações de capítulo continuam em `canvas-biblico-scripture-notes-v1`.

## Compartilhamento

O botão **Compartilhar**, no cabeçalho de cada módulo, envia **Tudo** (com o que for criado depois) ou **Só uma parte**: categorias, pessoas ou motivos de oração, planos, cadernos, livros, sermões ou séries inteiras. Um item só também pode ir pelo menu **⋯ > Compartilhar**, e **Conta > Compartilhamentos** convida para vários módulos de uma vez. **Alterar**, ao lado de cada pessoa, muda depois o que ela recebe. Marcar uma série compartilha os sermões que estão nela naquele momento.

- **Pode ver** só permite ler; **Pode editar** permite alterar, e as mudanças aparecem em tempo real para todos. A permissão pode mudar a qualquer momento.
- O convite vale para o e-mail informado e aparece na tela inicial da pessoa. O app não envia e-mails: use **Enviar link do convite**.
- Edições simultâneas são juntadas por trecho. Se as duas pessoas mudarem a mesma palavra, vale a última que chegou.
- O conteúdo sai do aparelho de quem compartilha. Em listas grandes o app mostra o andamento; se for fechado antes do fim, o envio continua na próxima abertura. Um item recusado pelo servidor não segura os outros e aparece em **Compartilhamentos**.
- Só o dono exclui. Quem recebeu pode sair do compartilhamento ou, em sermões, planos e livros, fazer uma cópia própria. Orações marcadas e destaques são de cada um.
- **Histórico de alterações**, no menu **⋯** de cada item compartilhado, mostra quem mudou, quando e o quê. **Conta > Compartilhamentos > Alterações recentes** reúne tudo. Mudanças da mesma pessoa no mesmo item, com menos de dez minutos entre elas, viram uma entrada só.
- Um caderno compartilhado leva os capítulos, as notas livres e a capa.
- Compartilhados comigo, compartilhados por mim e convites ficam em **Conta > Compartilhamentos**.

## Sem internet

Depois de aberto uma vez com conexão em um aparelho, o app abre e permite editar tudo sem internet. As edições ficam no aparelho, mesmo que ele seja fechado, e são enviadas quando a conexão volta.

- Cada aparelho guarda em IndexedDB (`teleios-offline-v1`) a última versão da conta que já incorporou. Na volta, `offline-store.js` compara essa base com o que mudou aqui e na conta e junta as duas mudanças. As chaves ainda não enviadas ficam em `teleios-pending-edits-v1`.
- Antes de cada envio, o app confere se a conta mudou; se mudou, junta primeiro. Se dois aparelhos mudarem a mesma palavra, vale a do aparelho que sincronizou por último. Uma exclusão não apaga o que foi editado no outro.
- Pedem conexão: entrar e sair da conta, perfil e senha, mudar compartilhamentos, baixar Bíblias e buscar livros.
- Dados novos em chaves `canvas-biblico-*` entram nisso sem código extra. Listas precisam de itens com `id`, e a tela deve reagir a `teleios:cloud-update`.

## Texto original e pares

No **Reverso** do painel do original, cada palavra da tradução aparece com a hebraica ou grega que ela traduz. Os pares valem para qualquer versão em português: vêm de tabelas estatísticas em `assets/original-alignment/`, aprendidas pela comparação de traduções completas e sem texto bíblico dentro. Uma coluna pode reunir mais de uma palavra original (“no” = ἐν + τῷ), e uma seta indica a palavra vizinha que ela acompanha. **Ajustar pares** corrige à mão e tem prioridade.

A numeração hebraica é convertida para a das traduções (títulos dos salmos, Joel, Malaquias etc.) em `original-versification.js`. Para refazer as tabelas, veja `scripts/alignment/README.md`.

## Versões da Bíblia

O seletor de passagem só abre com uma versão instalada e uma favorita. Sem isso, o app pede para baixar; com uma só versão, ela vira a favorita, e com várias a pessoa escolhe. Durante o download, a janela mostra o progresso e não fecha. Sem internet, com falha ou com a conexão parada por 20 segundos, aparece uma saída.

Há um só download por vez (`installBibleEditions` em `src.js`), pedido na janela ou vindo da conta em um aparelho novo. Em testes que abrem o seletor, use `installBible` de `tests/support/install-bible.cjs`.

## O que já tenho sobre este texto

Ao abrir uma passagem no leitor, um botão no cabeçalho mostra quantos sermões, aulas, anotações e livros já tratam dela ou a citam. As anotações do caderno aberto não contam, porque já estão no texto. O toque abre o painel com a lista. Entram o texto base, as passagens e o esboço de cada sermão ou aula, as anotações de todos os cadernos e os resumos da Estante. Tudo do capítulo aparece; o que toca nos versículos abertos vem primeiro. A busca fica em `passage-studies.js`, que reconhece referências escritas por extenso ou abreviadas (`Jo 3:16, 18; 4:2`).

## Desenvolvimento

`npm run test:app` valida navegação, busca rápida, biblioteca, backup, oração e compartilhamento em Chromium com serviços simulados. Os testes de compartilhamento aplicam a migração em um PostgreSQL temporário e são pulados quando ele não está instalado.

Use `npm ci` para instalar as dependências e `npm run dev` para desenvolver na porta 3000, com recompilação ao salvar. Para gerar o bundle de publicação, execute `npm run build`. A suíte `npm run test:feedback` valida os fluxos de biblioteca, cadernos, perfis, referências, cores, pregação e exportação em Chromium com dados e serviços simulados; ela não exige conta real. No Linux, o navegador padrão do teste é `/usr/bin/chromium`; use `CHROME_PATH` para indicar outro executável. Publique `index.html`, `style.css`, `app.bundle.js` e `diagram-paper.jpg` juntos; caminhos relativos permitem hospedar em um subdiretório no GitHub Pages. O pacote gerado inclui a biblioteca de PowerPoint e não requer servidor para processar os arquivos.

O site também é publicado em [GitHub Pages](https://sony-werison.github.io/teleios/). O workflow incluído publica automaticamente cada atualização da branch `main`.

### Publicações na Vercel

A conta da Vercel é gratuita e permite 100 publicações por dia, somando o Téleios e o Elo. Por isso o `vercel.json` só publica pushes na `main` e em branches `previa/*`; os demais não geram publicação.

Para testar uma mudança antes do merge, use uma destas opções (cada uma gasta uma publicação):

- No [painel da Vercel](https://vercel.com/sony-werisons-projects/teleios/deployments), em **Deployments**, escolha **Create Deployment** e informe o nome da branch.
- Envie a branch com o prefixo: `git push origin HEAD:previa/<nome>`. Cada novo push nela gera outra prévia; apague a branch depois do teste.

Não troque essa regra pelo Ignored Build Step: builds cancelados por ele também contam no limite.


O leitor integrado carrega traduções em português e capítulos pela [Free Use Bible API da AO Lab](https://bible.helloao.org/docs/pt/), sem chave de API. A disponibilidade das traduções depende do catálogo e das licenças de cada edição.

## Roteiro de preparacao

O roteiro ativo está em [sermon-outline.json](./sermon-outline.json), no esquema v2. Edite esse arquivo e execute `npm run build` para atualizar o bundle do app. [sermon-outline-notas.json](./sermon-outline-notas.json) acompanha as decisões editoriais, mas não é carregado pelo app.

- `parts` agrupa etapas; `stages` define título, orientação, parte e grupos.
- `groups` e `fields` definem a estrutura dos formulários. Campos aceitam `text`, `checkbox`, `hint`, `help`, `example`, `options`, `dependsOn` e `refs`.
- `repeat` permite repetir grupos por ponto do sermão; `sameAs` vincula grupos repetidos à mesma quantidade de pontos.
- `genreQuestions` fornece perguntas condicionais por gênero literário; `glossary` contém definições editoriais.

As fontes Poppins, Lora e Libre Baskerville usadas na pregação são distribuídas localmente em `assets/fonts/`, com suas licenças OFL.
