@echo off
cd /d "%~dp0web"
if not exist .env (
  echo Falta o arquivo web\.env. Copie o .env.example e preencha com os dados do Supabase.
  pause
  exit /b 1
)
call npm install || goto erro
echo Abra http://localhost:5173 no navegador. Para parar, feche esta janela.
call npm run dev
exit /b 0
:erro
echo Deu erro no npm install. Confira se o Node.js esta instalado (node -v).
pause
exit /b 1
