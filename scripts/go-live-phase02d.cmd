@echo off
cd /d "E:\AZIZ School Management System" || goto fail
call node scripts\apply-unified-phase02d.mjs || goto fail
call node --test tests\unified-phase02.test.mjs tests\served.test.mjs tests\tuition.test.mjs || goto fail
echo === deploying the gateway so it knows the new functions ===
call firebase deploy --only functions:institutionApi --project aziz-school-management-system || goto fail
git add public tests\unified-phase02.test.mjs scripts\apply-unified-phase02d.mjs || goto fail
git commit -m "Student dialog shows guardian, mobile and ID; gateway redeployed" -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>" -m "Claude-Session: https://claude.ai/code/session_01J97sUHMMbrxownYehZGTrF" || goto fail
git push origin HEAD:main || goto fail
echo.
echo ALL DONE. Tell Claude: done.
goto :eof
:fail
echo.
echo STOPPED. Nothing after the failed step was run. Copy the last lines above and send them to Claude.
exit /b 1
