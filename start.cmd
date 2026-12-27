@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist "installer\menu.mjs" goto unzip
set "NODE=%~dp0node\node.exe"
if exist "%NODE%" goto run
set "NODE=node"
where node >nul 2>nul
if errorlevel 1 goto nonode
:run
"%NODE%" "installer\menu.mjs" %1
goto end
:unzip
echo 압축을 먼저 풀어 주세요. 압축 파일을 오른쪽 단추로 누르고 '압축 풀기'를 고릅니다.
goto end
:nonode
echo Node.js가 없습니다. 지금 여는 화면에서 내려받아 설치한 뒤 다시 열어 주세요.
start "" "https://nodejs.org/ko/download"
:end
pause
