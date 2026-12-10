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

- `id` deve ser único entre as Bíblias importadas e conter letras, números, hífen ou sublinhado. Ele pode coincidir com um código de API (por exemplo, `nvi`) para permitir que esta edição sirva como fallback offline dessa versão.
- `abbreviation` é opcional; `name`, `id` e `books` são obrigatórios.
- Cada livro tem um `id`, um `name` e capítulos. Use os identificadores canônicos de livro da API ABibliaDigital (`gn`, `ex`, `mt`, `jo`, `1co` etc.) para que referências e seletores correspondam. Nomes localizados de livros são aceitos.
- Cada capítulo tem um número positivo e uma lista `verses`; cada versículo tem um número positivo e `text` como string simples. Tags HTML são exibidas como texto, não executadas.
- Capítulos e versículos podem ser parciais. O aplicativo não completa lacunas.
- Os arquivos são guardados no IndexedDB deste navegador/dispositivo e não são enviados à nuvem. Limpar os dados do site pode removê-los; mantenha seu próprio backup.

## Comportamento das fontes

- **Usar API**: solicita textos à API. Não usa arquivos locais como fallback.
- **Usar apenas Bíblias importadas**: solicita somente os arquivos locais.
- **API com fallback para arquivos offline**: prefere a API e, se qualquer solicitação falhar, tenta a edição importada cujo `id` corresponda ao código da versão solicitada. Uma edição também pode ser selecionada diretamente como versão offline.

O arquivo pode ser preparado por você ou obtido de uma fonte que autorize expressamente o download e o uso pretendido. O Téleios não valida licenças.
