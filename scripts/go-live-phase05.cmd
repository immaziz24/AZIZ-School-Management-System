@echo off
cd /d "E:\AZIZ School Management System" || goto fail
call node scripts\apply-unified-phase05.mjs || goto fail
call node --test tests\unified-phase05.test.mjs tests\unified-phase04.test.mjs tests\unified-phase03.test.mjs tests\unified-phase02.test.mjs tests\served.test.mjs tests\tuition.test.mjs tests\rulesbudget.test.mjs tests\mark5-security.test.mjs || goto fail
echo === deploying the 9 new fee functions ===
call firebase deploy --only functions:tuitionFeePolicyGet,functions:tuitionFeePolicySave,functions:tuitionOpeningBalanceAdd,functions:tuitionPreviousDues,functions:tuitionDiscountSet,functions:tuitionFeeRelief,functions:tuitionInstallmentSave,functions:tuitionInstallmentList,functions:tuitionStatement --project aziz-school-management-system || goto fail
echo === deploying the 11 changed fee functions and the gateway ===
call firebase deploy --only functions:tuitionStudentSave,functions:tuitionPaymentRecord,functions:tuitionPaymentUpdate,functions:tuitionChargeAdjust,functions:coachingChargeRelief,functions:tuitionFees,functions:tuitionDashboard,functions:coachingFeesByClass,functions:coachingFeesByBatch,functions:generateInstitutionCharges,functions:institutionApi --project aziz-school-management-system || goto fail
git add public functions .htaccess tests\unified-phase05.test.mjs scripts\apply-unified-phase05.mjs docs\unified-phase05-audit.md || goto fail
git commit -m "Phase 05: Fee Centre, fee rules, opening balances, previous dues, installments, statement" -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>" -m "Claude-Session: https://claude.ai/code/session_01J97sUHMMbrxownYehZGTrF" || goto fail
git push origin HEAD:main || goto fail
echo.
echo ALL DONE. Tell Claude: done.
goto :eof
:fail
echo.
echo STOPPED. Nothing after the failed step was run. Copy the last lines above and send them to Claude.
exit /b 1
