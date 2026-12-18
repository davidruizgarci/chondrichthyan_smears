$ErrorActionPreference = 'Stop'
$server = Join-Path $PSScriptRoot 'serve-editor.mjs'
$url = 'http://127.0.0.1:8790/editor/'
$running = $false
try { $response = Invoke-WebRequest -Uri ($url + 'VERSION.json') -UseBasicParsing -TimeoutSec 2; $running = $response.Content -match 'folder-versions-v5' } catch {}
if (-not $running) {
  $node = (Get-Command node -ErrorAction Stop).Source
  Start-Process -FilePath $node -ArgumentList @('"' + $server + '"') -WindowStyle Hidden
  for ($i=0; $i -lt 20; $i++) { try { $null = Invoke-WebRequest -Uri ($url + 'VERSION.json') -UseBasicParsing -TimeoutSec 1; $running=$true; break } catch { Start-Sleep -Milliseconds 250 } }
  if (-not $running) { throw 'No se pudo iniciar el editor en el puerto 8790.' }
}
Start-Process $url
