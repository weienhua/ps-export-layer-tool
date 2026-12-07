@echo off
cd /d "%~dp0"
set DATADIR=%APPDATA%\ps-export-layer-tool-photocraft
if not exist "%DATADIR%" mkdir "%DATADIR%"
set WORKDIR=%USERPROFILE%\Documents\ArtCraft\Agents\PhotoCraft\ps-export-layer-tool
if not exist "%WORKDIR%" mkdir "%WORKDIR%"
set PC_EXE=D:\PhotoCraft\photocraft.exe
if not exist "%PC_EXE%" set PC_EXE=C:\Program Files\PhotoCraft\photocraft.exe
if not exist "%PC_EXE%" set PC_EXE=C:\Program Files (x86)\PhotoCraft\photocraft.exe
if not exist "%PC_EXE%" (
  echo 未找到 PhotoCraft，请修改本脚本里的 PC_EXE 路径。
  pause
  exit /b 1
)
echo 正在启动 PhotoCraft 控制通道（端口 7878）...
start "" "%PC_EXE%" --control 7878 --control-token-file "%DATADIR%\control.token" --automation-write-root "%WORKDIR%"
