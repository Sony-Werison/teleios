# Téleios para Windows

App para Windows 10 e 11 que abre o Téleios publicado (`Program.Base`) em janela própria, usando o WebView2 (o motor do Edge, que já vem no Windows 11 e nos Windows 10 atualizados).

- **Login do Google:** abre no navegador da pessoa e volta por `teleios://auth` com um código que só este app consegue trocar pela sessão. O instalador registra esse endereço.
- **Janela:** lembra tamanho, posição e zoom; a barra de título acompanha o tema; os links externos abrem no navegador.
- **Outra janela:** uma aba levada para fora (`window.open` do próprio Téleios) abre em outra janela do app, com a mesma conta. O app encerra quando a última fecha.
- **Dados:** ficam em `%LocalAppData%\Teleios`. O desinstalador pergunta se deve apagá-los.
- **`shim.js`:** cria `window.TeleiosWindows`, por onde a página e o app conversam (`android-app.js`, na raiz).

Mudanças na página chegam sozinhas; mudanças nesta pasta pedem um instalador novo.

## Gerar uma versão

1. Aumente `Version` em `Teleios.csproj`.
2. Rode `./gerar.sh`, que cria `out/Teleios-Instalador.exe`. O workflow **App Windows** faz o mesmo, instala o resultado em um Windows e roda `teste.cjs`.

O instalador não tem assinatura digital, então o SmartScreen avisa ao abrir. Quem instala uma versão nova por cima mantém a conta e os dados.
