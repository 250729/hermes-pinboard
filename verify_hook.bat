@echo off
chcp 65001 >nul
setlocal
set "HOME_DIR=%LOCALAPPDATA%\hermes\profiles\work"
if not "%PINBOARD_HOME%"=="" set "HOME_DIR=%PINBOARD_HOME%"
echo.
echo   起一个一次性会话, 看模型能不能报出你钉的那条标题...
echo.
hermes -z "只回答一句: 把你收到的置顶板里所有 pin 的标题列出来, 用逗号隔开; 没有就回答 无"
echo.
echo   答出来了 = 注入生效 (模型没读过那个文件)
echo   答"没有看到置顶板" 的话, 依次检查:
echo     - hermes plugins list  里 pinboard 是否 enabled
echo     - %HOME_DIR%\plugin-data\pinboard\pins.json 是否存在, enabled 是否 true
echo.
pause
