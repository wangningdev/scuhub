@echo off
cd /d "%~dp0..\.."
node ops\browser-source-helper\run.mjs --watch
pause
