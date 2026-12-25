@echo off
rem Trainingsportal: Garmin-Abruf alle 2 Stunden automatisch ausfuehren (Windows-Aufgabenplanung).
rem Entfernen: Garmin-automatisch-entfernen.cmd
schtasks /Create /F /TN "Trainingsportal Garmin-Abruf" /SC HOURLY /MO 2 /TR "powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File \"%~dp0garmin-abruf.ps1\" -Still"
if errorlevel 1 (echo Einrichten fehlgeschlagen.) else (echo Eingerichtet: Abruf alle 2 Stunden, solange Sie angemeldet sind.)
pause
