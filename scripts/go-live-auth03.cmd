@echo off
cd /d "E:\AZIZ School Management System" || goto fail
echo === adding the passkey library to the functions ===
cd functions || goto fail
call npm install @simplewebauthn/server@^14.2.0 || goto fail
cd .. || goto fail
call node scripts\apply-unified-auth03.mjs || goto fail
call node --test tests\auth-phase03.test.mjs tests\auth-phase02b.test.mjs tests\auth-phase02.test.mjs tests\auth-phase01c.test.mjs tests\auth-phase01b.test.mjs tests\auth-phase01.test.mjs tests\unified-phase10.test.mjs tests\unified-phase09.test.mjs tests\unified-phase08.test.mjs tests\unified-phase07.test.mjs tests\unified-phase06.test.mjs tests\unified-phase05.test.mjs tests\unified-phase04.test.mjs tests\unified-phase03.test.mjs tests\unified-phase02.test.mjs tests\served.test.mjs tests\tuition.test.mjs tests\rulesbudget.test.mjs tests\mark5-security.test.mjs tests\institutionadmin.test.mjs || goto fail
echo === deploying the 9 sign-in functions ===
call firebase deploy --only functions:authOptions,functions:authPasskeyRegisterOptions,functions:authPasskeyRegisterVerify,functions:authPasskeyLoginOptions,functions:authPasskeyLoginVerify,functions:authPasskeyList,functions:authPasskeyRemove,functions:authEmailCodeSend,functions:authEmailCodeVerify --project aziz-school-management-system || goto fail
git add public functions .htaccess tests\auth-phase03.test.mjs scripts\apply-unified-auth03.mjs scripts\go-live-auth03.cmd docs\auth-phase03-audit.md || goto fail
git commit -m "Auth Phase 03: passkeys (WebAuthn) and optional email sign-in code" -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>" -m "Claude-Session: https://claude.ai/code/session_01J97sUHMMbrxownYehZGTrF" || goto fail
git push origin HEAD:main || goto fail
echo.
echo ALL DONE. Tell Claude: done.
goto :eof
:fail
echo.
echo STOPPED. Nothing after the failed step was run. Copy the last lines above and send them to Claude.
exit /b 1
