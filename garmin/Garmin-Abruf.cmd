@echo off
rem Trainingsportal: Garmin-Daten abrufen. Der Schluessel bleibt auf diesem PC.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0garmin-abruf.ps1" %*
