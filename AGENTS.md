# Diretrizes do projeto

## Referências visuais

Ao criar ou alterar a interface do Canvas Bíblico, considere estas referências de soluções visuais:

- [SaaS UI](https://www.saasui.design/) — padrões de layout e fluxos de produtos SaaS, dashboards e interfaces de trabalho.
- [shadcn/ui](https://ui.shadcn.com/) — componentes, estados, acessibilidade e composição de interfaces.
- [21st.dev](https://21st.dev/) — ideias de componentes e interações visuais contemporâneas.

### Como consultá-las

1. Para mudanças visuais relevantes, identifique primeiro a tela, o fluxo e a necessidade do usuário no Canvas Bíblico.
2. Consulte as referências em busca de padrões pertinentes à necessidade (por exemplo, navegação e estrutura no SaaS UI; controles e estados no shadcn/ui; componentes e microinterações no 21st.dev). Use-as como inspiração direcionada, não como requisito de visitar todas as três em cada ajuste pequeno.
3. Compare alternativas e escolha padrões que se encaixem no contexto do estudo bíblico, na arquitetura existente e na identidade visual do produto.
4. Adapte o padrão ao código existente; não copie páginas ou componentes cegamente. Preserve linguagem clara em português, hierarquia visual, consistência entre telas, acessibilidade, responsividade e suporte aos temas claro e escuro.
5. Ao concluir alterações substanciais, confira a interface nos tamanhos de tela e estados relevantes e ajuste espaçamento, contraste, foco, hover, carregamento, vazio e erro quando aplicável.
6. Se as referências estiverem indisponíveis ou não oferecerem um padrão útil, siga o sistema visual existente e registre a decisão quando ela afetar uma escolha importante.

Estas referências orientam decisões visuais; não substituem requisitos específicos do usuário nem as convenções e dependências já adotadas pelo repositório.

## Codificação de texto

- Preserve arquivos de interface, código, JSON e CSS em UTF-8. Em Windows, evite passar texto com acentos por pipes do PowerShell para processos que usem a página de código local; prefira `apply_patch` ou gravação explícita com `utf8`.
- Ao gerar ou editar conteúdo com acentos, valide o texto lido de volta do arquivo (e não apenas sua aparência no terminal, que pode usar outra codificação).
- Não substitua letras acentuadas nem símbolos por `?` ou pelo caractere de substituição `�`. Um ponto de interrogação literal só deve aparecer quando fizer parte intencional do texto.

## Prévias na Vercel

- Pushes em branches de trabalho não geram prévia, para poupar o limite diário de publicações. Não informe um link de prévia sem conferir que ele existe.
- Quando a pessoa quiser testar antes do merge, siga "Publicações na Vercel" no `README.md`.
