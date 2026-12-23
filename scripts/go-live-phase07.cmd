@echo off
cd /d "E:\AZIZ School Management System" || goto fail
call node scripts\apply-unified-phase07.mjs || goto fail
call node --test tests\unified-phase07.test.mjs tests\unified-phase06.test.mjs tests\unified-phase05.test.mjs tests\unified-phase04.test.mjs tests\unified-phase03.test.mjs tests\unified-phase02.test.mjs tests\served.test.mjs tests\tuition.test.mjs tests\rulesbudget.test.mjs tests\mark5-security.test.mjs || goto fail
echo === deploying the 4 new import functions and the gateway ===
call firebase deploy --only functions:tuitionImportPreview,functions:tuitionImportCommit,functions:tuitionImportReconcile,functions:tuitionImportList,functions:institutionApi --project aziz-school-management-system || goto fail
git add public functions .htaccess tests\unified-phase07.test.mjs scripts\apply-unified-phase07.mjs docs\unified-phase07-audit.md || goto fail
git commit -m "Phase 07: import students and old dues, duplicate detection, preview, error report, reconciliation" -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>" -m "Claude-Session: https://claude.ai/code/session_01J97sUHMMbrxownYehZGTrF" || goto fail
git push origin HEAD:main || goto fail
echo.
echo ALL DONE. Tell Claude: done.
goto :eof
:fail
echo.
echo STOPPED. Nothing after the failed step was run. Copy the last lines above and send them to Claude.
exit /b 1
