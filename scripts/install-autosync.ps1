# Registers a Windows scheduled task that runs auto-sync.mjs every 5 minutes,
# silently, while you're logged in. Run once from the project folder:
#   powershell -ExecutionPolicy Bypass -File scripts\install-autosync.ps1
# Remove it with:  Unregister-ScheduledTask -TaskName "Arcanite Rain recipe sync"

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$node = (Get-Command node).Source
$script = Join-Path $root "scripts\auto-sync.mjs"

# A tiny VBScript launcher so no console window flashes every 5 minutes.
$vbs = Join-Path $root "scripts\auto-sync-hidden.vbs"
"CreateObject(""WScript.Shell"").Run """"""$node"""" """"$script"""""", 0, False" | Set-Content -Encoding ASCII $vbs

$action  = New-ScheduledTaskAction -Execute "wscript.exe" -Argument "`"$vbs`"" -WorkingDirectory $root
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 5)
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -DontStopIfGoingOnBatteries -AllowStartIfOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 5)
Register-ScheduledTask -TaskName "Arcanite Rain recipe sync" -Action $action -Trigger $trigger -Settings $settings `
  -Description "Uploads WoW recipes from the Profession Master addon to GitHub" -Force | Out-Null
Write-Host "Installed. It checks every 5 minutes; see auto-sync.log in $root"
