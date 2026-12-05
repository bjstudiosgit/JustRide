@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul || goto neednode
node -e "const v=process.versions.node.split('.').map(Number);process.exit(v[0] > 24 || (v[0]===24 && v[1]>=12) ? 0 : 1)" || goto neednode
if not exist "node_modules\@electric-sql\pglite\package.json" (
  call npm ci --no-fund --no-audit
  if errorlevel 1 goto failed
)
if not exist "dist\index.html" (
  call npm run build
  if errorlevel 1 goto failed
)
echo Open the address displayed below in your browser. Ctrl+C stops the server.
call npm start
if errorlevel 1 goto failed
exit /b 0
:neednode
echo Install Node.js 24.12 or newer from https://nodejs.org/ and run this launcher again.
pause
exit /b 1
:failed
echo DirectRide could not start. See the error above.
pause
exit /b 1
