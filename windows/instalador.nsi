; Instalador do Téleios: só para a pessoa que instala, sem pedir senha de administrador.
Unicode true
!include MUI2.nsh
!include x64.nsh
!include FileFunc.nsh
!ifndef VERSAO
  !define VERSAO 1.0.0
!endif
!define CHAVE "Software\Microsoft\Windows\CurrentVersion\Uninstall\Teleios"
!define PROTOCOLO "Software\Classes\teleios"

Name "Téleios"
OutFile "out\Teleios-Instalador.exe"
InstallDir "$LOCALAPPDATA\Programs\Teleios"
InstallDirRegKey HKCU "${CHAVE}" "InstallLocation"
RequestExecutionLevel user
SetCompressor /SOLID lzma
ManifestDPIAware true
VIProductVersion "${VERSAO}.0"
VIAddVersionKey "ProductName" "Téleios"
VIAddVersionKey "FileDescription" "Instalador do Téleios"
VIAddVersionKey "FileVersion" "${VERSAO}"
VIAddVersionKey "ProductVersion" "${VERSAO}"
VIAddVersionKey "LegalCopyright" "Téleios"

!define MUI_ICON teleios.ico
!define MUI_UNICON teleios.ico
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\Teleios.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Abrir o Téleios"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "PortugueseBR"

; Pede para o app fechar (ele guarda os dados antes) e só força se passar do tempo.
!macro FECHAR un
Function ${un}FecharApp
  StrCpy $1 0
  ReadEnvStr $2 USERNAME
  ${Do}
    ClearErrors
    ${IfNot} ${FileExists} "$INSTDIR\Teleios.exe"
      Return
    ${EndIf}
    FileOpen $0 "$INSTDIR\Teleios.exe" a
    ${IfNot} ${Errors}
      FileClose $0
      Return
    ${EndIf}
    ${If} $1 < 16
      nsExec::Exec 'taskkill /IM Teleios.exe /FI "USERNAME eq $2"'
    ${Else}
      nsExec::Exec 'taskkill /F /T /IM Teleios.exe /FI "USERNAME eq $2"'
    ${EndIf}
    Pop $0
    Sleep 500
    IntOp $1 $1 + 1
  ${LoopUntil} $1 > 20
FunctionEnd
!macroend
!insertmacro FECHAR ""
!insertmacro FECHAR "un."

Section
  Call FecharApp
  SetOutPath "$INSTDIR"
  File "out\app\Teleios.exe"
  File "out\app\Teleios.exe.config"
  File "out\app\Microsoft.Web.WebView2.Core.dll"
  File "out\app\Microsoft.Web.WebView2.WinForms.dll"
  File "WebView2-LICENSE.txt"
  File /r "out\app\runtimes"
  WriteUninstaller "$INSTDIR\Desinstalar.exe"

  CreateShortcut "$SMPROGRAMS\Téleios.lnk" "$INSTDIR\Teleios.exe"
  CreateShortcut "$DESKTOP\Téleios.lnk" "$INSTDIR\Teleios.exe"

  ; teleios://auth traz de volta o login do Google feito no navegador.
  WriteRegStr HKCU "${PROTOCOLO}" "" "URL:Téleios"
  WriteRegStr HKCU "${PROTOCOLO}" "URL Protocol" ""
  WriteRegStr HKCU "${PROTOCOLO}\DefaultIcon" "" "$INSTDIR\Teleios.exe,0"
  WriteRegStr HKCU "${PROTOCOLO}\shell\open\command" "" '"$INSTDIR\Teleios.exe" "%1"'

  WriteRegStr HKCU "${CHAVE}" "DisplayName" "Téleios"
  WriteRegStr HKCU "${CHAVE}" "DisplayVersion" "${VERSAO}"
  WriteRegStr HKCU "${CHAVE}" "Publisher" "Téleios"
  WriteRegStr HKCU "${CHAVE}" "DisplayIcon" "$INSTDIR\Teleios.exe"
  WriteRegStr HKCU "${CHAVE}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${CHAVE}" "UninstallString" '"$INSTDIR\Desinstalar.exe"'
  WriteRegStr HKCU "${CHAVE}" "QuietUninstallString" '"$INSTDIR\Desinstalar.exe" /S'
  WriteRegDWORD HKCU "${CHAVE}" "NoModify" 1
  WriteRegDWORD HKCU "${CHAVE}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKCU "${CHAVE}" "EstimatedSize" "$0"
SectionEnd

Section Uninstall
  Call un.FecharApp
  Delete "$INSTDIR\Teleios.exe"
  Delete "$INSTDIR\Teleios.exe.config"
  Delete "$INSTDIR\Microsoft.Web.WebView2.Core.dll"
  Delete "$INSTDIR\Microsoft.Web.WebView2.WinForms.dll"
  Delete "$INSTDIR\WebView2-LICENSE.txt"
  Delete "$INSTDIR\Desinstalar.exe"
  RMDir /r "$INSTDIR\runtimes"
  RMDir "$INSTDIR"
  Delete "$SMPROGRAMS\Téleios.lnk"
  Delete "$DESKTOP\Téleios.lnk"
  DeleteRegKey HKCU "${PROTOCOLO}"
  DeleteRegKey HKCU "${CHAVE}"
  MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "Apagar também a sessão e os dados guardados neste computador?$\n$\nO que já foi sincronizado continua na sua conta." /SD IDNO IDNO fim
    RMDir /r "$LOCALAPPDATA\Teleios"
  fim:
SectionEnd
