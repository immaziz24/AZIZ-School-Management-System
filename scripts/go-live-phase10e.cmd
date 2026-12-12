@echo off
cd /d "E:\AZIZ School Management System" || goto fail
call node scripts\apply-unified-phase10e.mjs || goto fail
call node --test tests\unified-phase10.test.mjs tests\unified-phase09.test.mjs tests\unified-phase08.test.mjs tests\unified-phase07.test.mjs tests\unified-phase06.test.mjs tests\unified-phase05.test.mjs tests\unified-phase04.test.mjs tests\unified-phase03.test.mjs tests\unified-phase02.test.mjs tests\served.test.mjs tests\tuition.test.mjs || goto fail
git add public scripts\apply-unified-phase10e.mjs scripts\go-live-phase10e.cmd || goto fail
git commit -m "Phase 10e: Account menu shows details for each kind of user; Super Admin uses its top-bar Account button" -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>" -m "Claude-Session: https://claude.ai/code/session_01J97sUHMMbrxownYehZGTrF" || goto fail
git push origin HEAD:main || goto fail
echo.
echo ALL DONE. Tell Claude: done.
goto :eof
:fail
echo.
echo STOPPED. Nothing after the failed step was run. Copy the last lines above and send them to Claude.
exit /b 1
