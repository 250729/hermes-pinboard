@echo off
chcp 65001 >nul
setlocal
set "SRC=%~dp0"
if "%PINBOARD_HOME%"=="" set "PINBOARD_HOME=%LOCALAPPDATA%\hermes\profiles\work"

echo.
echo   Pinboard 置顶板 - 安装
echo   目标 agent: %PINBOARD_HOME%
echo.

if not exist "%PINBOARD_HOME%" (
  echo   [错误] 找不到 %PINBOARD_HOME%
  echo   如果你的 agent 不叫 work, 先设置 PINBOARD_HOME 再双击本文件.
  pause
  exit /b 1
)

echo   [1/3] agent 侧插件 hook + 后端 ...
xcopy "%SRC%plugin\pinboard" "%PINBOARD_HOME%\plugins\pinboard\" /E /I /Y >nul
if errorlevel 1 goto fail

echo   [2/3] 桌面板 ...
xcopy "%SRC%desktop\pinboard" "%PINBOARD_HOME%\desktop-plugins\pinboard\" /E /I /Y >nul
if errorlevel 1 goto fail

echo   [3/3] skill ...
if exist "%SRC%skill\pinboard" xcopy "%SRC%skill\pinboard" "%PINBOARD_HOME%\skills\pinboard\" /E /I /Y >nul

echo.
where hermes >nul 2>nul
if errorlevel 1 (
  echo   [提示] 没找到 hermes 命令, 请手动执行: hermes plugins enable pinboard
) else (
  echo   启用插件 ...
  call hermes plugins enable pinboard
)

echo.
echo   装好了. 接下来:
echo     1) 桌面应用按 Ctrl+K, 选 Reload desktop plugins
echo     2) 对话区顶部会出现 置顶板 面板
echo     3) 点面板右上角的 钉一条, 写下你要守住的内容
echo.
pause
exit /b 0

:fail
echo   [错误] 复制失败, 检查目标目录是否被占用.
pause
exit /b 1
