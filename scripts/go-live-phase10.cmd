@echo off
cd /d "E:\AZIZ School Management System" || goto fail
call node scripts\apply-unified-phase10.mjs || goto fail
call node --test tests\unified-phase10.test.mjs tests\unified-phase09.test.mjs tests\unified-phase08.test.mjs tests\unified-phase07.test.mjs tests\unified-phase06.test.mjs tests\unified-phase05.test.mjs tests\unified-phase04.test.mjs tests\unified-phase03.test.mjs tests\unified-phase02.test.mjs tests\served.test.mjs tests\tuition.test.mjs tests\institutionadmin.test.mjs tests\rulesbudget.test.mjs tests\mark5-security.test.mjs || goto fail
echo === deploying the Control Centre (part 1) ===
call firebase deploy --only functions:tuitionIntegrityCheck,functions:tuitionAuditList,functions:tuitionPermsGet,functions:tuitionPermsSave,functions:adminInstitutionOptionalSet,functions:adminInstitutionDetail,functions:tuitionAnalytics --project aziz-school-management-system || goto fail
echo === deploying the Control Centre (part 2) ===
call firebase deploy --only functions:tuitionImportPreview,functions:tuitionImportCommit,functions:tuitionNotifyRefresh,functions:tuitionStudentNoteAdd,functions:tuitionStudent360Get,functions:institutionApi --project aziz-school-management-system || goto fail
git add public functions .htaccess tests\unified-phase10.test.mjs scripts\apply-unified-phase10.mjs docs\unified-phase10-audit.md || goto fail
git commit -m "Phase 10: Control Centre (money health check, audit log, teacher permissions, optional feature switches) and no reason boxes for the Super Admin" -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>" -m "Claude-Session: https://claude.ai/code/session_01J97sUHMMbrxownYehZGTrF" || goto fail
git push origin HEAD:main || goto fail
echo.
echo ALL DONE. Tell Claude: done.
goto :eof
:fail
echo.
echo STOPPED. Nothing after the failed step was run. Copy the last lines above and send them to Claude.
exit /b 1
