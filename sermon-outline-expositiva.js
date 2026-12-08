const sermonOutlineExpositiva = {
  schemaVersion: 2,
  meta: { language: 'pt-BR' },
  parts: [
    { id: 'texto', title: 'Texto e contexto', stages: ['preparo', 'contexto', 'exegese', 'linha-melodica'] },
    { id: 'teologia', title: 'Teologia e organização', stages: ['reflexao-teologica', 'organizacao'] },
    { id: 'presente', title: 'Contextualização e aplicação', stages: ['contextualizacao', 'aplicacao'] },
  ],
  stages: [
    {
      id: 'preparo', title: 'Preparação', navLabel: 'Preparação', preliminary: true,
      intro: 'Comece em oração e prepare-se para ouvir o texto antes de ensinar.', part: 'texto', groups: [
        { id: 'oracao', title: 'Oração', fields: [
          { id: 'oracaoInicio', type: 'checkbox', label: 'Oro pedindo a ajuda de Deus ao começar meu trabalho de preparação.' },
        ] },
      ],
    },
    {
      id: 'contexto', title: 'Contexto', navLabel: 'Contexto', part: 'texto',
      intro: 'Observe o lugar do trecho no livro e a situação dos primeiros leitores.', groups: [
        { id: 'contextoLiterario', title: 'Contexto literário', fields: [
          { id: 'contextoImediato', type: 'text', label: 'Como as passagens antes e depois do trecho ajudam a informar o significado dele?' },
          { id: 'posicaoTrecho', type: 'text', label: 'Por que esta passagem aparece neste lugar do livro? Como se encaixa na seção maior?' },
        ] },
        { id: 'contextoHistorico', title: 'Contexto histórico e audiência', fields: [
          { id: 'situacaoPrimeiraAudiencia', type: 'text', label: 'Qual era a situação histórica enfrentada pela primeira audiência? O que os primeiros leitores viviam?' },
          { id: 'contextoGenero', type: 'text', label: 'Como a passagem se encaixa no gênero literário e no contexto do livro?' },
        ] },
      ],
    },
    {
      id: 'exegese', title: 'Exegese', navLabel: 'Exegese', part: 'texto',
      intro: 'Investigue a forma do texto e como seus detalhes comunicam a intenção do autor.', groups: [
        { id: 'estruturaTexto', title: 'Estrutura do texto', fields: [
          { id: 'estruturaAutor', type: 'text', label: 'Como o autor organizou este texto? Marque os intervalos dos versículos que compõem cada parte.' },
          { id: 'repeticoesTexto', type: 'text', label: 'Existe uma palavra, frase ou ideia repetida no texto? O que a repetição destaca?' },
          { id: 'enfaseOrganizacao', type: 'text', label: 'O que a organização do texto revela sobre a ênfase pretendida pelo autor?' },
        ] },
        { id: 'leituraGenero', title: 'Leitura atenta ao gênero', fields: [
          { id: 'cenasNarrativa', type: 'text', label: 'Narrativa — Como o texto se divide em cenas? Geografia e personagens mudam? Qual é o enredo e o conflito? Onde estão a tensão, o momento decisivo e a resolução?' },
          { id: 'fluxoDiscurso', type: 'text', label: 'Discurso — Como a gramática e a lógica da passagem mostram o fluxo das ideias?' },
          { id: 'movimentoPoesia', type: 'text', label: 'Poesia — Como o tom ou o tema do poema muda ao longo do texto?' },
        ] },
      ],
    },
    {
      id: 'linha-melodica', title: 'Linha melódica', navLabel: 'Linha melódica', part: 'texto',
      intro: 'Identifique a ideia central do livro e como a passagem a expressa.', groups: [
        { id: 'melodiaLivro', title: 'A linha do livro', fields: [
          { id: 'essenciaLivro', type: 'text', label: 'Qual é a essência do livro?' },
          { id: 'passagemLinha', type: 'text', label: 'Como a passagem esclarece ou é esclarecida pela linha melódica do livro?', relatedQuestions: ['essenciaLivro', 'posicaoTrecho'] },
          { id: 'temaTexto', type: 'text', label: 'Qual é o tema do texto?' },
        ] },
      ],
    },
    {
      id: 'reflexao-teologica', title: 'Reflexão teológica', navLabel: 'Reflexão teológica', part: 'teologia',
      intro: 'Leia o texto à luz da história da redenção e da obra de Cristo.', groups: [
        { id: 'evangelho', title: 'O texto e o evangelho', fields: [
          { id: 'anuncioEvangelho', type: 'text', label: 'Como o texto anuncia o evangelho ou se refere a ele?' },
          { id: 'trajetoriaBiblica', type: 'text', label: 'Como a teologia bíblica ajuda a enxergar o evangelho no texto — cumprimento profético, trajetória histórica, temas ou analogias?', relatedQuestions: ['passagemLinha', 'enfaseOrganizacao'] },
          { id: 'teologiaSistematica', type: 'text', label: 'Como a teologia sistemática ajuda a enxergar o evangelho no texto? Como isso aprimora minha compreensão e conexão com o evangelho?' },
        ] },
        { id: 'movimentoTextoHoje', title: 'Do texto à reflexão teológica', hint: 'Percorra o eixo: eles/naquele tempo → reflexão teológica → Cristo. Mantenha a leitura enraizada no contexto histórico e no movimento do texto.', fields: [
          { id: 'ponteCristo', type: 'text', label: 'Que caminho responsável liga o texto, em seu contexto original, à reflexão teológica e a Cristo?' },
          { id: 'riscosLeitura', type: 'text', label: 'A interpretação evita intelectualizar, espiritualizar, desistoricizar ou transformar o texto numa ordem imperativa sem considerar seu contexto?' },
        ] },
      ],
    },
    {
      id: 'organizacao', title: 'Organização do sermão', navLabel: 'Organização', part: 'teologia',
      intro: 'Escolha uma forma de comunicar a ênfase e o movimento que você encontrou no texto.', groups: [
        { id: 'planoPregacao', title: 'Forma e ênfase', fields: [
          { id: 'formaOrganizacao', type: 'text', label: 'Que forma e que ênfase darei ao meu sermão? Essa forma reflete a estrutura e a ênfase do texto?', relatedQuestions: ['estruturaAutor', 'enfaseOrganizacao', 'temaTexto'] },
          { id: 'esbocoExpositivo', type: 'text', label: 'Como o esboço do sermão acompanhará o desenvolvimento da passagem?' },
        ] },
      ],
    },
    {
      id: 'contextualizacao', title: 'Contextualização', navLabel: 'Contextualização', part: 'presente',
      intro: 'Faça a passagem chegar à vida da igreja de hoje sem apagar o sentido original.', groups: [
        { id: 'audienciaHoje', title: 'Audiência', fields: [
          { id: 'conhecoAudiencia', type: 'text', label: 'Conheço as pessoas que ouvirão o sermão? Tenho me comprometido com elas em amor? Tenho orado por elas ao longo da preparação?' },
        ] },
        { id: 'movimentoTextoPresente', title: 'Do texto a nós e agora', hint: 'Percorra o eixo: texto → contextualização → nós/agora. Preserve o sentido do texto enquanto considera a realidade dos ouvintes.', fields: [
          { id: 'ponteAudiencia', type: 'text', label: 'Que relação fiel ao texto conecta a situação dos primeiros leitores à vida dos ouvintes de hoje?', relatedQuestions: ['situacaoPrimeiraAudiencia', 'conhecoAudiencia', 'anuncioEvangelho'] },
        ] },
      ],
    },
    {
      id: 'aplicacao', title: 'Aplicação', navLabel: 'Aplicação', part: 'presente',
      intro: 'Aplique o propósito do autor de modo cristocêntrico, concreto e cuidadoso.', groups: [
        { id: 'aplicacaoCentral', title: 'Objetivo e resposta', fields: [
          { id: 'objetivoAutor', type: 'text', label: 'Que objetivo ou intenção o autor bíblico tem para seus leitores?' },
          { id: 'mudancaCoracao', type: 'text', label: 'Estou pregando para uma mudança interna do coração, tanto em minha vida como na vida dos meus ouvintes? Como?' },
          { id: 'respostaSalvador', type: 'text', label: 'Como o sermão levará o ouvinte a honrar, exaltar ou buscar o Salvador e promover a santidade na vida das pessoas?' },
          { id: 'aplicacaoGenero', type: 'text', label: 'Que resposta o texto pede? Narrativa — como os personagens respondem a Deus ou ao Ungido de Deus? Discurso ou poesia — como o autor deseja que seus leitores respondam?' },
        ] },
        { id: 'avaliacaoAplicacao', title: 'Avaliação da aplicação', fields: [
          { id: 'aplicacaoSegueObjetivo', type: 'text', label: 'Minha aplicação segue o objetivo do autor?' },
          { id: 'aplicacaoPrimaria', type: 'text', label: 'Minha aplicação é a aplicação primária do texto ou apenas uma possibilidade?' },
          { id: 'aplicacaoEnfraquece', type: 'text', label: 'Minha aplicação enfraquece o texto ou contradiz outros textos bíblicos?' },
          { id: 'aplicacaoEnraizada', type: 'text', label: 'A aplicação está enraizada no evangelho ou corre o risco de impor mais mandamentos ao povo?' },
          { id: 'aplicacaoDesejo', type: 'text', label: 'Estou me baseando no texto para dizer o que desejo dizer, ou extraindo da Escritura apenas o que existe nela?' },
        ] },
      ],
    },
  ],
  genres: {},
  genreQuestions: {},
};

const expositorySourceStages = new Map(sermonOutlineExpositiva.stages.map(stage => [stage.id, stage]));
const mergeExpositoryStages = (id, title, intro, sourceIds) => ({
  id, title, navLabel: title, intro, part: id.toLowerCase(),
  groups: sourceIds.flatMap(sourceId => expositorySourceStages.get(sourceId)?.groups || []),
});
sermonOutlineExpositiva.parts = [
  { id: 'exegese', title: 'Exegese', stages: ['exegese'] },
  { id: 'teologia', title: 'Teologia', stages: ['teologia'] },
  { id: 'aplicacao', title: 'Aplica\u00e7\u00e3o', stages: ['aplicacao'] },
];
sermonOutlineExpositiva.stages = [
  expositorySourceStages.get('preparo'),
  mergeExpositoryStages('exegese', 'Exegese', 'Observe o contexto, a estrutura e a mensagem do texto.', ['contexto', 'exegese', 'linha-melodica']),
  mergeExpositoryStages('teologia', 'Teologia', 'Relacione a mensagem do texto \u00e0 hist\u00f3ria da reden\u00e7\u00e3o, a Cristo e \u00e0 forma do serm\u00e3o.', ['reflexao-teologica', 'organizacao']),
  mergeExpositoryStages('aplicacao', 'Aplica\u00e7\u00e3o', 'Conecte o texto \u00e0 vida dos ouvintes e formule uma resposta fiel e concreta.', ['contextualizacao', 'aplicacao']),
];

export default sermonOutlineExpositiva;
