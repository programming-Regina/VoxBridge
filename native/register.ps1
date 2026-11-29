param(
    [Parameter(Mandatory = $true)]
    [ValidatePattern('\A[a-p]{32}\z')]
    [string]$ExtensionId
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$python = Join-Path $root '.venv\Scripts\python.exe'
$launcher = Join-Path $PSScriptRoot 'whisper-host.cmd'
if (-not (Test-Path -LiteralPath $python -PathType Leaf)) {
    throw "Python del entorno local no encontrado en $python"
}

$name = 'com.arborloop.whisper'
$directory = Join-Path $env:LOCALAPPDATA 'ArborLoop'
New-Item -ItemType Directory -Path $directory -Force | Out-Null
$manifest = Join-Path $directory "$name.json"
$json = @{
    name = $name
    description = 'ArborLoop local Faster Whisper host'
    path = $launcher
    type = 'stdio'
    allowed_origins = @("chrome-extension://$ExtensionId/")
} | ConvertTo-Json
[IO.File]::WriteAllText($manifest, $json, [Text.UTF8Encoding]::new($false))

$key = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey("Software\Google\Chrome\NativeMessagingHosts\$name")
try {
    $key.SetValue('', $manifest)
} finally {
    $key.Dispose()
}
Write-Host 'Faster Whisper registrado para esta extension de Chrome.'
