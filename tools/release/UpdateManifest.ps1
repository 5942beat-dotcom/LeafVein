#Requires -Version 7.2
# Offline operator workflow. Review the exact four packages and unsigned manifest
# before invoking Sign. No upload, tag, change to the working tree, or client launch.
[CmdletBinding()]
param(
    [ValidateSet('Prepare','Sign','Verify')][string]$Action='Prepare',
    [Parameter(Mandatory)][string]$Version,
    [Parameter(Mandatory)][string]$Voice,
    [Parameter(Mandatory)][string]$Effects,
    [Parameter(Mandatory)][string]$Changes,
    [Parameter(Mandatory)][string]$Directory,
    [string]$BackupFile
)
$ErrorActionPreference='Stop'
$PSNativeCommandUseErrorActionPreference=$true
$tools=Split-Path -Parent $PSScriptRoot
$root=Split-Path -Parent $tools
$revision=git -C $root rev-parse --verify HEAD
if ($revision -cnotmatch '^[0-9a-f]{40}$' -or (git -C $root status --porcelain)) {
    throw 'Use a clean checkout of the exact release commit.'
}
if ($BackupFile -and $Action -ne 'Sign') { throw 'BackupFile is for offline signing only.' }
$dest=Get-Item -LiteralPath $Directory
if (!$dest.PSIsContainer -or $dest.LinkType) { throw 'Choose an existing release directory.' }
$file=Join-Path $dest.FullName 'LeafVein.updates'
$pinFile=Join-Path $tools 'LeafVein.UpdateKey.xml'
$pin=[IO.File]::ReadAllBytes($pinFile)
$xml=[Text.Encoding]::ASCII.GetString($pin)
if ($Action -ne 'Verify' -and (Test-Path -LiteralPath "$file.sig")) { throw 'A signature already exists.' }
$voiceRoot=(Get-Item -LiteralPath $Voice).FullName
$effectsRoot=(Get-Item -LiteralPath $Effects).FullName
if ($Action -eq 'Prepare') {
    & "$tools\New-UpdateManifest.ps1" -Version $Version -Revision $revision -Voice $voiceRoot -Effects $effectsRoot `
        -Changes $Changes -Output $file -ExpectedPublicKey $pinFile
    "Prepared v$Version $revision. Review all four files and the change list before signing."
    Get-FileHash -LiteralPath $file
    return
}
if ((Get-Item -LiteralPath $file).Length -gt 65536) { throw 'Oversized manifest.' }
$data=[IO.File]::ReadAllBytes($file)
# Rebuild in another process so package assemblies are never loaded by the signer.
$check=Join-Path $dest.FullName ([guid]::NewGuid().ToString('N')+'.check')
& "$PSHOME\pwsh.exe" -NoProfile -NonInteractive -File "$tools\New-UpdateManifest.ps1" `
    -Version $Version -Revision $revision -Voice $voiceRoot -Effects $effectsRoot -Changes $Changes `
    -Output $check -ExpectedPublicKey $pinFile
if ($LASTEXITCODE) { throw 'Release input validation failed.' }
try {
    if ([Convert]::ToBase64String([IO.File]::ReadAllBytes($check)) -cne [Convert]::ToBase64String($data)) {
        throw 'Reviewed manifest, commit, change list or package contents have changed.'
    }
} finally { [IO.File]::Delete($check) }
& python -B "$tools\core_sync.py" verify --project $root
if ($LASTEXITCODE) {throw 'Cannot verify the locked manifest reader.'}
Add-Type -Path "$root\.leaf-core\desktop\UpgradeManifest.cs"
if ($Action -eq 'Sign') {
    Add-Type -Path "$PSScriptRoot\UpdateKey.cs"
    $rsa=$handle=$password=$null
    try {
        if ($BackupFile) {
            $backup=(Get-Item -LiteralPath $BackupFile).FullName
            $password=Read-Host '输入离线备份密码' -AsSecureString
            $rsa=[LeafVein.Release.UpdateKey]::FromBackup($backup,$password,$pin)
        } else {
            $handle=[LeafVein.Release.UpdateKey]::Open()
            $rsa=[Security.Cryptography.RSACng]::new($handle)
        }
        $null=[LeafVein.Release.UpdateKey]::Check($rsa,$pin)
        $signature=$rsa.SignData($data,[Security.Cryptography.HashAlgorithmName]::SHA256,[Security.Cryptography.RSASignaturePadding]::Pkcs1)
    } finally {
        foreach ($item in $password,$rsa,$handle) { if ($null -ne $item) { $item.Dispose() } }
    }
} else {
    if ((Get-Item -LiteralPath "$file.sig").Length -gt 2048) { throw 'Oversized signature.' }
    $signature=[IO.File]::ReadAllBytes("$file.sig")
}
foreach ($edition in 'voice','effects') {
    foreach ($format in 'exe','zip') {
        $offer=[LeafCore.UpgradeManifest]::VerifyOffer($data,$signature,$xml,'codex',$edition,$format)
        if ($offer.Version -cne $Version -or $offer.Revision -cne $revision) {throw 'Release version mismatch.'}
        "Verified $($offer.FileName) $($offer.Hash)"
    }
}
if ($Action -eq 'Sign') {
    $outputFile=[IO.File]::Open("$file.sig",[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
    try { $outputFile.Write($signature);$outputFile.Flush($true) } finally { $outputFile.Dispose() }
}
Get-FileHash -LiteralPath $file,"$file.sig"
