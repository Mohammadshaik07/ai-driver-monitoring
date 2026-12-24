@echo off
title AI Driver Monitoring - Gmail OTP Setup
cd /d D:\driver-monitoring-system

echo ============================================================
echo   AI Driver Monitoring - Private Gmail OTP Setup
echo   (Your password is saved ONLY in your local .env file.)
echo ============================================================
echo.
echo Prerequisite: Turn ON 2-Step Verification in Google Account,
echo then create a 16-character App Password at:
echo   https://myaccount.google.com/apppasswords
echo.
set /p GMAIL="Enter your Gmail address: "
set /p APPPW="Paste your 16-char Google App Password: "

if not defined GMAIL (
  echo Gmail cannot be empty.
  pause
  exit /b 1
)
if not defined APPPW (
  echo App Password cannot be empty.
  pause
  exit /b 1
)

powershell -NoProfile -Command ^
  "$p='D:\driver-monitoring-system\.env';" ^
  "$c=Get-Content $p -Raw;" ^
  "$u=$env:GMAIL.Trim(); $pw=($env:APPPW -replace '\s','');" ^
  "$c=$c -replace '(?m)^SMTP_HOST=.*$','SMTP_HOST=smtp.gmail.com';" ^
  "$c=$c -replace '(?m)^SMTP_PORT=.*$','SMTP_PORT=587';" ^
  "$c=$c -replace '(?m)^SMTP_USER=.*$',('SMTP_USER='+$u);" ^
  "$c=$c -replace '(?m)^SMTP_PASSWORD=.*$',('SMTP_PASSWORD='+$pw);" ^
  "$c=$c -replace '(?m)^SMTP_FROM_EMAIL=.*$',('SMTP_FROM_EMAIL='+$u);" ^
  "Set-Content -Path $p -Value $c -NoNewline"

echo.
echo Testing live Gmail SMTP connection...
C:\Users\dell\anaconda3\envs\dms\python.exe -c "import sys,smtplib; sys.path.insert(0,'backend'); from app.config import settings; s=smtplib.SMTP(settings.smtp_host,settings.smtp_port,timeout=12); s.ehlo(); s.starttls(); s.ehlo(); s.login(settings.smtp_user,settings.smtp_password); s.quit(); print('SUCCESS: Gmail OTP login verified!')"

if errorlevel 1 (
  echo.
  echo FAILED: Check that you used a 16-char Google App Password (not your normal password).
) else (
  echo.
  echo Done! Close any old DMS Backend window and run start.bat to activate real OTP emails.
)
echo.
pause
