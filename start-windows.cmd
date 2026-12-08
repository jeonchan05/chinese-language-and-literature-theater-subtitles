@echo off
setlocal
cd /d "%~dp0" || goto failed
where.exe node.exe >nul 2>&1
if errorlevel 1 goto missing_node
node -e "const [major,minor]=process.versions.node.split('.').map(Number); if(major<22 || (major===22 && minor<12)) process.exit(1)"
if errorlevel 1 goto missing_node
if not exist "node_modules\.bin\electron.cmd" (
  call npm ci
  if errorlevel 1 goto failed
)
call npm start
if errorlevel 1 goto failed
exit /b 0
:missing_node
echo Install Node.js LTS 22.12 or later, then try again. See README.md.
pause
exit /b 1
:failed
echo Stage Cue could not start. Check the message above and see README.md.
pause
exit /b 1
