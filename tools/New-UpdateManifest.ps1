#Requires -Version 7.2
# Produce the exact unsigned LeafCore/2 bytes. Signing belongs to the release
# operator, outside the build. Never put a private key into this directory.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidatePattern('^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$')][string]$Version,
    [Parameter(Mandatory)][ValidatePattern('^[0-9a-f]{40}$')][string]$Revision,
    [Parameter(Mandatory)][string]$Voice,
    [Parameter(Mandatory)][string]$Effects,
    [Parameter(Mandatory)][string]$Changes,
    [Parameter(Mandatory)][string]$Output,
    [string]$ExpectedPublicKey
)
$ErrorActionPreference='Stop'
if ([version]::Parse($Version).ToString(3) -cne $Version -or $Revision -cnotmatch '^[0-9a-f]{40}$') { throw 'Invalid version or revision' }
$utf8=[Text.UTF8Encoding]::new($false,$true)
$changes=$Changes.Replace("`r`n","`n").Trim()
if (!$changes -or $changes.Length -gt 2048 -or $changes -match '[\x00-\x09\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]') { throw 'Invalid change list' }
$note=[Convert]::ToBase64String($utf8.GetBytes($changes))
if ($note.Length -gt 8192) { throw 'Change list is too long' }
function Get-StreamDigest([IO.Stream]$Stream) {
    try { [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($Stream)).ToLowerInvariant() }
    finally { $Stream.Dispose() }
}
$lines=[Collections.Generic.List[string]]::new()
$lines.Add('LeafCore/2')
$keyDigest=$null
if ($ExpectedPublicKey) {
    $keyDigest=(Get-FileHash -LiteralPath $ExpectedPublicKey -Algorithm SHA256).Hash.ToLowerInvariant()
    $expectedCore=Get-Content -LiteralPath "$PSScriptRoot\..\core.lock" -Raw|ConvertFrom-Json
}
foreach ($edition in 'voice','effects') {
    $suffix=if($edition -eq 'voice'){'-Voice'}else{''}
    $root=if($edition -eq 'voice'){$Voice}else{$Effects}
    $name="LeafVein-$Version$suffix-win-x64"
    $archive=Get-Item -LiteralPath (Join-Path $root "$name.zip")
    $outer=Get-Item -LiteralPath (Join-Path $root "$name.exe")
    $zipHash=(Get-FileHash -LiteralPath $archive.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    $app=[Reflection.Assembly]::LoadFile($outer.FullName)
    if ((Get-StreamDigest $app.GetManifestResourceStream('LeafVein.zip')) -cne $zipHash) { throw 'EXE/ZIP mismatch' }
    $zip=[IO.Compression.ZipFile]::OpenRead($archive.FullName)
    $rows=[Collections.Generic.SortedDictionary[string,string]]::new([StringComparer]::Ordinal)
    $seen=[Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
    [long]$size=0
    try {
        foreach ($entry in $zip.Entries) {
            if (!$entry.FullName.StartsWith("$name/",[StringComparison]::Ordinal)) { throw 'Wrong package root' }
            $relative=$entry.FullName.Substring($name.Length+1)
            if (!$relative -or $relative -match '(^|/)(\.{1,2}|)(/|$)|[\\:\x00-\x1f]' -or !$seen.Add($relative)) {throw 'Ambiguous path'}
            $rows.Add($relative,(Get-StreamDigest $entry.Open()))
            $size+=$entry.Length
        }
        foreach ($required in 'LeafVein.exe','Start.cmd','engine/Desktop.ps1','engine/scripts/injector.mjs','engine/assets/renderer-inject.js','LeafVein.build.json') {
            if (!$rows.ContainsKey($required)) { throw "Missing $required" }
        }
        $reader=[IO.StreamReader]::new($zip.GetEntry("$name/LeafVein.build.json").Open(),$utf8)
        try { $meta=$reader.ReadToEnd() | ConvertFrom-Json } finally { $reader.Dispose() }
        if ($meta.schema -ne 1 -or $meta.host -cne 'codex' -or $meta.version -cne $Version -or $meta.edition -cne $edition -or $meta.architecture -cne 'x64') {throw 'Invalid package identity'}
        if ($meta.localOnly -isnot [bool] -or $meta.localOnly) {
            throw '发行包必须明确排除本机试听素材。请移除 -PortraitJapanese 重新构建。'
        }
        # Verify the embedded clips independently of the packer's localOnly flag.
        . "$PSScriptRoot\release\PortraitAudio.ps1"
        $renderer=$zip.GetEntry("$name/engine/assets/renderer-inject.js")
        if ($renderer.Length -lt 1 -or $renderer.Length -gt 64MB) { throw 'Unexpected renderer size' }
        $reader=[IO.StreamReader]::new($renderer.Open(),$utf8)
        try { $script=$reader.ReadToEnd() } finally { $reader.Dispose() }
        $requireAudio=$edition -ceq 'voice' -and [version]$Version -ge [version]'0.5.1' -and [bool]$ExpectedPublicKey
        Assert-LeafPortraitAudio $script $edition $requireAudio
        if ($ExpectedPublicKey -and ($meta.core.schema -ne $expectedCore.schema -or
            $meta.core.contract -ne $expectedCore.contract -or $meta.core.commit -cne $expectedCore.commit -or
            $meta.core.manifestSha256 -cne $expectedCore.manifestSha256)) {throw 'Wrong core lock'}
        $buffer=[IO.MemoryStream]::new()
        $launcher=$zip.GetEntry("$name/LeafVein.exe").Open()
        try { $launcher.CopyTo($buffer); $inner=[Reflection.Assembly]::Load($buffer.ToArray()) }
        finally { $launcher.Dispose(); $buffer.Dispose() }
        foreach ($assembly in $app,$inner) {
            $stream=$assembly.GetManifestResourceStream('LeafVein.UpdateKey')
            if (!$stream) {throw 'Missing embedded update key'}
            $digest=Get-StreamDigest $stream
            if ($keyDigest -and $keyDigest -cne $digest) {throw 'Mixed update key'}
            $keyDigest=$digest
        }
    } finally { $zip.Dispose() }
    $tree=[Text.StringBuilder]::new()
    foreach ($row in $rows.GetEnumerator()) { $null=$tree.Append($row.Value).Append(' ').Append($row.Key).Append("`n") }
    $treeHash=Get-StreamDigest ([IO.MemoryStream]::new($utf8.GetBytes($tree.ToString())))
    foreach ($format in 'exe','zip') {
        $file=if($format -eq 'zip'){$archive}else{$outer}
        $sha=if($format -eq 'zip'){$zipHash}else{(Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()}
        if ($file.Length -gt 1GB -or $size -gt 1GB) {throw 'Package exceeds the supported size'}
        $lines.Add("codex $edition $format $Version $($file.Length) $sha $($file.Name) x64 $Revision $size $treeHash $note")
    }
}
$bytes=[Text.Encoding]::ASCII.GetBytes(($lines -join "`n")+"`n")
$outputFile=[IO.File]::Open([IO.Path]::GetFullPath($Output),[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
try { $outputFile.Write($bytes); $outputFile.Flush($true) } finally { $outputFile.Dispose() }
