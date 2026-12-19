@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 24 LTS from https://nodejs.org/ and reopen this launcher.
  pause
  exit /b 1
)
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 22 ? 0 : 1)"
if errorlevel 1 (
  echo Please install Node.js 24 LTS.
  pause
  exit /b 1
)
if not defined PORT set "PORT=4317"
set "TS_IP="
where tailscale.exe >nul 2>nul
if not errorlevel 1 (
  for /f "tokens=1" %%i in ('tailscale.exe ip -4 2^>nul') do if not defined TS_IP set "TS_IP=%%i"
)
if defined TS_IP (
  if not defined HOST set "HOST=0.0.0.0"
  if not defined VEIL_HOSTS set "VEIL_HOSTS=%TS_IP%"
  echo Tailscale detected: http://%TS_IP%:%PORT%
)
node -e "const s=require('node:net').createServer();s.on('error',e=>{console.error('Cannot start VEIL on port',process.env.PORT,e.code);process.exit(1)});s.listen(Number(process.env.PORT),process.env.HOST||'127.0.0.1',()=>s.close())"
if errorlevel 1 (
  echo If VEIL is already running, stop it with Ctrl+C before restarting.
  pause
  exit /b 1
)
if not exist "node_modules\.bin\vite.cmd" (
  call npm.cmd ci
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
where npm.cmd >nul 2>nul
if errorlevel 1 (
  node node_modules\vite\bin\vite.js build
) else (
  call npm.cmd run build
)
if errorlevel 1 (
  echo Build failed. VEIL was not started.
  pause
  exit /b 1
)
echo Keep this window open while using VEIL. Press Ctrl+C to stop.
node scripts/launch.mjs --open
if errorlevel 1 (
  pause
  exit /b 1
)
