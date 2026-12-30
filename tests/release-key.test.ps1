#Requires -Version 7.2
# No named key is opened or created. Nothing from the desktop's personal profile is needed.
param([Parameter(Mandatory)][string]$TempRoot)
$ErrorActionPreference='Stop'
$dir=Get-Item -LiteralPath $TempRoot
$path=Join-Path $dir.FullName (([guid]::NewGuid()).ToString('N')+'.p8')
Add-Type -Path "$PSScriptRoot\..\tools\release\UpdateKey.cs"
$factory=@"
using System;
using System.Security.Cryptography;
public class UpdateKeyFixture {
    public static CngKey Create() {
        var options = new CngKeyCreationParameters {
            Provider = CngProvider.MicrosoftSoftwareKeyStorageProvider,
            KeyUsage = CngKeyUsages.Signing, ExportPolicy = CngExportPolicies.AllowExport
        };
        options.Parameters.Add(new CngProperty("Length", BitConverter.GetBytes(3072), CngPropertyOptions.None));
        return CngKey.Create(CngAlgorithm.Rsa, null, options);
    }
}
"@
Add-Type -TypeDefinition $factory
function New-SamplePassword {
    $p=[Security.SecureString]::new()
    foreach ($c in [Security.Cryptography.RandomNumberGenerator]::GetBytes(32)) {
        $p.AppendChar([char](257+[int]$c))
    }
    $p.MakeReadOnly()
    return $p
}
function Expect-Rejection($name,[scriptblock]$run) {
    $thrown=$false
    try { & $run } catch { $thrown=$true }
    if (!$thrown) { throw "Accepted $name" }
    "PASS rejected $name"
}
$owned=$false
$handle=$rsa=$password=$other=$backup=$null
try {
    $handle=[UpdateKeyFixture]::Create()
    if (!$handle.IsEphemeral) { throw 'Not ephemeral' }
    $rsa=[Security.Cryptography.RSACng]::new($handle)
    $pin=[Text.Encoding]::ASCII.GetBytes($rsa.ToXmlString($false))
    $password=New-SamplePassword
    $other=New-SamplePassword
    Expect-Rejection 'mismatched password confirmation' {
        [LeafVein.Release.UpdateKey]::Backup($rsa,$password,$other,$pin,$path)
    }
    if ([IO.File]::Exists($path)) {throw 'Unexpected output'}
    [LeafVein.Release.UpdateKey]::Backup($rsa,$password,$password,$pin,$path)
    $owned=$true
    $hash=Get-FileHash -LiteralPath $path
    $backup=[LeafVein.Release.UpdateKey]::FromBackup($path,$password,$pin)
    if ($backup.ToXmlString($false) -cne $rsa.ToXmlString($false)) { throw 'Key mismatch' }
    'PASS ephemeral encrypted backup, readback, sign and verify'
    Expect-Rejection 'wrong password' { [LeafVein.Release.UpdateKey]::FromBackup($path,$other,$pin) }
    Expect-Rejection 'wrong public key' { [LeafVein.Release.UpdateKey]::FromBackup($path,$password,[byte[]](0)) }
    Expect-Rejection 'existing output' { [LeafVein.Release.UpdateKey]::Backup($rsa,$password,$password,$pin,$path) }
    if ((Get-FileHash -LiteralPath $path).Hash -cne $hash.Hash) {throw 'Backup overwritten'}
} finally {
    foreach ($item in $backup,$password,$other,$rsa,$handle) { if ($null -ne $item) {$item.Dispose()} }
    if ($owned) { [IO.File]::Delete($path) }
}
