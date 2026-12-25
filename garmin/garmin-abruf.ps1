<#
  Trainingsportal: Abruf der eigenen Garmin-Daten über die Garmin Connect Personal API.

  - Liest nur. Es wird nichts an Garmin oder auf die Uhr geschrieben.
  - Der API-Schlüssel wird beim ersten Start abgefragt und nur auf diesem PC gespeichert,
    verschlüsselt für das angemeldete Windows-Konto, unter %LOCALAPPDATA%\Trainingsportal.
    Er gelangt weder in diesen Ordner noch auf Google Drive.
  - Das Ergebnis ist die Datei garmin-roh.json neben diesem Skript. Das Trainingsportal liest sie ein.

  Aufruf:  Garmin-Abruf.cmd                (letzte 35 Tage)
           garmin-abruf.ps1 -Tage 365      (Rückblick bis ein Jahr)
           garmin-abruf.ps1 -NeuerSchluessel
#>
param(
  [int]$Tage = 35,
  [switch]$NeuerSchluessel,
  [switch]$Still
)
$ErrorActionPreference = 'Stop'
try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12 } catch {}

$Basis = 'https://personal.connectapi.garmin.com'
if ($env:TA_GARMIN_BASIS) { $Basis = $env:TA_GARMIN_BASIS.TrimEnd('/') }   # nur für Tests
$TokenPfad = '/personalapitoken-service/personal-api/personal-api-key/token'
$Hier = Split-Path -Parent $MyInvocation.MyCommand.Path
$Lokal = $env:LOCALAPPDATA
if (-not $Lokal) { $Lokal = Join-Path ([Environment]::GetFolderPath('UserProfile')) '.local/share' }
$Lokal = Join-Path $Lokal 'Trainingsportal'
if ($env:TA_GARMIN_LOKAL) { $Lokal = $env:TA_GARMIN_LOKAL }                  # nur für Tests
$KeyDatei = Join-Path $Lokal 'garmin-schluessel.dat'
$TokenDatei = Join-Path $Lokal 'garmin-token.dat'
$Ziel = Join-Path $Hier 'garmin-roh.json'
$LogDatei = Join-Path $Hier 'garmin-abruf.log'
$Utf8 = New-Object System.Text.UTF8Encoding $false
$script:Log = New-Object System.Collections.Generic.List[string]
$script:Fehler = New-Object System.Collections.Generic.List[string]
$script:Stopp = $false
$script:Aufrufe = 0

function Sag([string]$Text) {
  $script:Log.Add((Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + '  ' + $Text)
  if (-not $Still) { Write-Host $Text }
}
function JsonText([string]$s) {
  if ($null -eq $s) { return 'null' }
  $s = $s.Replace('\', '\\').Replace('"', '\"').Replace("`r", ' ').Replace("`n", ' ').Replace("`t", ' ')
  return '"' + $s + '"'
}
function Klartext($Sicher) { return (New-Object System.Net.NetworkCredential('', $Sicher)).Password }
function Schuetze([string]$Text) { return (ConvertTo-SecureString $Text -AsPlainText -Force | ConvertFrom-SecureString) }
function Oeffne([string]$Datei) {
  if (-not (Test-Path $Datei)) { return $null }
  try { return (Klartext ((Get-Content -Raw $Datei).Trim() | ConvertTo-SecureString)) } catch { return $null }
}
function HttpStatus($Fehlerobjekt) {
  $e = $Fehlerobjekt.Exception
  while ($e) {
    if ($e -is [System.Net.WebException] -and $e.Response) { return [int]$e.Response.StatusCode }
    $e = $e.InnerException
  }
  return 0
}

# ---------- Schlüssel ----------
if (-not (Test-Path $Lokal)) { New-Item -ItemType Directory -Force -Path $Lokal | Out-Null }
$Key = $null
if ($env:GARMIN_PERSONAL_API_KEY) { $Key = $env:GARMIN_PERSONAL_API_KEY.Trim() }
elseif (-not $NeuerSchluessel) { $Key = Oeffne $KeyDatei }
if (-not $Key) {
  if ($Still) { Sag 'FEHLER: Kein Garmin-Schlüssel gespeichert. Bitte Garmin-Abruf.cmd einmal von Hand starten.'; [IO.File]::WriteAllLines($LogDatei, $script:Log, $Utf8); exit 2 }
  Write-Host ''
  Write-Host 'Garmin Personal API: Schlüssel einrichten'
  Write-Host '1. https://connect.garmin.com/app/settings/personalApiToken öffnen und anmelden.'
  Write-Host '2. Schlüssel erstellen, Bedingungen lesen, Laufzeit wählen, Schlüssel kopieren.'
  Write-Host '3. Hier einfügen (Rechtsklick oder Ctrl+V) und Enter drücken. Die Eingabe bleibt unsichtbar.'
  Write-Host ''
  $Eingabe = Read-Host -AsSecureString 'Garmin-Schlüssel'
  $Key = (Klartext $Eingabe).Trim()
  if (-not $Key) { Write-Host 'Kein Schlüssel eingegeben. Abbruch.'; exit 2 }
  [IO.File]::WriteAllText($KeyDatei, ($Eingabe | ConvertFrom-SecureString), $Utf8)
  if (Test-Path $TokenDatei) { Remove-Item -Force $TokenDatei }
  Sag 'Schlüssel gespeichert (nur auf diesem PC, verschlüsselt für dieses Windows-Konto).'
}

# ---------- Zugriffstoken (24 h gültig) ----------
function TokenAblauf([string]$Jwt) {
  try {
    $t = $Jwt.Split('.')[1].Replace('-', '+').Replace('_', '/')
    while ($t.Length % 4) { $t += '=' }
    $p = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($t))
    if ($p -match '"exp"\s*:\s*(\d+)') { return [long]$Matches[1] }
  } catch {}
  return 0
}
function JetztUnix { return [long]([DateTime]::UtcNow - (New-Object DateTime 1970, 1, 1, 0, 0, 0, ([DateTimeKind]::Utc))).TotalSeconds }
function NeuesToken {
  $wc = New-Object System.Net.WebClient
  $wc.Encoding = [Text.Encoding]::UTF8
  $wc.Headers.Add('Authorization', 'ApiKey ' + $Key)
  $wc.Headers.Add('Accept', '*/*')
  try { $t = $wc.UploadString($Basis + $TokenPfad, 'POST', '') }
  catch {
    $st = HttpStatus $_
    if ($st -eq 401 -or $st -eq 403) { throw "Garmin lehnt den Schlüssel ab (HTTP $st). Schlüssel abgelaufen oder gelöscht? Neu einrichten mit: Garmin-Abruf.cmd -NeuerSchluessel" }
    if ($st -eq 429) { throw 'Garmin meldet zu viele Anfragen (HTTP 429). Später erneut versuchen.' }
    if ($st) { throw "Anmeldung bei Garmin fehlgeschlagen (HTTP $st)." }
    throw ('Garmin ist nicht erreichbar: ' + $_.Exception.Message)
  }
  finally { $wc.Dispose() }
  $t = $t.Trim()
  if ($t.Split('.').Length -lt 3) { throw 'Garmin hat kein gültiges Zugriffstoken geliefert.' }
  [IO.File]::WriteAllText($TokenDatei, (Schuetze $t), $Utf8)
  return $t
}
try {
  $script:Token = Oeffne $TokenDatei
  if (-not $script:Token -or ((TokenAblauf $script:Token) - (JetztUnix)) -lt 3600) { $script:Token = NeuesToken; Sag 'Bei Garmin angemeldet.' }
} catch {
  Sag ('FEHLER: ' + $_.Exception.Message)
  [IO.File]::WriteAllLines($LogDatei, $script:Log, $Utf8)
  if (-not $Still) { Write-Host ''; Read-Host 'Enter zum Schliessen' | Out-Null }
  exit 1
}

# ---------- Abruf ----------
function Hole([string]$Name, [string]$Pfad, [bool]$Wiederholt = $false) {
  if ($script:Stopp) { return 'null' }
  $script:Aufrufe++
  Start-Sleep -Milliseconds 250
  $wc = New-Object System.Net.WebClient
  $wc.Encoding = [Text.Encoding]::UTF8
  $wc.Headers.Add('Authorization', 'Bearer ' + $script:Token)
  $wc.Headers.Add('Accept', 'application/json')
  try {
    $t = $wc.DownloadString($Basis + $Pfad)
    if ($null -eq $t) { return 'null' }
    $t = $t.Trim()
    if ($t.Length -eq 0) { return 'null' }
    if (-not ($t.StartsWith('{') -or $t.StartsWith('['))) { $script:Fehler.Add("${Name}: unerwartete Antwort"); return 'null' }
    return $t
  }
  catch {
    $st = HttpStatus $_
    if ($st -eq 401 -and -not $Wiederholt) { $wc.Dispose(); $script:Token = NeuesToken; return (Hole $Name $Pfad $true) }
    if ($st -eq 429) { $script:Stopp = $true; $script:Fehler.Add("${Name}: Garmin meldet zu viele Anfragen (HTTP 429), Abruf vorzeitig beendet"); Sag 'Garmin meldet zu viele Anfragen. Der Abruf endet hier, der Rest folgt beim nächsten Lauf.'; return 'null' }
    if ($st -eq 204 -or $st -eq 404) { return 'null' }
    if ($st) { $script:Fehler.Add("${Name}: HTTP $st") } else { $script:Fehler.Add("${Name}: " + $_.Exception.Message) }
    return 'null'
  }
  finally { $wc.Dispose() }
}
function D([DateTime]$d) { return $d.ToString('yyyy-MM-dd') }

if ($Tage -lt 3) { $Tage = 3 }
if ($Tage -gt 365) { $Tage = 365 }
$Heute = (Get-Date).Date
$Von = $Heute.AddDays(-($Tage - 1))
$Teile = New-Object System.Collections.Generic.List[string]
function Teil([string]$Name, [string]$A, [string]$B, [string]$Roh) {
  $Teile.Add('{"name":' + (JsonText $Name) + ',"von":' + (JsonText $A) + ',"bis":' + (JsonText $B) + ',"daten":' + $Roh + '}')
}

Sag ("Abruf " + (D $Von) + " bis " + (D $Heute) + " ...")

# Bereichsabfragen in Blöcken zu 28 Tagen, neueste zuerst
$Bereiche = @(
  @{ n = 'hrv';      p = { param($a, $b) "/hrv-service/hrv/daily/$a/$b" } },
  @{ n = 'schlaf';   p = { param($a, $b) "/sleep-service/sleep/dailySleepSummariesByDate?startDate=$a&endDate=$b" } },
  @{ n = 'batterie'; p = { param($a, $b) "/wellness-service/wellness/bodyBattery/reports/daily?startDate=$a&endDate=$b&chunks=12" } },
  @{ n = 'stress';   p = { param($a, $b) "/usersummary-service/stats/stress/daily/$a/$b" } },
  @{ n = 'schritte'; p = { param($a, $b) "/usersummary-service/stats/steps/daily/$a/$b" } }
)
$Ende = $Heute
while ($Ende -ge $Von -and -not $script:Stopp) {
  $Start = $Ende.AddDays(-27)
  if ($Start -lt $Von) { $Start = $Von }
  foreach ($x in $Bereiche) { Teil $x.n (D $Start) (D $Ende) (Hole $x.n (& $x.p (D $Start) (D $Ende))) }
  $Ende = $Start.AddDays(-1)
}

Teil 'tage' (D $Von) (D $Heute) (Hole 'tage' ("/usersummary-service/v2/dailysummaries?startDate=" + (D $Von) + "&endDate=" + (D $Heute)))
Teil 'vo2max' (D $Von) (D $Heute) (Hole 'vo2max' ("/metrics-service/metrics/maxmet/daily/" + (D $Von) + "/" + (D $Heute)))
$GewVon = $Von
if (($Heute - $GewVon).Days -gt 363) { $GewVon = $Heute.AddDays(-363) }
Teil 'gewicht' (D $GewVon) (D $Heute) (Hole 'gewicht' ("/weight-service/weight/all/" + (D $GewVon) + "/" + (D $Heute)))
Teil 'aktivitaeten' (D $Von) (D $Heute) (Hole 'aktivitaeten' ("/activitylist-service/activities/search/activities?start=0&limit=200&startDate=" + (D $Von) + "&endDate=" + (D $Heute)))
Teil 'zonen' '' '' (Hole 'zonen' '/biometric-service/heartRateZones/v2')
Teil 'profil' '' '' (Hole 'profil' '/userprofile-service/userprofile/settings')
Teil 'fitnessalter' (D $Heute) (D $Heute) (Hole 'fitnessalter' ("/fitnessage-service/fitnessage/v2/" + (D $Heute)))

# Verlauf innerhalb des Tages für die letzten drei Tage
for ($i = 0; $i -lt 3; $i++) {
  $t = D ($Heute.AddDays(-$i))
  Teil 'hrv_tag' $t $t (Hole 'hrv_tag' "/hrv-service/hrv/$t")
  Teil 'schlaf_tag' $t $t (Hole 'schlaf_tag' "/sleep-service/sleep/dailySleep?date=$t")
  Teil 'puls_tag' $t $t (Hole 'puls_tag' "/wellness-service/wellness/dailyHeartRate?date=$t")
}

# ---------- Ausgabe ----------
$FehlerJson = ($script:Fehler | ForEach-Object { JsonText $_ }) -join ','
$Json = '{"typ":"trainingsportal-garmin","version":1,"stand":' + (JsonText ((Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ'))) +
  ',"von":' + (JsonText (D $Von)) + ',"bis":' + (JsonText (D $Heute)) + ',"vollstaendig":' + $(if ($script:Stopp) { 'false' } else { 'true' }) +
  ',"fehler":[' + $FehlerJson + '],"teile":[' + ($Teile -join ',') + ']}'
$Tmp = $Ziel + '.tmp'
[IO.File]::WriteAllText($Tmp, $Json, $Utf8)
Move-Item -Force $Tmp $Ziel
Sag ("Fertig: " + $script:Aufrufe + " Abfragen, " + [Math]::Round($Json.Length / 1024) + " kB, " + $script:Fehler.Count + " Hinweise.")
foreach ($f in $script:Fehler) { Sag ('  Hinweis: ' + $f) }
[IO.File]::WriteAllLines($LogDatei, $script:Log, $Utf8)
if (-not $Still) { Write-Host ''; Write-Host 'Das Trainingsportal übernimmt die Daten beim nächsten Öffnen.'; Start-Sleep -Seconds 4 }
exit 0
