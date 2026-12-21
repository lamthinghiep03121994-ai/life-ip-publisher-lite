@echo off
pushd "%~dp0..\.." || exit /b 1
node scripts\open.mjs
if errorlevel 1 pause
popd
