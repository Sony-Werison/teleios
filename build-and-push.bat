@echo off
cd /d "%~dp0"
echo Instalando dependencias...
call npm ci
if errorlevel 1 (echo ERRO: npm ci falhou && pause && exit /b 1)
echo Gerando bundle...
call npm run build
if errorlevel 1 (echo ERRO: build falhou && pause && exit /b 1)
echo Commitando bundle atualizado...
git add app.bundle.js
git commit -m "Update bundle"
git push
echo Pronto! Deploy iniciado na Vercel.
pause
