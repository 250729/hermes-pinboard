@echo off
chcp 65001 >nul
setlocal
set "SRC=%~dp0"
if "%PINBOARD_HOME%"=="" set "PINBOARD_HOME=%LOCALAPPDATA%\hermes\profiles\work"
set "ROOT_HOME=%PINBOARD_HOME%\..\.."

echo.
echo   Pinboard 置顶板 - 安装
echo   目标 agent : %PINBOARD_HOME%
echo   应用根目录 : %ROOT_HOME%
echo.

if not exist "%PINBOARD_HOME%" (
  echo   [错误] 找不到 %PINBOARD_HOME%
  echo   如果你的 agent 不叫 work, 先设置 PINBOARD_HOME 再双击本文件.
  pause
  exit /b 1
)

echo   [1/4] agent 侧插件 hook + 后端 ...
xcopy "%SRC%plugin\pinboard" "%PINBOARD_HOME%\plugins\pinboard\" /E /I /Y >nul
if errorlevel 1 goto fail

echo   [2/4] 桌面板 -^> profile ...
xcopy "%SRC%desktop\pinboard" "%PINBOARD_HOME%\desktop-plugins\pinboard\" /E /I /Y >nul
if errorlevel 1 goto fail

echo   [3/4] 桌面板 -^> 应用根目录, 渲染层是从这里加载的 ...
xcopy "%SRC%desktop\pinboard" "%ROOT_HOME%\desktop-plugins\pinboard\" /E /I /Y >nul
if errorlevel 1 goto fail

echo   [4/4] skill ...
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
echo   装好了. 面板会在几秒内自己出现在对话区顶部;
echo   没出来的话, 桌面应用按 Ctrl+K 选 Reload desktop plugins.
echo.
pause
exit /b 0

:fail
echo   [错误] 复制失败, 检查目标目录是否被占用.
pause
exit /b 1
