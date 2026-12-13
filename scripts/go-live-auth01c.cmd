@echo off
cd /d "E:\AZIZ School Management System" || goto fail
call node scripts\apply-unified-auth01b.mjs || goto fail
call node scripts\apply-unified-auth01c.mjs || goto fail
call node --test tests\auth-phase01c.test.mjs tests\auth-phase01b.test.mjs tests\auth-phase01.test.mjs tests\unified-phase10.test.mjs tests\unified-phase09.test.mjs tests\unified-phase08.test.mjs tests\unified-phase07.test.mjs tests\unified-phase06.test.mjs tests\unified-phase05.test.mjs tests\unified-phase04.test.mjs tests\unified-phase03.test.mjs tests\unified-phase02.test.mjs tests\served.test.mjs tests\tuition.test.mjs tests\rulesbudget.test.mjs tests\mark5-security.test.mjs || goto fail
echo === deploying the login lock function ===
call firebase deploy --only functions:authLoginAttempt --project aziz-school-management-system || goto fail
git add public functions .htaccess tests\auth-phase01b.test.mjs tests\auth-phase01c.test.mjs scripts\apply-unified-auth01c.mjs scripts\go-live-auth01c.cmd docs\auth-phase01-wa002.md docs\auth-phase01-wa004.md scripts\apply-unified-auth01b.mjs functions\loginlock.js || goto fail
git commit -m "Auth Phase 01: server-side login lock and Continue with Google on school and tuition/coaching sign-in" -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>" -m "Claude-Session: https://claude.ai/code/session_01J97sUHMMbrxownYehZGTrF" || goto fail
git push origin HEAD:main || goto fail
echo.
echo ALL DONE. Tell Claude: done.
goto :eof
:fail
echo.
echo STOPPED. Nothing after the failed step was run. Copy the last lines above and send them to Claude.
exit /b 1
