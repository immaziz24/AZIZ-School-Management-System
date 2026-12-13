@echo off
cd /d "E:\AZIZ School Management System" || goto fail
call node scripts\apply-unified-auth02b.mjs || goto fail
call node --test tests\auth-phase02b.test.mjs tests\auth-phase02.test.mjs tests\auth-phase01c.test.mjs tests\auth-phase01b.test.mjs tests\auth-phase01.test.mjs tests\unified-phase10.test.mjs tests\unified-phase09.test.mjs tests\unified-phase08.test.mjs tests\unified-phase07.test.mjs tests\unified-phase06.test.mjs tests\unified-phase05.test.mjs tests\unified-phase04.test.mjs tests\unified-phase03.test.mjs tests\unified-phase02.test.mjs tests\served.test.mjs tests\tuition.test.mjs tests\rulesbudget.test.mjs tests\mark5-security.test.mjs tests\institutionadmin.test.mjs || goto fail
echo === deploying batch 1 of 2 ===
call firebase deploy --only functions:institutionApi,functions:tuitionPaymentUpdate,functions:tuitionPaymentReverse,functions:coachingTeacherSave,functions:tuitionImportCommit,functions:tuitionPermsSave,functions:institutionTeacherInvite --project aziz-school-management-system || goto fail
echo === deploying batch 2 of 2 ===
call firebase deploy --only functions:institutionInviteCancel,functions:institutionMembershipRevoke,functions:schoolTeacherInvite,functions:schoolInviteCancel,functions:schoolMembershipRevoke,functions:resetFamilyPassword,functions:promoteStudents --project aziz-school-management-system || goto fail
git add public functions .htaccess tests\auth-phase02b.test.mjs scripts\apply-unified-auth02b.mjs scripts\go-live-auth02b.cmd docs\auth-phase02b-wa007.md || goto fail
git commit -m "Auth Phase 02: ask for a fresh sign-in before sensitive actions" -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>" -m "Claude-Session: https://claude.ai/code/session_01J97sUHMMbrxownYehZGTrF" || goto fail
git push origin HEAD:main || goto fail
echo.
echo ALL DONE. Tell Claude: done.
goto :eof
:fail
echo.
echo STOPPED. Nothing after the failed step was run. Copy the last lines above and send them to Claude.
exit /b 1
