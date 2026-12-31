// Explicação curta de cada módulo: aparece uma vez por conta e pode ser revista no menu da conta.
export const MODULE_INTROS_KEY = 'canvas-biblico-module-intros-v1';
// Com 'off', nenhuma explicação abre sozinha neste aparelho. É como os testes dos módulos começam direto na tela.
const OFF_KEY = 'teleios-module-intros';

const EDITOR_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 5.5 4 4L8 20H4v-4L14.5 5.5Z"/><path d="m12.5 7.5 4 4"/></svg>';

export const MODULE_INTROS = {
  bible: {
    title: 'Bíblia',
    summary: 'Leia, realce e anote o texto bíblico.',
    steps: ['Escolha a passagem. Na primeira vez, baixe uma versão da Bíblia.', 'Selecione um trecho para realçar ou anotar.', 'O que você marca fica no caderno indicado no topo.']
  },
  notebooks: {
    title: 'Cadernos',
    summary: 'Aqui ficam seus cadernos de estudo, com as notas e o que você marcou na Bíblia.',
    steps: ['Crie um caderno e escolha a capa.', 'Abra o caderno para escrever ou rever suas notas.', 'Na Bíblia, escolha em qual caderno anotar.']
  },
  search: {
    title: 'Pesquisar',
    summary: 'Encontre palavras e expressões na Bíblia.',
    steps: ['Digite uma palavra ou expressão.', 'Escolha as versões em que quer procurar.', 'Toque em um resultado para abrir a passagem.']
  },
  sermons: {
    title: 'Sermões',
    summary: 'Prepare e guarde seus sermões e aulas.',
    steps: ['Toque em “Novo sermão” para começar.', 'Agrupe mensagens em séries.', 'No menu ⋯ de cada um, veja onde já pregou e compartilhe.']
  },
  editor: {
    title: 'Editor',
    summary: 'Cada aba é uma etapa, do estudo do texto à apresentação.',
    steps: ['Comece pela Bíblia e escolha a passagem.', 'Siga as abas e escreva o esboço.', 'Na hora de pregar ou ensinar, abra a última aba.'],
    icon: EDITOR_ICON
  },
  plans: {
    title: 'Planos de leitura',
    summary: 'Organize sua leitura da Bíblia e acompanhe o progresso.',
    steps: ['Crie um plano com os livros e o prazo.', 'Abra o próximo capítulo direto do plano.', 'Depois de ler, marque o capítulo como lido.']
  },
  books: {
    title: 'Estante',
    summary: 'Guarde os livros que você lê e o que aprendeu com eles.',
    steps: ['Adicione um livro pelo título ou ISBN.', 'Abra o livro para registrar a leitura.', 'Resuma os capítulos ou faça anotações livres, digitadas ou à mão.']
  },
  prayer: {
    title: 'Oração',
    summary: 'Guarde seus motivos e ore por alguns deles a cada dia.',
    steps: ['Em “Motivos”, cadastre pessoas e pedidos.', 'Em “Hoje”, escolha por quem orar e toque em “Orar agora”.', 'Escreva no diário e marque o que Deus respondeu.']
  },
  calendar: {
    title: 'Calendário',
    summary: 'Veja em um só lugar tudo o que tem data no app.',
    steps: ['Toque em um dia para ver o que há nele e em um item para abri-lo.', 'Em “Filtrar”, veja só um ou alguns tipos de data.', 'Ali mesmo, em “O que aparece”, escolha o que entra no calendário.']
  }
};

/**
 * @param {{icons: Record<string, string>, currentScreen: () => string, isBlocked: () => boolean}} options
 * `isBlocked` diz se o app ainda está abrindo; com outra janela aberta, a explicação também espera.
 */
export function createModuleIntro({ icons, currentScreen, isBlocked }) {
  let timer = 0, dialog = null, waiting = [];

  const readSeen = () => {
    try { const value = JSON.parse(localStorage.getItem(MODULE_INTROS_KEY)); return value && typeof value === 'object' && !Array.isArray(value) ? value : {}; } catch { return {}; }
  };
  const isSeen = screen => !MODULE_INTROS[screen] || Boolean(readSeen()[screen]);
  // Sem espaço para guardar, vale até fechar o app: a mesma explicação não volta a cada visita.
  const seenNow = new Set();
  const isOff = () => { try { return localStorage.getItem(OFF_KEY) === 'off'; } catch { return false; } };
  const isPending = screen => !isSeen(screen) && !seenNow.has(screen) && !isOff();
  function markSeen(screen) {
    seenNow.add(screen);
    if (isSeen(screen)) return;
    try { localStorage.setItem(MODULE_INTROS_KEY, JSON.stringify({ ...readSeen(), [screen]: new Date().toISOString() })); } catch { /* ver seenNow */ }
  }

  function show(screen) {
    const intro = MODULE_INTROS[screen];
    if (!intro || dialog) return;
    dialog = document.createElement('dialog');
    dialog.className = 'module-intro';
    dialog.dataset.module = screen;
    dialog.setAttribute('aria-labelledby', 'module-intro-title');
    dialog.innerHTML = `<form method="dialog">
      <span class="module-intro-icon" aria-hidden="true">${intro.icon || icons[screen] || ''}</span>
      <h2 id="module-intro-title">${intro.title}</h2>
      <p>${intro.summary}</p>
      <ol>${intro.steps.map(step => `<li>${step}</li>`).join('')}</ol>
      <button type="submit" class="primary" autofocus>Entendi</button>
      <small>Para rever: menu da conta, “Como funciona”.</small>
    </form>`;
    dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
    dialog.addEventListener('close', () => {
      dialog.remove();
      dialog = null;
      markSeen(screen);
      // O fechamento chega um instante depois: a pessoa já pode estar em outro módulo.
      const next = waiting.filter(item => item.screen === screen);
      waiting = waiting.filter(item => item.screen !== screen);
      if (currentScreen() === screen) for (const item of next) item.run();
      check();
    });
    document.body.append(dialog);
    dialog.showModal();
  }

  function check() {
    clearTimeout(timer);
    const screen = currentScreen();
    waiting = waiting.filter(item => item.screen === screen);
    if (dialog || !isPending(screen)) return;
    if (isBlocked() || document.querySelector('dialog[open]')) { timer = setTimeout(check, 200); return; }
    show(screen);
  }

  return {
    /** Chamado a cada troca de tela. */
    visit() {
      const available = Boolean(MODULE_INTROS[currentScreen()]);
      document.querySelectorAll('[data-module-intro]').forEach(button => { button.hidden = !available; });
      check();
    },
    /** Roda `run` já, ou depois que a explicação do módulo for fechada: o que abre janela ao entrar passa por aqui. */
    after(screen, run) {
      if (isPending(screen)) waiting.push({ screen, run });
      else run();
    },
    open: () => show(currentScreen())
  };
}
