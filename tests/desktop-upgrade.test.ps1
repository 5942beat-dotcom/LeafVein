#Requires -Version 7.2
# Reproducible small-package proof. Never starts a client or calls a network service.
[CmdletBinding()]
param([Parameter(Mandatory)][string]$Proof)
$ErrorActionPreference='Stop'
$PSNativeCommandUseErrorActionPreference=$true
$destination=[IO.Path]::GetFullPath($Proof)
if($destination.Length -gt 80 -or (Test-Path -LiteralPath $destination)){throw 'Use an unused, short local proof directory.'}
$root=Split-Path -Parent $PSScriptRoot
. "$root\tools\release\PortraitAudio.ps1"
# The synthetic update fixtures need no media. Official packages require
# the allowlisted sequence for Voice and no portrait audio for Effects.
Assert-LeafPortraitAudio 'const pack={};' 'effects' $false
foreach ($probe in @(
    @{Renderer='const pack={};'; Edition='voice'; Required=$true}
    @{Renderer='const pack={"portraitJa":[]}'; Edition='effects'; Required=$false}
    @{Renderer='const pack={"portraitJa":["a","b","c","d","e","f","g","h","i","j"]}'; Edition='voice'; Required=$true}
    @{Renderer='const pack={"portraitJa":[],"portraitJa":[]}'; Edition='voice'; Required=$false}
)) {
    try { Assert-LeafPortraitAudio @probe; throw 'Invalid portrait release input accepted' }
    catch { if ($_.Exception.Message -notmatch '连点日配') { throw } }
}
'PASS reject missing, wrong-edition, unapproved or duplicate portrait audio'
$revision=git -C $root rev-parse HEAD
$null=[IO.Directory]::CreateDirectory($destination)
[IO.File]::WriteAllText("$destination\.synthetic-update",'offline')
$key="$destination\public.xml"
$rsa=[Security.Cryptography.RSA]::Create(2048)
try {
    [IO.File]::WriteAllText($key,$rsa.ToXmlString($false),[Text.UTF8Encoding]::new($false))
    foreach($v in 0,1){
        $version="0.5.$v"
        foreach($edition in 'voice','effects'){
            $suffix=if($edition -eq 'voice'){'-Voice'}else{''}
            $package="$destination\packages\LeafVein-$version$suffix-win-x64"
            $null=[IO.Directory]::CreateDirectory("$package\engine\scripts")
            $null=[IO.Directory]::CreateDirectory("$package\engine\assets")
            $files=@('engine/Desktop.ps1','Start.cmd','engine/scripts/injector.mjs','engine/assets/renderer-inject.js')
            foreach($file in $files){Copy-Item -LiteralPath "$root\$file" -Destination "$package\$file"}
            $meta=[ordered]@{schema=1;host='codex';version=$version;edition=$edition;architecture='x64';localOnly=$false;core=(Get-Content "$root\core.lock" -Raw|ConvertFrom-Json)}
            [IO.File]::WriteAllText("$package\LeafVein.build.json",($meta|ConvertTo-Json -Depth 4 -Compress),[Text.UTF8Encoding]::new($false))
            $files+='LeafVein.build.json'
            & "$root\tools\build-launcher.ps1" -Version $version -UpdatePublicKey $key -Folder $package -Files $files
            [IO.Compression.ZipFile]::CreateFromDirectory($package,"$package.zip",[IO.Compression.CompressionLevel]::Fastest,$true)
            & "$root\tools\build-launcher.ps1" -Version $version -UpdatePublicKey $key -Zip "$package.zip"
        }
        $manifest=if($v){"$destination\LeafVein.updates"}else{"$destination\previous.updates"}
        $params=@{Version=$version;Revision=$revision;Voice="$destination\packages";Effects="$destination\packages";Changes='合成包演练。请勿安装。';Output=$manifest}
        & "$root\tools\New-UpdateManifest.ps1" @params
        if ($v -eq 0) {
            # A mislabeled build can have exactly the same number of files.
            # Do not depend on a local voice pack to exercise this guard.
            $testRoot="$destination\mislabeled"
            $null=[IO.Directory]::CreateDirectory($testRoot)
            $name="LeafVein-$version-Voice-win-x64"
            $bad="$testRoot\$name"
            Copy-Item -LiteralPath "$destination\packages\$name" -Destination $bad -Recurse
            [IO.File]::AppendAllText("$bad\engine\assets\renderer-inject.js",'const preview={"portraitJa":["synthetic"]};')
            [IO.Compression.ZipFile]::CreateFromDirectory($bad,"$bad.zip",[IO.Compression.CompressionLevel]::Fastest,$true)
            & "$root\tools\build-launcher.ps1" -Version $version -UpdatePublicKey $key -Zip "$bad.zip"
            $reject=$params.Clone()
            $reject.Voice=$testRoot
            $reject.Output="$testRoot\unexpected.updates"
            try {
                & "$root\tools\New-UpdateManifest.ps1" @reject
                throw 'Local audio marker was accepted'
            } catch {
                if ($_.Exception.Message -notmatch '仅供本机试听的连点日配' -or (Test-Path -LiteralPath $reject.Output)) { throw }
                'PASS hidden local voice marker rejected despite localOnly=false'
            }
        }
        $sig=$rsa.SignData([IO.File]::ReadAllBytes($manifest),[Security.Cryptography.HashAlgorithmName]::SHA256,[Security.Cryptography.RSASignaturePadding]::Pkcs1)
        [IO.File]::WriteAllBytes("$manifest.sig",$sig)
    }
} finally { $rsa.Dispose() }
$app="$destination\Verify.exe"
& "$env:SystemRoot\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:exe /platform:x64 "/out:$app" /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll "$PSScriptRoot\UpdateFixture.cs"
foreach($edition in 'voice','effects'){
    $suffix=if($edition -eq 'voice'){'-Voice'}else{''}
    foreach($format in 'zip','exe'){
        $assets=0,1|ForEach-Object {"$destination\packages\LeafVein-0.5.$_$suffix-win-x64.$format"}
        # Exit only the short-lived fixture process. An ordinary exception
        # would run its finally clauses and miss this failure mode.
        $name="$edition-$format-exit"
        $PSNativeCommandUseErrorActionPreference=$false
        try {
            & $app "$destination\$name" $destination $assets[0] $assets[1] $edition $format exit *> "$destination\$name.log"
            if($LASTEXITCODE -ne 73 -or !(Select-String -LiteralPath "$destination\$name.log" -Pattern '^exit during copy at ' -Quiet)){
                throw "The worker did not reach the expected checkpoint for $name"
            }
        }finally{$PSNativeCommandUseErrorActionPreference=$true}
        if(Get-ChildItem -LiteralPath "$destination\$name" -Force -Recurse -File){
            throw "Staged files survived early worker exit for $name"
        }
        "PASS $name left no partial files"
        foreach($scenario in 'normal','failed','setup'){
            $name="$edition-$format-$scenario"
            & $app "$destination\$name" $destination $assets[0] $assets[1] $edition $format $scenario *> "$destination\$name.log"
            Get-Content "$destination\$name.log" -Tail 1
        }
    }
}
