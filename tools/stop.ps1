$ErrorActionPreference='Stop'
$demoRoot=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$pidPath=Join-Path $demoRoot 'runtime/processes.json'
if (-not (Test-Path -LiteralPath $pidPath)) { Write-Host 'No owned SafeLink processes.'; exit }
$owned=Get-Content -LiteralPath $pidPath -Raw | ConvertFrom-Json
if ($owned.root -ne $demoRoot) { throw 'Process ownership path does not match this demo.' }
function Stop-OwnedTree([int]$targetId) {
    $children=Get-CimInstance Win32_Process -Filter "ParentProcessId=$targetId" -ErrorAction SilentlyContinue
    foreach ($child in $children) { Stop-OwnedTree $child.ProcessId }
    Stop-Process -Id $targetId -Force -ErrorAction SilentlyContinue
}
try { $null=Invoke-WebRequest -Uri 'http://127.0.0.1:4311/api/v1/demo/world' -UseBasicParsing -TimeoutSec 2 } catch {}
foreach ($processId in @($owned.server,$owned.web)) {
    $process=Get-CimInstance Win32_Process -Filter "ProcessId=$processId" -ErrorAction SilentlyContinue
    $expectedBorn=if ($processId -eq $owned.server) {$owned.serverBorn} else {$owned.webBorn}
    if ($process -and $expectedBorn -and $process.CreationDate.ToString('o') -eq $expectedBorn -and (($process.CommandLine -like '*server:application*') -or ($process.CommandLine -like '*next*4310*'))) {
        Stop-OwnedTree $processId
    }
}
Remove-Item -LiteralPath $pidPath
Write-Host 'SafeLink stopped. Saved records are retained.'
