@echo off
cd /d "E:\AZIZ School Management System" || goto fail
call node scripts\apply-unified-phase01b.mjs || goto fail
call node --test tests\unified-phase01.test.mjs tests\served.test.mjs || goto fail
git add public tests\unified-phase01.test.mjs scripts\apply-unified-phase01b.mjs || goto fail
git commit -m "Hide Registration and Start free trial in the top bar when signed in" -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>" -m "Claude-Session: https://claude.ai/code/session_01J97sUHMMbrxownYehZGTrF" || goto fail
git push origin HEAD:main || goto fail
echo.
echo ALL DONE. Tell Claude: done.
goto :eof
:fail
echo.
echo STOPPED. Nothing after the failed step was run. Copy the last lines above and send them to Claude.
exit /b 1
