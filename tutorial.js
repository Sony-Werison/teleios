const tutorialSteps = [
  {
    title: 'Sua biblioteca de sermões',
    summary: 'A biblioteca é o ponto de partida para organizar suas mensagens e estudos.',
    bullets: [
      'Use “Novo sermão” para começar uma mensagem. Cada sermão guarda seu próprio conteúdo, passagens, diagrama e método de estrutura.',
      'Pesquise pelo título, tema ou passagem; alterne entre tabela e calendário e escolha a ordenação desejada.',
      'No menu de contexto de um sermão, você pode renomear, duplicar, editar propriedades ou excluir. A exclusão pede confirmação.'
    ],
    go: 'library', goLabel: 'Voltar à biblioteca'
  },
  {
    title: 'Crie uma mensagem e defina o método',
    summary: 'As etapas orientam o estudo do texto até a preparação da pregação.',
    bullets: [
      'Preencha as propriedades do sermão, como título, data, local, passagem ou tema e gênero literário.',
      'Em “O livro”, escolha o perfil de estrutura. Os perfis disponíveis organizam as etapas e perguntas do método.',
      'Abra “Etapas, itens e relações” na biblioteca para criar e ajustar perfis, etapas, campos, opções e relações condicionais.'
    ],
    go: 'sermon', goLabel: 'Ver biblioteca e começar'
  },
  {
    title: 'Leia e pesquise a Bíblia',
    summary: 'Consulte traduções, encontre referências e reúna o texto que será estudado.',
    bullets: [
      'Na aba “Bíblia”, escolha uma tradução e informe uma referência, como Jo 3:16–21. O seletor também permite buscar livros e capítulos.',
      'Clique em um número de versículo para selecioná-lo; use Shift e clique em outro para incluir o intervalo entre os dois.',
      'A barra de ferramentas permite formatar a seleção, aplicar realces, registrar notas e adicionar o texto selecionado ao diagrama.',
      'Use as abas de passagens para manter referências abertas; o controle de tela dividida abre outra leitura ao lado.'
    ],
    go: 'bible', goLabel: 'Abrir a Bíblia'
  },
  {
    title: 'Observe o livro e o contexto',
    summary: 'Registre o que ajuda a compreender o cenário maior antes de interpretar a passagem.',
    bullets: [
      'As etapas do método aparecem na navegação superior. Abra “O livro” para anotar contexto, autoria, destinatários e outras perguntas do perfil.',
      'Use as abas de livros da etapa para organizar observações sobre mais de um livro, quando o método permitir.',
      'Campos e respostas ficam vinculados ao sermão e são salvos junto com ele.'
    ],
    go: 'stage-book', goLabel: 'Abrir “O livro”'
  },
  {
    title: 'Estude a passagem',
    summary: 'Trabalhe a observação e a interpretação sem perder o vínculo com as referências bíblicas.',
    bullets: [
      'Em “A passagem”, registre limites do texto, observações, estrutura, palavras-chave e questões exegéticas propostas pelo método.',
      'Quando uma etapa tiver abas de passagens, use-as para alternar entre referências sem misturar as anotações.',
      'As referências bíblicas detectadas no esboço podem ser abertas como links para consultar o texto.'
    ],
    go: 'stage-passage', goLabel: 'Abrir “A passagem”'
  },
  {
    title: 'Relacione o estudo aos ouvintes',
    summary: 'Pense em quem ouvirá a mensagem e como o texto alcança suas necessidades.',
    bullets: [
      'Na etapa “Ouvintes”, descreva público, necessidades, perguntas e barreiras relevantes.',
      'Na etapa “Aplicação”, conecte a verdade do texto a respostas concretas, pessoais e comunitárias.',
      'As perguntas podem variar conforme o perfil de estrutura e as respostas dadas em etapas anteriores.'
    ],
    go: 'stage-audience', goLabel: 'Abrir “Ouvintes”'
  },
  {
    title: 'Monte o esboço',
    summary: 'Transforme a interpretação em uma mensagem clara, editável e ligada à Bíblia.',
    bullets: [
      'No “Esboço”, escreva e organize títulos, parágrafos e listas. As alterações são salvas automaticamente.',
      'Selecione texto para usar a barra de formatação: negrito, itálico, sublinhado, tachado, títulos, listas, alinhamento, cor e realce.',
      'Use o botão de citação para destacar trechos bíblicos como citação. Referências reconhecidas ficam clicáveis para abrir a passagem.',
      'O histórico permite desfazer/refazer; a opção de impressão também salva o esboço como PDF.'
    ],
    go: 'stage-outline', goLabel: 'Abrir o esboço'
  },
  {
    title: 'Prepare introdução, corpo e conclusão',
    summary: 'Desenvolva cada parte da apresentação sem perder a unidade do sermão.',
    bullets: [
      'Use as etapas “Introdução”, “Corpo” e “Conclusão” para preparar transições, argumentos, ilustrações e chamado final.',
      'A etapa “Revisão” ajuda a conferir coerência, clareza e aplicação antes de apresentar.',
      'Você pode rearranjar etapas e campos pelo editor de método, de acordo com o perfil selecionado.'
    ],
    go: 'stage-introduction', goLabel: 'Abrir a introdução'
  },
  {
    title: 'Use o diagrama como quadro visual',
    summary: 'Organize palavras, conexões e formas em uma tela que pode ser explorada livremente.',
    bullets: [
      'Na aba “Diagrama”, arraste palavras para organizá-las. Segure o botão do meio/scroll ou o botão direito e arraste para mover o quadro.',
      '“Conectar” cria linhas, setas, curvas ou conectores em ângulo entre elementos.',
      '“Inserir” oferece caixas de texto, formas, setas, balões e símbolos; arraste para selecionar e use o menu de formatação para editar.',
      'Adicione notas e textos complementares pelo menu “Anotar”. Use “Visualizar” para zoom, enquadramento, grade, textura e limites do slide.'
    ],
    go: 'diagram', goLabel: 'Abrir o diagrama'
  },
  {
    title: 'Formate e realce no diagrama',
    summary: 'Dê hierarquia visual às palavras e aos objetos do quadro.',
    bullets: [
      'Selecione palavras ou formas; use “Formatar” para peso, itálico, sublinhado, cor do texto e realce.',
      'O botão de realce abre uma paleta antes de aplicar a cor. Você também pode usar perfis e categorias compartilhados entre Bíblia e diagrama.',
      'Use Shift + clique para ampliar a seleção; Delete remove a seleção. O botão de limpar remove todo o conteúdo do quadro após confirmação.'
    ],
    go: 'diagram', goLabel: 'Abrir o diagrama'
  },
  {
    title: 'Anime e exporte para PowerPoint',
    summary: 'Controle a sequência de entrada e leve o quadro para uma apresentação.',
    bullets: [
      'Abra “Animações” para ver a lista de elementos animáveis. Arraste os itens para reordená-los.',
      'No seletor de início, escolha “Ao clicar” para uma nova etapa ou “Com anterior” para executar junto com o item acima.',
      'Use a prévia para conferir a ordem e o ghosting dos elementos antes de apresentar.',
      'Clique em “Exportar PPT” para gerar uma apresentação com o quadro, suas formas, formatações e sequência configurada.'
    ],
    go: 'diagram', goLabel: 'Abrir animações e exportação'
  },
  {
    title: 'Salve, sincronize e personalize',
    summary: 'Sua conta mantém o trabalho disponível entre sessões e dispositivos.',
    bullets: [
      'Sermões e estudos são sincronizados com sua conta. Aguarde o estado de sincronização após mudanças importantes.',
      'No avatar do canto superior direito, abra “Dados e sincronização” ou encerre a sessão.',
      'O botão de tema alterna entre claro e escuro. A biblioteca e as preferências do usuário ficam disponíveis quando você voltar.'
    ],
    go: 'library', goLabel: 'Voltar à biblioteca'
  }
];

export function createTutorial({getUserId, onNavigate}) {
  let dialog;
  let activeStep = 0;
  let watched = false;

  const preferenceKey = () => 'canvas-biblico-tutorial-v1';
  const saveChoice = value => { try { localStorage.setItem(preferenceKey(), value); } catch {} };

  function ensureDialog() {
    if (dialog) return dialog;
    dialog = document.createElement('dialog');
    dialog.className = 'product-tutorial-dialog';
    dialog.setAttribute('aria-labelledby', 'product-tutorial-title');
    dialog.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.matches('[data-tutorial-choice="watch"]')) {
        watched = true;
        saveChoice('watching');
        renderStep(0);
      } else if (button.matches('[data-tutorial-choice="skip"]')) {
        saveChoice('skipped');
        dialog.close();
      } else if (button.matches('[data-tutorial-close]')) {
        if (!watched) saveChoice('skipped');
        dialog.close();
      } else if (button.matches('[data-tutorial-next]')) {
        if (activeStep >= tutorialSteps.length - 1) {
          saveChoice('completed');
          dialog.close();
        } else renderStep(activeStep + 1);
      } else if (button.matches('[data-tutorial-prev]')) renderStep(activeStep - 1);
      else if (button.matches('[data-tutorial-nav]')) renderStep(Number(button.dataset.tutorialNav));
      else if (button.matches('[data-tutorial-go]')) {
        const destination = button.dataset.tutorialGo;
        dialog.close();
        onNavigate?.(destination);
      }
    });
    dialog.addEventListener('cancel', () => { if (!watched) saveChoice('skipped'); });
    document.body.append(dialog);
    return dialog;
  }

  function renderWelcome() {
    const root = ensureDialog();
    root.classList.add('is-welcome');
    root.innerHTML = `<section class="tutorial-welcome"><button type="button" class="tutorial-close" data-tutorial-close aria-label="Fechar">×</button><span class="tutorial-mark" aria-hidden="true">✦</span><p class="tutorial-eyebrow">BEM-VINDO AO TÉLEIOS</p><h1 id="product-tutorial-title">Vamos conhecer o app?</h1><p>Faça um tour completo pela biblioteca, leitura bíblica, etapas do sermão, diagrama, animações e exportação. Você poderá abrir este tutorial novamente pelo menu do avatar.</p><div class="tutorial-welcome-actions"><button type="button" data-tutorial-choice="skip">Ir direto ao uso</button><button type="button" class="primary" data-tutorial-choice="watch">Assistir ao tutorial <span aria-hidden="true">→</span></button></div><span class="tutorial-duration">12 etapas · você pode sair quando quiser</span></section>`;
    if (!root.open) root.showModal();
    root.querySelector('[data-tutorial-choice="watch"]').focus();
  }

  function renderStep(index) {
    activeStep = Math.max(0, Math.min(tutorialSteps.length - 1, index));
    const step = tutorialSteps[activeStep];
    const root = ensureDialog();
    root.classList.remove('is-welcome');
    const nav = tutorialSteps.map((item, itemIndex) => `<button type="button" data-tutorial-nav="${itemIndex}" aria-current="${itemIndex === activeStep ? 'step' : 'false'}"><span>${String(itemIndex + 1).padStart(2, '0')}</span>${item.title}</button>`).join('');
    const bullets = step.bullets.map(item => `<li>${item}</li>`).join('');
    root.innerHTML = `<div class="tutorial-layout"><aside class="tutorial-sidebar"><p class="tutorial-eyebrow">GUIA DO TÉLEIOS</p><h2>Conheça o app</h2><nav aria-label="Etapas do tutorial">${nav}</nav><span class="tutorial-duration">12 etapas · a qualquer momento</span></aside><section class="tutorial-page"><header><div><span class="tutorial-progress-label">ETAPA ${String(activeStep + 1).padStart(2, '0')} DE ${String(tutorialSteps.length).padStart(2, '0')}</span><h1 id="product-tutorial-title">${step.title}</h1><p>${step.summary}</p></div><button type="button" class="tutorial-close" data-tutorial-close aria-label="Fechar tutorial" title="Fechar">×</button></header><div class="tutorial-page-body"><ul>${bullets}</ul><button class="tutorial-destination" type="button" data-tutorial-go="${step.go}">${step.goLabel}<span aria-hidden="true">↗</span></button></div><footer><button type="button" class="tutorial-skip" data-tutorial-choice="skip">Sair do tutorial</button><div><button type="button" data-tutorial-prev ${activeStep === 0 ? 'disabled' : ''}>← Anterior</button><button type="button" class="primary" data-tutorial-next>${activeStep === tutorialSteps.length - 1 ? 'Concluir' : 'Próximo →'}</button></div></footer></section></div>`;
    if (!root.open) root.showModal();
    root.querySelector('[aria-current="step"]')?.focus({preventScroll:true});
  }

  return {
    maybePrompt() {
      if (!getUserId?.()) return;
      try { if (localStorage.getItem(preferenceKey())) return; } catch { return; }
      saveChoice('prompted');
      watched = false;
      renderWelcome();
    },
    open() {
      watched = true;
      try { if (!localStorage.getItem(preferenceKey())) saveChoice('opened'); } catch {}
      renderStep(0);
    }
  };
}
