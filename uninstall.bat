@echo off
chcp 65001 >nul
setlocal
if "%PINBOARD_HOME%"=="" set "PINBOARD_HOME=%LOCALAPPDATA%\hermes\profiles\work"
echo.
echo   Pinboard 卸载 (目标: %PINBOARD_HOME%)
echo.
where hermes >nul 2>nul
if not errorlevel 1 call hermes plugins disable pinboard

if exist "%PINBOARD_HOME%\plugins\pinboard" rd /s /q "%PINBOARD_HOME%\plugins\pinboard"
if exist "%PINBOARD_HOME%\desktop-plugins\pinboard" rd /s /q "%PINBOARD_HOME%\desktop-plugins\pinboard"
if exist "%PINBOARD_HOME%\skills\pinboard" rd /s /q "%PINBOARD_HOME%\skills\pinboard"

echo   插件和面板已移除.
echo   你钉的内容还留着: %PINBOARD_HOME%\plugin-data\pinboard\pins.json
echo   不要了就直接删这个文件夹.
echo.
pause
