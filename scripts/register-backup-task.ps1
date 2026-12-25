# Registers a Windows scheduled task that runs scripts/backup.ps1 every N hours (this defines the RPO: RPO <= interval).
# Changes machine state, so run it deliberately: .\scripts\register-backup-task.ps1 -IntervalHours 4
# The encryption key must be available to the task account as the DENTALIS_BACKUP_KEY machine/user environment variable
# and must be stored separately from the backup folder (losing the key makes every backup unreadable).
param(
    [int]$IntervalHours = 4,
    [string]$TaskName = 'TabassumOS-Backup',
    [switch]$Remove
)
$ErrorActionPreference = 'Stop'
if ($Remove) { Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false; return }
$script = Join-Path $PSScriptRoot 'backup.ps1'
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$script`""
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(5) -RepetitionInterval (New-TimeSpan -Hours $IntervalHours)
Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Description "DENTALIS OS encrypted backup every $IntervalHours h" | Out-Null
Write-Host "Registered '$TaskName': every $IntervalHours h (RPO <= $IntervalHours h while the machine is on and the DB container is running)."
