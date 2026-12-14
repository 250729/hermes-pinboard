@echo off
chcp 65001 >nul
setlocal
set "DATA=%LOCALAPPDATA%\hermes\profiles\work\plugin-data\pinboard"
if not "%PINBOARD_HOME%"=="" set "DATA=%PINBOARD_HOME%\plugin-data\pinboard"
echo.
echo   置顶板注入流水 (最后 8 条)
echo   来源: %DATA%\hook.log
echo   ------------------------------------------------------------
if exist "%DATA%\hook.log" (
  powershell -NoProfile -Command "Get-Content -LiteralPath '%DATA%\hook.log' -Tail 8"
) else (
  echo   [没有 hook.log] 插件还没注入过任何东西.
)
echo   ------------------------------------------------------------
echo.
echo   怎么读:
echo     full:first_turn   本会话第一次贴全文
echo     full:reinject     压缩后 / 点了立即重贴
echo     reminder          平时每轮那句短提醒
echo     compact_marked    检测到压缩, 下一轮会重贴
echo.
echo   注意: 不要拿"模型能不能说出标题"当证据 ——
echo   agent 装着 pinboard skill, 知道文件在哪, 会自己读文件回答.
echo   只有 hook.log 里的记录才是真的注入. 看 chars 和 pins 两个字段.
echo.
pause
