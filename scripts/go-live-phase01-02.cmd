@echo off
cd /d "E:\AZIZ School Management System" || goto fail
echo === 1 of 4: adding the changes ===
call node scripts\apply-unified-phase01.mjs || goto fail
call node scripts\apply-unified-phase02.mjs || goto fail
call node scripts\apply-unified-phase02b.mjs || goto fail
echo === 2 of 4: running the tests ===
call node --test tests\unified-phase01.test.mjs tests\unified-phase02.test.mjs tests\served.test.mjs tests\tuition.test.mjs tests\rulesbudget.test.mjs tests\mark5-security.test.mjs || goto fail
echo === 3 of 4: deploying the 4 new functions ===
call firebase deploy --only functions:studentLifecycleChange,functions:studentLifecycleCancel,functions:studentLifecycleHistory,functions:studentLifecycleDaily --project aziz-school-management-system || goto fail
echo === 4 of 4: publishing the website ===
git add public .htaccess functions\index.js functions\student-lifecycle.js tests\unified-phase01.test.mjs tests\unified-phase02.test.mjs scripts\apply-unified-phase01.mjs scripts\apply-unified-phase02.mjs scripts\apply-unified-phase02b.mjs docs\unified-phase01-audit.md docs\unified-phase02-audit.md || goto fail
git commit -m "Unified roadmap Phase 01 sign-in follow-through and Phase 02 student lifecycle" -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>" -m "Claude-Session: https://claude.ai/code/session_01J97sUHMMbrxownYehZGTrF" || goto fail
git push origin HEAD:main || goto fail
echo.
echo ALL DONE. Tell Claude: done.
goto :eof
:fail
echo.
echo STOPPED. Nothing after the failed step was run. Copy the last lines above and send them to Claude.
exit /b 1
