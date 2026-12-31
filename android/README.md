# Téleios para Android

App Android que abre o Téleios publicado (`BASE_URL` em `app/build.gradle.kts`) e acrescenta o que o navegador não oferece. É instalado por APK, fora da Play Store.

- **S Pen:** `PenInput.kt` lê o botão da caneta direto do sistema (inclusive as ações próprias da Samsung) e avisa a página, que usa a borracha. `InkOverlayView.kt` desenha a ponta do traço por cima da página enquanto ela não alcança a caneta.
- **Widgets:** Hoje, Leitura, Oração de hoje, Próximas pregações, Meus atalhos, Ações rápidas, Versículo do dia e Calendário. Mostram o último resumo enviado pela página (`android-widgets.js`), guardado só no aparelho e apagado ao sair da conta. O resumo já traz os próximos capítulos, as listas de oração e os versículos dos próximos 7 dias.
- **Marcar no widget:** leitura e oração são marcadas sem abrir o app. A marca fica no aparelho (`Store.kt`) e vai para a conta quando a página estiver aberta; ela confirma e o app esquece a marca.
- **Prévias dos widgets:** as imagens de `res/drawable-nodpi/preview_*.png` são os próprios widgets desenhados com dados de exemplo. Ao mudar o visual, troque-as pelas telas do teste `widgetsDesenham`.
- **Lembretes:** escolhidos em Configurações, dentro do app. Cada um só avisa quando há algo pendente.
- **Som de abertura:** toca sem esperar um toque.
- **`assets/shim.js`:** downloads, impressão, compartilhar e tela acesa.
- **Login do Google:** abre no navegador do aparelho e volta por `teleios://auth` com um código que só este app consegue trocar pela sessão.

A página e o app conversam por `window.TeleiosAndroid`, disponível apenas no endereço do Téleios (`android-app.js`, na raiz). Mudanças na página chegam sozinhas; mudanças nesta pasta pedem um APK novo.

## Gerar uma versão

1. Aumente `versionCode` e `versionName` em `app/build.gradle.kts`.
2. O workflow **App Android** testa no emulador e guarda o APK sem assinatura e as telas nos artefatos da execução.
3. Assine com a chave do app: `zipalign -p 4 teleios-sem-assinatura.apk alinhado.apk && apksigner sign --ks teleios.jks --out teleios.apk alinhado.apk`.

A chave **não** fica no repositório, que é público. Sem ela, o Android não aceita atualizar o app já instalado: seria preciso desinstalar antes.
