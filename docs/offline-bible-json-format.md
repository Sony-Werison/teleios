# Formato de Bíblia offline do Téleios

O Téleios aceita arquivos UTF-8 JSON com o formato `teleios-bible`, versão `1`. O arquivo deve conter somente texto que você tem direito de usar. O aplicativo não fornece nem redistribui traduções protegidas.

```json
{
  "format": "teleios-bible",
  "version": 1,
  "id": "minha-biblia",
  "name": "Minha Bíblia",
  "abbreviation": "MIN",
  "language": "pt-BR",
  "license": "Minha cópia licenciada",
  "books": [
    {
      "id": "jo",
      "name": "João",
      "chapters": [
        {
          "number": 3,
          "verses": [
            { "number": 16, "text": "Texto do versículo autorizado pelo usuário." }
          ]
        }
      ]
    }
  ]
}
```

## Regras

- `id` deve ser único entre as Bíblias importadas e conter letras, números, hífen ou sublinhado. Para as edições nativas, use a sigla no `id` ou em `abbreviation` para exibir o nome oficial.
- `abbreviation` é opcional; `name`, `id` e `books` são obrigatórios. Os códigos conhecidos recebem o nome oficial e os metadados editoriais cadastrados no app.
- Cada livro tem um `id`, um `name` e capítulos. Use identificadores canônicos como `gn`, `ex`, `mt`, `jo`, `1co` etc. para que referências e seletores correspondam. Nomes localizados também são aceitos.
- Cada capítulo tem um número positivo e uma lista `verses`; cada versículo tem um número positivo e `text` como string simples. Tags HTML são exibidas como texto, não executadas.
- Capítulos e versículos podem ser parciais. O aplicativo não completa lacunas.
- Os arquivos são mantidos no IndexedDB para leitura offline. Se você entrar na conta e acionar a sincronização, os arquivos são enviados à área privada do seu usuário no Supabase Storage e baixados nos demais dispositivos. Não são publicados nem compartilhados com outros usuários. Limpar os dados do site pode remover a cópia local; mantenha seu próprio backup.

## Fonte do texto e sincronização


Além de arquivos JSON individuais, a importação aceita um ZIP com até 20 arquivos `.json`, incluindo arquivos dentro de subpastas. Cada edição deve ter no máximo 6 MiB descompactada e o ZIP deve conter até 64 MiB no total. Arquivos que não estejam no formato `teleios-bible` v1 são rejeitados sem interromper as outras edições válidas.

O leitor usa somente os arquivos JSON nativos importados ou baixados da conta; não consulta API bíblica. Importe vários arquivos de uma vez. Ao entrar em uma conta, as cópias sincronizadas são baixadas para IndexedDB; ao importar com sessão ativa, o app solicita o aceite dos direitos autorais e sincroniza os arquivos para aquela conta privada. Também é possível usar **Sincronizar com minha conta** nas configurações.

O bucket `teleios-private-bibles` deve ser privado. A migration `supabase/migrations/20261210000000_private_bible_library.sql` cria o bucket com limite por arquivo de 6 MiB e políticas RLS que restringem leitura e gravação ao usuário autenticado dono da pasta. Aplique-a ao projeto Supabase antes de sincronizar.

Antes de ler ou enviar pela primeira vez uma Bíblia importada, o Téleios solicita o aceite de um aviso de direitos autorais. O aceite fica registrado para a conta e pode ser revisto ou revogado nas configurações de dados e sincronização. Metadados de ano/editora são informativos e não verificam a licença do arquivo.

O arquivo pode ser preparado por você ou obtido de uma fonte que autorize expressamente o download e o uso pretendido. O Téleios não valida licenças.

## Interlinear e dados lexicais opcionais

O leitor pode pesquisar offline o texto dos arquivos importados. Para uma visualização interlinear ou informações morfológicas, cada versículo pode incluir `words`, um array de objetos alinhados à ordem de leitura. O app não gera nem completa esses dados. Use somente conteúdo cuja licença permita este uso.

```json
{
  "number": 16,
  "text": "Texto do versículo autorizado pelo usuário.",
  "words": [
    {
      "surface": "palavra no texto",
      "original": "forma no idioma original",
      "transliteration": "transliteração",
      "lemma": "lema",
      "gloss": "glossário breve",
      "morphology": "código morfológico",
      "strong": "identificador lexical opcional"
    }
  ]
}
```

Todos os campos de `words` são opcionais e preservados na importação. `surface` deve corresponder a uma forma do texto para que o clique no texto a encontre; `original`, `transliteration`, `lemma`, `gloss`, `morphology`, `strong`, `grammar`, `grammarCode` e `pronunciation` são exibidos somente quando fornecidos. O índice de palavra é a posição no array e não é recalculado pelo aplicativo.

A busca atual é local após normalizar maiúsculas/minúsculas e acentos. Pode pesquisar o texto ou os campos `lemma`, `morphology` e `strong` fornecidos por `words`. “Palavra inteira” e “Expressão exata” exigem limites de letras/números; “Contém” pesquisa substring. A busca percorre os versículos nos arquivos importados, mostra no máximo 200 resultados e não pesquisa o catálogo remoto da API.
