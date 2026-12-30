#!/usr/bin/env bash
# Gera out/Teleios-Instalador.exe. Precisa do .NET SDK 8 e do NSIS; roda em Linux ou Windows.
set -euo pipefail
cd "$(dirname "$0")"
rm -rf out
dotnet build Teleios.csproj -c Release -o out/app
versao="$(sed -n 's:.*<Version>\(.*\)</Version>.*:\1:p' Teleios.csproj)"
makensis -V2 -INPUTCHARSET UTF8 -DVERSAO="$versao" instalador.nsi
