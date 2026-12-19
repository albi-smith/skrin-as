<#
.SYNOPSIS
  An update and an uninstall remove ffmpeg DLLs of an older pin: in Windows
  Sandbox, never on this PC (R26-06).

.DESCRIPTION
  The installer lists each ffmpeg DLL by name, so a later pin (avcodec-64.dll
  for avcodec-63.dll) would leave the old ones behind. hooks.nsh removes the
  av*/sw* DLLs before an install copies anything and before an uninstall
  removes anything. This script proves it:

    1. Silent install (/S, as winget runs it). The ffmpeg DLLs it brings.
    2. Plants DLLs of an older pin (avcodec-60.dll, swscale-7.dll) and a
       bystander (keep-me.dll), then installs again over it, silently.
       Expected: the old pin's DLLs gone, this build's DLLs back, the
       bystander kept.
    3. Plants avcodec-99.dll (a pin the uninstaller's list never named) and
       uninstalls silently. Expected: no av*/sw* DLL left, and the install
       folder holds nothing but the bystander (which is not Skrin's).

  Results go to the staging folder's result.txt, ending in PASS or FAIL.

  Needs: Windows Sandbox switched on, and the installer
  (src-tauri\target\release\bundle\nsis\*-setup.exe from
  `npx tauri build --config src-tauri/tauri.installer.conf.json`), built with
  the hook. ASCII only.
#>
[CmdletBinding()]
param(
    [string]$Installer = '',
    [int]$TimeoutMinutes = 15
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

$sandbox = Join-Path $env:WINDIR 'System32\WindowsSandbox.exe'
if (-not (Test-Path $sandbox)) {
    throw 'Windows Sandbox is not switched on (Windows Features -> Windows Sandbox).'
}
$setup = if ($Installer) { @(Get-Item $Installer) } else { @(Get-ChildItem (Join-Path $root 'src-tauri\target\release\bundle\nsis\*-setup.exe') | Sort-Object LastWriteTime | Select-Object -Last 1) }
if ($setup.Count -ne 1) { throw 'Expected an installer in src-tauri\target\release\bundle\nsis.' }

$stage = Join-Path $env:TEMP ('skrin-sandbox\' + 'skrin-sandbox-ffmpeg-dlls-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
New-Item -ItemType Directory $stage | Out-Null
. (Join-Path $PSScriptRoot 'sandbox-common.ps1')
$webview = Add-SandboxWebView2 $stage
Copy-Item $setup[0].FullName (Join-Path $stage 'setup.exe')

$inside = 'C:\Users\WDAGUtilityAccount\Desktop\kinema'
@'
$ErrorActionPreference = 'Continue'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$out = Join-Path $here 'result.txt'
. (Join-Path $here 'webview2.ps1')
function Say($text) { Add-Content -Path $out -Value $text }
$installDir = Join-Path $env:LOCALAPPDATA 'Skrin'
$failed = $false
function Check($what, $ok) {
    Say "  $(if ($ok) { 'ok  ' } else { 'FAIL' }) $what"
    if (-not $ok) { $script:failed = $true }
}
function Dlls { if (Test-Path $installDir) { @(Get-ChildItem $installDir -File -Filter '*.dll' | Where-Object { $_.Name -match '^(av|sw|postproc)' } | ForEach-Object Name) } else { @() } }
function WaitIdle {
    $deadline = (Get-Date).AddSeconds(180)
    Start-Sleep -Seconds 5
    while ((Get-Date) -lt $deadline) {
        $busy = Get-Process | Where-Object { $_.ProcessName -match '^(setup|Un|Un_\w*|Au_\w*|uninstall)$' }
        if (-not $busy) { return }
        Start-Sleep -Seconds 2
    }
}
Say "started $(Get-Date -Format s)"
try {
    $ProgressPreference = 'SilentlyContinue'
    $setupExe = Join-Path $here 'setup.exe'

    # 1. Installed silently.
    $p = Start-Process $setupExe -ArgumentList '/S' -PassThru -Wait
    WaitIdle
    Say "1 installed: exit $($p.ExitCode)"
    $own = Dlls
    Say "  ffmpeg DLLs of this build: $($own -join ', ')"
    Check 'this build brings ffmpeg DLLs' ($own.Count -ge 4)

    # 2. An older pin and a bystander, then an update over it.
    foreach ($n in 'avcodec-60.dll', 'swscale-7.dll', 'keep-me.dll') {
        Set-Content -Path (Join-Path $installDir $n) -Value 'old'
    }
    $p = Start-Process $setupExe -ArgumentList '/S' -PassThru -Wait
    WaitIdle
    Say "2 installed again over it: exit $($p.ExitCode)"
    $after = Dlls
    Say "  ffmpeg DLLs now: $($after -join ', ')"
    Check 'avcodec-60.dll of the older pin is gone' (-not (Test-Path (Join-Path $installDir 'avcodec-60.dll')))
    Check 'swscale-7.dll of the older pin is gone' (-not (Test-Path (Join-Path $installDir 'swscale-7.dll')))
    Check 'this build''s DLLs are all back' (($own | Where-Object { $after -notcontains $_ }).Count -eq 0)
    Check 'a bystander DLL is kept' (Test-Path (Join-Path $installDir 'keep-me.dll'))

    # 3. A pin the uninstaller's list never named, then an uninstall.
    Set-Content -Path (Join-Path $installDir 'avcodec-99.dll') -Value 'future'
    $p = Start-Process (Join-Path $installDir 'uninstall.exe') -ArgumentList '/S' -PassThru -Wait
    WaitIdle
    Say "3 uninstalled: exit $($p.ExitCode)"
    $left = if (Test-Path $installDir) { @(Get-ChildItem $installDir -Recurse -File -ErrorAction SilentlyContinue | ForEach-Object Name) } else { @() }
    Say "  left in the install folder: $(if ($left) { $left -join ', ' } else { 'nothing (folder gone)' })"
    Check 'no ffmpeg DLL is left' (@($left | Where-Object { $_ -match '^(av|sw|postproc).*\.dll$' }).Count -eq 0)
    Check 'only the bystander is left' (@($left | Where-Object { $_ -ne 'keep-me.dll' }).Count -eq 0)
} catch {
    Say "script failed: $_"
    $failed = $true
}
Say $(if ($failed) { 'FAIL' } else { 'PASS' })
Say 'DONE'
'@ | Set-Content -Path (Join-Path $stage 'inner.ps1') -Encoding UTF8

$wsb = Join-Path $stage 'kinema.wsb'
@"
<Configuration>
  <Networking>Enable</Networking>
  <MappedFolders>
    <MappedFolder>
      <HostFolder>$stage</HostFolder>
      <SandboxFolder>$inside</SandboxFolder>
      <ReadOnly>false</ReadOnly>
    </MappedFolder>
    $($webview.Mapping)
  </MappedFolders>
  <LogonCommand>
    <Command>powershell.exe -NoProfile -ExecutionPolicy Bypass -File $inside\inner.ps1</Command>
  </LogonCommand>
</Configuration>
"@ | Set-Content -Path $wsb -Encoding UTF8

# The sandbox's window, off the primary screen the owner works on.
Add-Type -AssemblyName System.Windows.Forms
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class SandboxWindow {
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern IntPtr FindWindow(string cls, string title);
    [DllImport("user32.dll")]
    public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hgt, uint flags);
}
'@
$other = [System.Windows.Forms.Screen]::AllScreens | Where-Object { -not $_.Primary } | Select-Object -First 1
function Move-Sandbox {
    if (-not $other) { return }
    $handle = [SandboxWindow]::FindWindow('WindowsSandboxRemoteSession', $null)
    if ($handle -eq [IntPtr]::Zero) {
        $p = Get-Process WindowsSandboxRemoteSession, WindowsSandboxClient -ErrorAction SilentlyContinue |
            Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero } | Select-Object -First 1
        if ($p) { $handle = $p.MainWindowHandle }
    }
    if ($handle -ne [IntPtr]::Zero) {
        $a = $other.WorkingArea
        [SandboxWindow]::SetWindowPos($handle, [IntPtr]::Zero, $a.X + 20, $a.Y + 20, [Math]::Min(1600, $a.Width - 40), [Math]::Min(900, $a.Height - 40), 0x0014) | Out-Null
    }
}

Write-Host "Starting Windows Sandbox (staging: $stage)"
Start-Process $sandbox -ArgumentList "`"$wsb`""
foreach ($wait in 4, 4, 8, 8, 15) { Start-Sleep -Seconds $wait; Move-Sandbox }

$result = Join-Path $stage 'result.txt'
$deadline = (Get-Date).AddMinutes($TimeoutMinutes)
while ((Get-Date) -lt $deadline) {
    $done = try { (Test-Path $result) -and (Select-String -Path $result -Pattern '^DONE$' -Quiet -ErrorAction Stop) } catch { $false }
    if ($done) { break }
    Start-Sleep -Seconds 10
    Move-Sandbox
}
if (Test-Path $result) { Get-Content $result } else { Write-Host 'No result was written.' }
if (Get-Command wsb -ErrorAction SilentlyContinue) {
    $running = (wsb list --raw | ConvertFrom-Json).WindowsSandboxEnvironments
    foreach ($box in $running) { wsb stop --id $(if ($box.Id) { $box.Id } else { $box }) | Out-Null }
}
Get-Process WindowsSandbox, WindowsSandboxClient, WindowsSandboxRemoteSession -ErrorAction SilentlyContinue |
    Stop-Process -Force -ErrorAction SilentlyContinue
Write-Host "Result kept in $result"
