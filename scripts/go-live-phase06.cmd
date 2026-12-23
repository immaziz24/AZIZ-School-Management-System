@echo off
cd /d "E:\AZIZ School Management System" || goto fail
call node scripts\apply-unified-phase06.mjs || goto fail
call node --test tests\unified-phase06.test.mjs tests\unified-phase05.test.mjs tests\unified-phase04.test.mjs tests\unified-phase03.test.mjs tests\unified-phase02.test.mjs tests\served.test.mjs tests\tuition.test.mjs tests\rulesbudget.test.mjs tests\mark5-security.test.mjs || goto fail
echo === deploying the 7 new Student 360 functions and the gateway ===
call firebase deploy --only functions:tuitionStudent360Get,functions:tuitionStudentFind,functions:tuitionStudentNoteAdd,functions:tuitionStudentNoteHide,functions:tuitionStudentCommAdd,functions:tuitionStudentDocSave,functions:tuitionCertificateIssue,functions:institutionApi --project aziz-school-management-system || goto fail
git add public functions .htaccess tests\unified-phase06.test.mjs scripts\apply-unified-phase06.mjs docs\unified-phase06-audit.md || goto fail
git commit -m "Phase 06: Student 360 profile, timeline, notes, guardian log, documents, certificates, printable history" -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>" -m "Claude-Session: https://claude.ai/code/session_01J97sUHMMbrxownYehZGTrF" || goto fail
git push origin HEAD:main || goto fail
echo.
echo ALL DONE. Tell Claude: done.
goto :eof
:fail
echo.
echo STOPPED. Nothing after the failed step was run. Copy the last lines above and send them to Claude.
exit /b 1
