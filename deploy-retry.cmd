@echo off
cd /d "E:\AZIZ School Management System"
set TRIES=0
:retry
set /a TRIES+=1
echo.
echo ===== Pass %TRIES% of 8: only failed functions are redeployed =====
call firebase deploy --only functions --project aziz-school-management-system
if not errorlevel 1 goto done
if %TRIES% GEQ 8 goto fail
echo Waiting 120 seconds for Google quotas to reset...
timeout /t 120 /nobreak >nul
goto retry
:done
echo.
echo ===== ALL FUNCTIONS DEPLOYED =====
pause
exit /b 0
:fail
echo.
echo Some functions still failed. Take a screenshot of this window.
pause
exit /b 1
