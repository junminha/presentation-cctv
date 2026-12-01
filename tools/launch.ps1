param([switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
$demoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$demoRuntime = Join-Path $demoRoot 'runtime'
New-Item -ItemType Directory -Force -Path $demoRuntime | Out-Null
$pidPath = Join-Path $demoRuntime 'processes.json'
function Show-Addresses {
    Write-Host ''
    Write-Host 'SafeLink is running.'
    Write-Host '  This computer : http://127.0.0.1:4310   (admin: /admin)'
    # Other computers on the same Wi-Fi use these; the address changes when the Wi-Fi changes.
    $lan = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' -and $_.PrefixOrigin -in 'Dhcp','Manual' }
    foreach ($ip in $lan) { Write-Host ("  Other PCs     : http://{0}:4310   (admin: /admin)  [{1}]" -f $ip.IPAddress, $ip.InterfaceAlias) }
    if (-not $lan) { Write-Host '  No Wi-Fi/LAN address found. Connect to a network to share the demo.' }
    Write-Host '  If another computer cannot open it, allow Node.js in Windows Firewall or set this Wi-Fi to a Private network.'
}
function Ready($port) {
    try { $null = Invoke-WebRequest -Uri "http://127.0.0.1:$port/health" -UseBasicParsing -TimeoutSec 2; return $true } catch { return $false }
}
if (Test-Path -LiteralPath $pidPath) {
    $owned = Get-Content -LiteralPath $pidPath -Raw | ConvertFrom-Json
    if ((Ready 4311) -and (Get-Process -Id $owned.web -ErrorAction SilentlyContinue)) { if (-not $NoBrowser) { Start-Process 'http://127.0.0.1:4310' }; Show-Addresses; exit }
}
foreach ($port in @(4310,4311)) {
    if (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue) { throw "Port $port is in use. Close only the existing SafeLink demo first." }
}
$pythonCommand = Get-Command python -ErrorAction SilentlyContinue
if (-not $pythonCommand) { throw 'Python 3.11+ is required: https://www.python.org/downloads/' }
& $pythonCommand.Source (Join-Path $PSScriptRoot 'setup.py')
if ($LASTEXITCODE -ne 0) { throw 'Setup did not finish. See the message above.' }
$env:PLAYWRIGHT_BROWSERS_PATH = Join-Path $demoRuntime 'tools/browsers'
$nodeCommand = Get-Command node -ErrorAction Stop
$serverArgs = @('-m','uvicorn','server:application','--factory','--app-dir','server','--host','127.0.0.1','--port','4311','--log-level','warning')
$server = Start-Process -FilePath (Join-Path $demoRoot '.venv/Scripts/python.exe') -ArgumentList $serverArgs -WorkingDirectory $demoRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $demoRuntime 'server.log') -RedirectStandardError (Join-Path $demoRuntime 'server-error.log')
$web = Start-Process -FilePath $nodeCommand.Source -ArgumentList @('node_modules/next/dist/bin/next','start','--hostname','0.0.0.0','--port','4310') -WorkingDirectory (Join-Path $demoRoot 'web') -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $demoRuntime 'web.log') -RedirectStandardError (Join-Path $demoRuntime 'web-error.log')
$serverBorn=(Get-CimInstance Win32_Process -Filter "ProcessId=$($server.Id)").CreationDate.ToString('o')
$webBorn=(Get-CimInstance Win32_Process -Filter "ProcessId=$($web.Id)").CreationDate.ToString('o')
@{server=$server.Id;web=$web.Id;serverBorn=$serverBorn;webBorn=$webBorn;root=$demoRoot} | ConvertTo-Json | Set-Content -LiteralPath $pidPath -Encoding UTF8
for ($attempt=0;$attempt -lt 90;$attempt++) {
    if (Ready 4311) {
        try { $null=Invoke-WebRequest -Uri 'http://127.0.0.1:4310' -UseBasicParsing -TimeoutSec 3; if (-not $NoBrowser) { Start-Process 'http://127.0.0.1:4310' }; Show-Addresses; exit } catch {}
    }
    Start-Sleep -Seconds 1
}
throw 'SafeLink did not become ready. See runtime logs.'
