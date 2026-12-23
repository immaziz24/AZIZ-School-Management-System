@echo off
cd /d "E:\AZIZ School Management System" || goto fail
call node scripts\apply-unified-phase03.mjs || goto fail
call node --test tests\unified-phase03.test.mjs tests\unified-phase02.test.mjs tests\served.test.mjs tests\tuition.test.mjs tests\rulesbudget.test.mjs tests\mark5-security.test.mjs || goto fail
echo === deploying the 8 session functions and the gateway ===
call firebase deploy --only functions:tuitionSessionList,functions:tuitionSessionGet,functions:tuitionSessionSave,functions:tuitionSessionSetCurrent,functions:tuitionSessionEnroll,functions:tuitionSessionRollover,functions:tuitionSessionClose,functions:tuitionSessionReopen,functions:institutionApi --project aziz-school-management-system || goto fail
git add public functions .htaccess tests\unified-phase03.test.mjs scripts\apply-unified-phase03.mjs docs\unified-phase03-audit.md || goto fail
git commit -m "Phase 03: academic sessions for tuition and coaching" -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>" -m "Claude-Session: https://claude.ai/code/session_01J97sUHMMbrxownYehZGTrF" || goto fail
git push origin HEAD:main || goto fail
echo.
echo ALL DONE. Tell Claude: done.
goto :eof
:fail
echo.
echo STOPPED. Nothing after the failed step was run. Copy the last lines above and send them to Claude.
exit /b 1
