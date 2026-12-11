# Análise REA: estudo de palavras no Logos Bible

Data da coleta: 10 de dezembro de 2026. Alvo informado: `C:\Users\perei\AppData\Local\Logos`.

## Escopo e método

O REA inspecionou metadados PE/.NET e tabelas gerenciadas dos arquivos instalados; nenhum assembly foi carregado ou executado. A inspeção do diretório cobriu 15.950 entradas (952 arquivos sondados). O executável `System/Logos.exe` tem SHA-256 `78f23940f36fad69ddf02e757d91f6c7c9b59805b748ba5939b201c6b1a866b7` e não declara diretório CLI nem metadados gerenciados, portanto a implementação da interface não pode ser atribuída a ele a partir desta análise.

**Limitação de runtime:** a tentativa de inventário da interface falhou: o host nativo do Windows não estava disponível e o host do navegador estava indisponível, inclusive após reinicializar o controle. Não houve observação interativa de Logos. Logo, não se afirma que cada assembly listado abaixo é acionado por uma tela específica, nem que os contratos instalados correspondem à versão atualmente executada.

## Evidência estática observada

| Recurso investigado | Evidência instalada e fato confirmado | O que a evidência não prova |
|---|---|---|
| Interlinear | `System/Faithlife.BibleComparisonApi.v1.dll` contém DTOs `InterlinearComparisonColumnDto`, `InterlinearComparisonRowDto` e `InterlinearComparisonSegmentDto`; strings incluem `interlinearContent`, `nestedInterlinearContent`, `verseContent`, direção `ltr`/`rtl`. SHA-256 `b078108665ede34a55b96d93361c3358bcddc8c91d5ebefe90dbd996144e2d00`, assembly v1.7.0.0, MVID `3498db2b-1934-459c-b5f2-863666d5152f`. Evidência REA: `ev_4493b6fef8f5b8d9bd743af9cfad8f0b6d3f5b2a6321161a928b91f79443b990`. | Não prova renderização, alinhamento visual, idiomas, filtros disponíveis, nem que comparação interlinear seja o mesmo recurso do interlinear inline. |
| Busca bíblica | `System/Faithlife.LibrarySearchApi.v1.dll` inclui `BibleSearchRequestDto` e `BibleSearchResponseDto`; `System/Faithlife.FuzzyBibleSearchApi.v1.dll` expõe `SearchAsync`, `AdvancedSearchAsync` e resultados `HitDto`, além de opções de tamanho de resultado como versículo/parágrafo/perícope. Biblioteca de busca v5.29.0.0, SHA-256 `ddc4c3525e84ed683a01bde718de7bef8fb295506040f338d40da5130128663a`. Evidência REA da biblioteca: `ev_56e9c442cc33ce773a41e9b033653d3bd15ce4fddcbad862f41e0948873371b1`; da busca fuzzy: `ev_b605579e9198308ee7917b50b4a86c4c45e106056816b9cf79a6367dce81f001`. | Não prova ranking, stemming, filtros da interface, indexação usada numa consulta concreta ou se busca fuzzy está habilitada para o corpus do usuário. |
| Busca morfológica | `System/Faithlife.MorphSearchApi.v1.dll` declara `IMorphSearchApi`: operações `GetResources`, `GetOptions`, `ExecuteQuery` e `Autocomplete`; DTOs incluem `QueryDto`, `ConstraintDto`, `CompositeConstraintDto`, `MorphFieldDto`, `LemmaDto`, `SegmentQueryDto`, `RefinementDto` e resultados de segmentos. Strings de domínio incluem `surface`, `lemma`, `root`, `language`, `morphFieldKind`, `agreement`, `proximity`, `and`, `or`, `order`. v1.3.0.0, SHA-256 `e613100933ea198dff1d5a66858d347f5da8d8b8f8c855f1b1da5524efc3ae6f`. Evidência REA: `ev_e7fa1e6b869fe77c41f503f2aade3b23829b512799b0ca9e020e1681fc4f8694`. | Não prova a gramática completa da consulta, o significado operacional de cada operador ou qual base morfológica está instalada/ativada. |
| Painel/contexto da palavra | `System/Faithlife.BibleBrowserHost.dll` e `System/Faithlife.BibleStudySearchPanel.dll` existem; o primeiro tem 2 tipos e um método gerenciado, o segundo 267 tipos e 2.173 métodos. `System/Faithlife.MorphGridHost.dll` e `System/Logos.InterlinearDocumentServices.dll` também existem. | Nomes e tamanho não provam layout, gesto de abertura, campos exibidos ou relação direta com o painel de palavra. `InterlinearDocumentServices` sugere também modelos de documentos interlineares do usuário; não foi equiparado ao interlinear de leitura. |

Outros contratos relacionados: `Faithlife.BibleComparisonApi.v1.dll` possui `GetComparison`/`GetComparisonV2` e configurações `ignoreCase`, `ignorePunctuation`, `ignoreMarks`; o serviço inclui segmentos e conteúdo de versículo. `Faithlife.MorphSearchApi.v1.dll` possui rotas de API `/getResources`, `/getOptions`, `/executeQuery`, `/autocomplete`. A busca fuzzy declara `/search` e `/advancedSearch` com `q`, `limit`, `offset`, `size` e `language`. Os nomes e literais são observações dos metadados/string literals dos assemblies, não chamadas de rede capturadas.

## Fluxos de dados que podem ser sustentados pela evidência

1. **Busca bíblica:** entrada de consulta e parâmetros de paginação/escopo (`q`, `limit`, `offset`, `size`, `language`) → pedido a API com DTOs → resposta de hits/resultados. Isto é derivado dos nomes de DTOs e literais de API; algoritmo de ranking, normalização, filtros reais e payload de uma sessão não foram observados.
2. **Busca morfológica:** seleção de recurso/opções e uma árvore de consulta formada por condições/composições → execução por `ExecuteQuery` e/ou sugestões por `Autocomplete` → resultados segmentados, refinamentos e resumos. A presença dos tipos/campos é confirmada; a semântica específica de cada campo além dos nomes é desconhecida.
3. **Comparação/interlinear estruturado:** referência e opções de comparação → endpoint de comparação → versículos, segmentos de diferença e, quando solicitado, conteúdo de interlinear aninhado/por coluna ou linha. A presença de `reference`, `limit`, flags de ignorar diferenças e DTOs de linha/coluna/segmento é confirmada pelos metadados/literais; a transformação e layout de runtime não.
4. **Informação de palavra:** há assemblies de navegador, busca de estudo e recursos morfológicos que são candidatos a compor esse fluxo. A sequência de interação e o conteúdo do painel continuam **não observados**, portanto não são descritos como fato.

## Implementação independente no Téleios

A interface foi implementada sem reutilizar código, textos bíblicos, imagens, índices ou payload proprietário do Logos:

- A busca trabalha exclusivamente sobre Bíblias importadas no IndexedDB local, com texto, versão, livro, e modo de correspondência (palavra inteira, expressão delimitada ou substring); limita a exibição aos primeiros 200 hits. Normaliza caixa e diacríticos. Não indexa/consulta API remota.
- A pesquisa por lema, morfologia e identificador Strong só examina esses campos opcionais quando importados; não infere morfologia do texto traduzido.
- A visualização interlinear mostra tokens em ordem importada e permite alternar forma original, transliteração, glossário, lema e morfologia. Os valores não são sintetizados nem corrigidos pelo aplicativo.
- Clique em palavra no texto abre informações lexicais se coincidirem com a superfície de um token da edição offline; caso contrário informa que os dados não existem naquela edição.
- O formato de importação e limitações estão descritos em [offline-bible-json-format.md](./offline-bible-json-format.md).

## Conclusão e hipóteses

**Comprovado:** assemblies de APIs e hosts associados à comparação bíblica estruturada, pesquisa geral/fuzzy, pesquisa morfológica e interlinear estão presentes na instalação inspecionada. Os tipos e literais acima demonstram contratos e vocabulário técnico existentes na build analisada.

**Hipótese, não fato:** que a pesquisa fuzzy, a Morph Grid, o interlinear de comparação e o painel de informação da palavra estejam integrados em um único fluxo de leitura ou compartilhem um mesmo índice/serviço. Uma inspeção viva das telas, uma captura de rede controlada ou documentação pública do fornecedor seria necessária para confirmar isso.

**Cobertura limitada:** metadata/CIL foi lido de assemblies específicos, não houve execução, tráfego de rede, análise de corpus, inspeção de licenças, nem inspeção do estado autenticado/recursos adquiridos da conta Logos. Tokens e índices de assemblies são específicos à build e não devem ser tratados como estáveis.
