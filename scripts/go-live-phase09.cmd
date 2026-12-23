@echo off
cd /d "E:\AZIZ School Management System" || goto fail
call node scripts\apply-unified-phase09.mjs || goto fail
call node --test tests\unified-phase09.test.mjs tests\unified-phase08.test.mjs tests\unified-phase07.test.mjs tests\unified-phase06.test.mjs tests\unified-phase05.test.mjs tests\unified-phase04.test.mjs tests\unified-phase03.test.mjs tests\unified-phase02.test.mjs tests\served.test.mjs tests\tuition.test.mjs tests\rulesbudget.test.mjs tests\mark5-security.test.mjs || goto fail
echo === deploying analytics and the gateway ===
call firebase deploy --only functions:tuitionAnalytics,functions:institutionApi --project aziz-school-management-system || goto fail
git add public functions .htaccess tests\unified-phase09.test.mjs scripts\apply-unified-phase09.mjs docs\unified-phase09-audit.md || goto fail
git commit -m "Phase 09: analytics (status, growth, retention, session fees, older dues, promotion progress, expected vs received), CSV and print" -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>" -m "Claude-Session: https://claude.ai/code/session_01J97sUHMMbrxownYehZGTrF" || goto fail
git push origin HEAD:main || goto fail
echo.
echo ALL DONE. Tell Claude: done.
goto :eof
:fail
echo.
echo STOPPED. Nothing after the failed step was run. Copy the last lines above and send them to Claude.
exit /b 1
