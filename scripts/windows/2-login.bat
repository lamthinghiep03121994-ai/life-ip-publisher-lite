@echo off
pushd "%~dp0..\.." || exit /b 1
node src\hub.mjs login
if errorlevel 1 pause
popd
