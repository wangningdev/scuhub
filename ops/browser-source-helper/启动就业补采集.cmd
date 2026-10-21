@echo off
cd /d "%~dp0..\.."
node ops\browser-source-helper\career-local.mjs --watch
pause
