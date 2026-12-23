@echo off
cd /d "E:\AZIZ School Management System" || goto fail
call node scripts\apply-unified-phase04b.mjs || goto fail
call node --test tests\unified-phase03.test.mjs tests\unified-phase04.test.mjs tests\served.test.mjs || goto fail
git add public scripts\apply-unified-phase04b.mjs || goto fail
git commit -m "Sessions page: remove stray null text; Promotion suggests next class" -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>" -m "Claude-Session: https://claude.ai/code/session_01J97sUHMMbrxownYehZGTrF" || goto fail
git push origin HEAD:main || goto fail
echo.
echo ALL DONE. Tell Claude: done.
goto :eof
:fail
echo.
echo STOPPED. Nothing after the failed step was run. Copy the last lines above and send them to Claude.
exit /b 1
