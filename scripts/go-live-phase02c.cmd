@echo off
cd /d "E:\AZIZ School Management System" || goto fail
call node scripts\apply-unified-phase02c.mjs || goto fail
call node --test tests\unified-phase02.test.mjs tests\unified-phase01.test.mjs tests\served.test.mjs tests\tuition.test.mjs tests\mark5-security.test.mjs || goto fail
call firebase deploy --only functions:tuitionStudentLifecycleChange,functions:tuitionStudentLifecycleCancel,functions:tuitionStudentLifecycleHistory,functions:studentLifecycleDaily --project aziz-school-management-system || goto fail
git add public functions\index.js functions\student-lifecycle.js tests\unified-phase02.test.mjs scripts\apply-unified-phase02c.mjs || goto fail
git commit -m "Student lifecycle: gateway-compatible names, reason and note optional" -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>" -m "Claude-Session: https://claude.ai/code/session_01J97sUHMMbrxownYehZGTrF" || goto fail
git push origin HEAD:main || goto fail
echo.
echo ALL DONE. Tell Claude: done.
goto :eof
:fail
echo.
echo STOPPED. Nothing after the failed step was run. Copy the last lines above and send them to Claude.
exit /b 1
