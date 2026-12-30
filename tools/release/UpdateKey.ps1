#Requires -Version 7.2
# Run locally in PowerShell 7. No passwords on the command line, in files or in the environment.
[CmdletBinding()]
param(
    [ValidateSet('Check','Backup','VerifyBackup')][string]$Action='Check',
    [string]$BackupFile
)
$ErrorActionPreference='Stop'
if (!$IsWindows) { throw 'Use Windows PowerShell 7.' }
if (!$PSScriptRoot) { throw 'Run from the release tools directory.' }
$root=Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$pin=[IO.File]::ReadAllBytes("$root\tools\LeafVein.UpdateKey.xml")
Add-Type -Path "$PSScriptRoot\UpdateKey.cs"
if ($Action -ne 'Check') {
    if ($BackupFile -notmatch '^[A-Za-z]:\\[^:]+\.p8$') { throw 'Use a full local path ending in .p8.' }
    $path=[IO.Path]::GetFullPath($BackupFile)
    $parent=Get-Item -LiteralPath ([IO.Path]::GetDirectoryName($path))
    if (!$parent.PSIsContainer -or [IO.DriveInfo]::new([IO.Path]::GetPathRoot($path)).DriveType -eq 'Network') {
        throw 'Choose an existing local folder outside the repository.'
    }
    while ($parent) {
        if ($parent.LinkType -or $parent.FullName -eq $root -or (Test-Path -LiteralPath (Join-Path $parent.FullName '.git'))) {
            throw 'Choose a folder outside source control without directory links.'
        }
        $parent=$parent.Parent
    }
    if ($Action -eq 'Backup' -and (Test-Path -LiteralPath $path)) { throw 'Backup target already exists.' }
}
$handle=$rsa=$password=$repeat=$null
try {
    if ($Action -eq 'VerifyBackup') {
        $password=Read-Host '输入离线备份密码' -AsSecureString
        $rsa=[LeafVein.Release.UpdateKey]::FromBackup($path,$password,$pin)
    } else {
        $handle=[LeafVein.Release.UpdateKey]::Open()
        $rsa=[Security.Cryptography.RSACng]::new($handle)
    }
    $digest=[LeafVein.Release.UpdateKey]::Check($rsa,$pin)
    if ($Action -eq 'Backup') {
        $password=Read-Host '为离线备份输入独立长密码（至少 16 个字符）' -AsSecureString
        $repeat=Read-Host '再次输入密码' -AsSecureString
        [LeafVein.Release.UpdateKey]::Backup($rsa,$password,$repeat,$pin,$path)
        '加密备份已写入并通过读回验证。请将密码和备份分开保管。'
    }
    "OK $Action  RSA-$($rsa.KeySize)  SHA256(public XML) $digest"
} finally {
    foreach ($item in $repeat,$password,$rsa,$handle) { if ($null -ne $item) { $item.Dispose() } }
}
