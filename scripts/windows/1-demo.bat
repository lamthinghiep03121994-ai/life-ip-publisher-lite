@echo off
pushd "%~dp0..\.." || exit /b 1
node src\demo.mjs
if errorlevel 1 pause
popd
