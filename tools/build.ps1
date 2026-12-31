#Requires -Version 7.2
# Build the Windows ZIP and a standalone HTML file using pre-verified inputs.
[CmdletBinding()]
param(
  [Parameter(Mandatory)][string]$NodeExe,
  [string]$Output=(Join-Path $PSScriptRoot '..\dist'),
  [string]$Day,
  [string]$Night,
  [string]$Cinema,
  [ValidateSet('Effects','Japanese','Trilingual')][string]$Edition='Effects',
  [string]$Whispers,
  [string]$CompletionAudio,
  [switch]$OneClick,
  [string]$UpdatePublicKey,
  [string]$Version='0.5.2',
  [string]$PortraitExpressions,
  [string]$PortraitJapanese,
  [string]$PortraitSpeaking,
  [string]$ReleasePortraitJapanese,
  [switch]$VerifyOnly,
  [switch]$Keep,
  [string]$LocalSpineCanvas
)
$ErrorActionPreference='Stop'
if($Keep -and !$VerifyOnly){throw '-Keep requires -VerifyOnly'}
$env:NODE_OPTIONS=''
$root=Split-Path -Parent $PSScriptRoot
$coreFiles=& "$PSScriptRoot\use-core.ps1"
$coreLock=Get-Content -LiteralPath (Join-Path $root 'core.lock') -Raw|ConvertFrom-Json
$node=(Get-Item -LiteralPath $NodeExe).FullName
$signature=Get-AuthenticodeSignature -LiteralPath $node
if((Get-FileHash -LiteralPath $node -Algorithm SHA256).Hash -ine '48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e' -or
   $signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch 'CN=OpenJS Foundation'){
  throw 'Use the unmodified Node.js v24.24.0 Windows x64 executable.'
}
if($Whispers -and $Edition -eq 'Effects'){throw 'The effects edition cannot contain speech.'}
if($PortraitExpressions -and $Edition -ne 'Trilingual'){throw 'Portrait expressions require Trilingual.'}
if($PortraitJapanese -and $ReleasePortraitJapanese){throw 'Choose either local preview or release portrait audio.'}
if(($PortraitJapanese -or $ReleasePortraitJapanese) -and $Edition -ne 'Trilingual'){throw 'Japanese portrait replies require Trilingual.'}
if($PortraitSpeaking -and !$PortraitExpressions){throw 'Speaking artwork needs the matching Trilingual portrait expressions.'}
if($Edition -ne 'Trilingual' -and $CompletionAudio){throw 'Only Trilingual accepts task notifications.'}
if($Edition -eq 'Trilingual' -and (!$Whispers -or !$Cinema -or !$CompletionAudio)){throw 'Trilingual requires -Cinema, -Whispers and -CompletionAudio.'}
if($Edition -eq 'Japanese' -and !$Cinema){throw 'The Japanese edition needs both films in -Cinema.'}
$parsedVersion=$Version -as [semver]
if(!$parsedVersion -or $parsedVersion.ToString() -cne $Version){throw 'Invalid semantic version.'}
# Only the two maintained, stable Codex editions use the official update feed.
# An explicit empty string keeps a local build offline. Tests supply their own pin.
if (!$PSBoundParameters.ContainsKey('UpdatePublicKey') -and $Edition -ne 'Japanese' -and
    $Version -cmatch '^[0-9]+\.[0-9]+\.[0-9]+$') {
  $UpdatePublicKey=(Get-Item -LiteralPath "$PSScriptRoot\LeafVein.UpdateKey.xml").FullName
}
$editionName=@{Effects='';Japanese='-JP';Trilingual='-Voice'}[$Edition]
$buildName="LeafVein-${Version}${editionName}-win-x64"
if($VerifyOnly -and !$PSBoundParameters.ContainsKey('Output')){
  $Output=Join-Path $root 'build\checks'
}
$target=[IO.Path]::GetFullPath($Output,(Get-Location).Path)
# Keep a local audition out of the normal four-file distribution directory.
# The filenames inside the private directory still match the launcher format.
if ($LocalSpineCanvas -and $Edition -ne 'Trilingual') { throw 'Local Spine preview requires Trilingual.' }
if ($PortraitJapanese -or $LocalSpineCanvas) {
  $target=Join-Path $target 'LocalPreview'
  Write-Warning '已启用本地预览资源。输出到 LocalPreview，不可用于发行清单。'
}
if($VerifyOnly){
  . "$PSScriptRoot\verify-build.ps1"
  $verification=New-LeafVerification $target
  $target=$verification.Folder
  Write-Host "Verification directory: $target"
}
$dir=Join-Path $target $buildName
$zip=$dir+'.zip'
$exe=$dir+'.exe'
if($OneClick -and (Test-Path -LiteralPath $exe)){throw "Launcher target already exists: $exe"}
foreach($path in $dir,$zip,(Join-Path $target 'SHA256SUMS'),(Join-Path $target 'Studio.html')){
  if(Test-Path -LiteralPath $path){throw "Build target already exists. Choose an empty output directory. $path"}
}
if([bool]$Day -ne [bool]$Night){throw 'Provide both day and night prints, or neither.'}
$films=@()
if($Cinema){
  $folder=Get-Item -LiteralPath $Cinema
  if(!$folder.PSIsContainer -or $folder.LinkType){throw 'Expected a local film directory.'}
  $cuts=@('short.mp4','full.mp4')
  if($Edition -eq 'Trilingual'){$cuts+=@('short-zh.mp4','full-zh.mp4','short-en.mp4','full-en.mp4')}
  foreach($cut in $cuts){
    $movie=Get-Item -LiteralPath (Join-Path $folder.FullName $cut)
    if($movie.PSIsContainer -or $movie.LinkType -or $movie.Length -lt 64 -or $movie.Length -gt 48MB){throw "Invalid film file $cut"}
    $inputStream=[IO.File]::OpenRead($movie.FullName)
    try{
      $head=New-Object byte[] 12
      if($inputStream.Read($head,0,12) -ne 12 -or [Text.Encoding]::ASCII.GetString($head,4,4) -cne 'ftyp'){throw "Expected MP4 $cut"}
    }finally{$inputStream.Dispose()}
    $films+=$movie
  }
}
$prints=@()
if($Day){
  $prints=@((Get-Item -LiteralPath $Day).FullName,(Get-Item -LiteralPath $Night).FullName)
} else {
  $Day=Join-Path $root 'themes/background.png'
  $Night=Join-Path $root 'themes/dark/background.png'
}
. (Join-Path $root 'engine/Theme.ps1')
if((Read-LeafImage $Day).Tone -ne 'light' -or (Read-LeafImage $Night).Tone -ne 'dark'){
  throw 'Expected a light and a dark 3840 x 2160 PNG.'
}
$alerts=@{}
if($Edition -eq 'Trilingual'){
  # External, opt-in input. Ignore any other recordings and sidecars.
  $audioRoot=Get-Item -LiteralPath $CompletionAudio
  if(!$audioRoot.PSIsContainer -or $audioRoot.LinkType){throw 'Expected a task recordings directory.'}
  foreach($lang in '','en','zh'){
    $folder=if($lang){Get-Item -LiteralPath (Join-Path $audioRoot.FullName $lang)}else{$audioRoot}
    if(!$folder.PSIsContainer -or $folder.LinkType){throw "Invalid task recording directory $lang"}
    $takes=@('approval-01','complete-01','complete-02')
    if($lang -eq 'zh'){$takes+=@('approval-02','approval-03')}
    foreach($take in $takes){
      $file=Get-Item -LiteralPath (Join-Path $folder.FullName "$take.mp3")
      if($file.PSIsContainer -or $file.LinkType -or $file.Length -lt 1024 -or $file.Length -gt 512KB){
        throw "Invalid task recording: $lang/$take"
      }
      $stream=$file.OpenRead()
      try{
        $header=[byte[]]::new(3)
        if($stream.Read($header,0,3) -ne 3 -or
           ([Text.Encoding]::ASCII.GetString($header) -cne 'ID3' -and
            !($header[0] -eq 0xff -and ($header[1] -band 0xfe) -eq 0xfa))){
          throw "Expected an MP3 task recording: $lang/$take"
        }
      }finally{$stream.Dispose()}
      $alerts[(('audio/completion',$lang,$file.Name | Where-Object {$_}) -join '/')]=$file.FullName
    }
  }
}
# An explicit manifest avoids carrying logs, profiles, user artwork and other
# working files from the development machine into the release.
$manifest=@(
  'README.md','SECURITY.md','LICENSE','THIRD_PARTY_NOTICES.md','快速开始.txt',
  'docs/development.md','docs/guide.md','docs/download.svg','docs/download-dark.svg','docs/voice.svg','docs/voice-dark.svg','docs/workbench.svg',
  'docs/cover-light.png','docs/cover-dark.png','docs/workspace.png','docs/workspace-dark.png',
  'docs/layout.png','docs/studio.png','docs/settings.png','docs/appearance.png','docs/whispers.png',
  'Start.cmd','Check.cmd','Apply.cmd','Default.cmd','Settings.cmd','Restore.cmd','Shortcut.cmd',
  'legal/leafvein-mit.txt','legal/engine.txt','legal/node.txt','legal/rhinelab-ui.txt','legal/reference-notice.txt','legal/china-cities.txt',
  'engine/Instances.ps1','engine/Workspace.ps1','engine/scripts/workspace-pipe.mjs','engine/scripts/workspace-session.mjs',
  'engine/LeafVein.ps1','engine/Welcome.ps1','engine/Rhine.ps1','engine/Rhine.xaml','engine/Theme.ps1','engine/Session.ps1','engine/Windows.ps1',
  'engine/Shortcuts.ps1','engine/ShortcutDialog.ps1','engine/Desktop.ps1','engine/Listener.cs',
  'engine/Shell.cs','engine/scripts/opening-audio.mjs',
  'engine/assets/dream-skin.css','engine/assets/renderer-inject.js',
  'engine/assets/safe-css-policy.json','engine/assets/safe-css-validator.mjs',
  'engine/assets/selectors.json','engine/assets/theme-package-validator.mjs','engine/assets/theme-preferences.mjs',
  'engine/scripts/image-metadata.mjs','engine/scripts/injector.mjs','engine/scripts/print.mjs','engine/scripts/rl09-limits.mjs',
  'engine/scripts/opening.mjs','engine/scripts/desktop-actions.mjs','engine/scripts/first-run.mjs','engine/scripts/shortcuts.mjs',
  'engine/LocationDialog.ps1','engine/scripts/location.mjs',
  'studio/leaf-fit.css','studio/leaf-entry.css','studio/leaf-usage.css','studio/leaf-intro.js','studio/leaf-usage.js',
  'studio/layout-ui.js','studio/layout-model.js','studio/layout-png.cjs','studio/layout.js','studio/layout.css',
  'studio/settings.js','studio/settings.css','studio/framing.js','studio/movie.js',
  'studio/appearance.js','studio/solar.js','studio/cities.js',
  'themes/theme.json','themes/light/theme.css','themes/light/codex-theme.txt',
  'themes/dark/theme.css','themes/dark/codex-theme.txt'
)
$manifest+=@('engine/scripts/preference-transfer.mjs','engine/scripts/desktop-pipe.mjs','engine/scripts/preference-watch.mjs','engine/scripts/opening-exchange.mjs',
  'engine/scripts/workspace-entry.mjs','engine/scripts/preferences.mjs',
  'engine/scripts/watch-bootstrap.cjs','engine/scripts/workspace-control.mjs','engine/scripts/workspace-surface.mjs')
$editionDocs=@('README.md','SECURITY.md','THIRD_PARTY_NOTICES.md','快速开始.txt','docs/guide.md')
$overlay=@()
if($Edition -ne 'Japanese'){
  $overlay+=$editionDocs
  $manifest+=@('docs/welcome-light.png','docs/welcome-dark.png','docs/welcome-preferences.png')
  if($Edition -eq 'Effects'){$overlay+='docs/welcome-preferences.png'}
  $manifest+=if($Edition -eq 'Trilingual'){'docs/first-voice.png'}else{'docs/first-effects.png'}
}
if($Edition -eq 'Trilingual'){
  $overlay+=@(
    'engine/assets/renderer-inject.js','engine/scripts/print.mjs',
    'studio/appearance.js','studio/layout.js','studio/leaf-usage.css','studio/leaf-usage.js',
    'studio/movie.js','studio/settings.css','studio/settings.js'
  )
  $modules=@(
    'studio/appearance-mode.js','studio/break-schedule.js','studio/completion-alert.js',
    'studio/health-ui.js','studio/hotkeys-ui.js','studio/hotkeys.js','studio/pacing.js',
    'studio/quiet-hours-ui.js','studio/theme-slots-ui.js','studio/typography.css','studio/typography.js',
    'engine/scripts/completion-voices.mjs','engine/scripts/theme-lint.mjs',
    'engine/scripts/theme-slot-summary.mjs','engine/scripts/theme-slots.mjs'
  )
  $overlay+=$modules
  $manifest+=$modules
}
function Copy-LeafFile([string]$Source,[string]$Relative) {
  $out=Join-Path $dir $Relative
  [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($out))
  [IO.File]::Copy($Source,$out,$false)
}
foreach($file in $manifest){
  $base=if($file -in $overlay){Join-Path $root "editions/$Edition"}else{$root}
  if($file -in 'Start.cmd','Settings.cmd','Apply.cmd','Default.cmd','Restore.cmd','Check.cmd','Shortcut.cmd'){$base=$PSScriptRoot}
  $key=if($file -in $overlay){"editions/$Edition/$file"}else{$file}
  if($coreFiles.Contains($key)){
    $path=Join-Path $dir $file
    [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($path))
    [IO.File]::WriteAllBytes($path,$coreFiles[$key])
  }else{Copy-LeafFile (Join-Path $base $file) $file}
}
# Optional trusted build input, never read JavaScript from the model picker.
if ($LocalSpineCanvas) {
  $runtime = Get-Content -LiteralPath $LocalSpineCanvas -Raw -Encoding utf8
  if ($runtime -notmatch 'spine\.canvas') { throw 'Expected a Spine Canvas classic script.' }
  $layout = Join-Path $dir 'studio/layout.js'
  $wrapper = "
function leafSpineRuntime(){
$runtime
return spine;
}
"
  [IO.File]::AppendAllText($layout,$wrapper,[Text.UTF8Encoding]::new($false))
}
$metadata=[ordered]@{schema=1;host='codex';version=$Version;edition=$(if($Edition -eq 'Trilingual'){'voice'}elseif($Edition -eq 'Japanese'){'japanese'}else{'effects'});architecture='x64';
  core=$coreLock;cinema=($films.Count -gt 0);taskAudio=[bool]$CompletionAudio;localOnly=[bool]($PortraitJapanese -or $LocalSpineCanvas)}
[IO.File]::WriteAllText((Join-Path $dir 'LeafVein.build.json'),($metadata|ConvertTo-Json -Depth 5 -Compress),[Text.UTF8Encoding]::new($false))
$manifest+='LeafVein.build.json'
foreach($file in ($alerts.Keys | Sort-Object)){
  Copy-LeafFile $alerts[$file] $file
  $manifest+=$file
}
& (Join-Path $PSScriptRoot 'build-tray.ps1') -Output (Join-Path $dir 'engine/LeafVein.Tray.exe')
$manifest+='engine/LeafVein.Tray.exe'
# Both desktop editions include foreground timing and captions. Only an
# explicitly supplied recording pack may enable speech.
$takes=if($Whispers){(Get-Item -LiteralPath $Whispers).FullName}else{'--captions'}
$options=@()
if($Edition -eq 'Trilingual'){$options+='--trilingual'}
if($PortraitExpressions){$options+=(Get-Item -LiteralPath $PortraitExpressions).FullName}
$portraitAudio=if($ReleasePortraitJapanese){$ReleasePortraitJapanese}else{$PortraitJapanese}
if($portraitAudio){$options+=@('--portrait-ja',(Get-Item -LiteralPath $portraitAudio).FullName)}
if($PortraitSpeaking){$options+=@('--speaking-art',(Get-Item -LiteralPath $PortraitSpeaking).FullName)}
& $node (Join-Path $PSScriptRoot 'whispers.mjs') $dir $takes @options
if($LASTEXITCODE){throw 'Could not package the in-app reminders.'}
if($ReleasePortraitJapanese){
  . "$PSScriptRoot\release\PortraitAudio.ps1"
  Assert-LeafPortraitAudio ([IO.File]::ReadAllText((Join-Path $dir 'engine/assets/renderer-inject.js'))) 'voice' $true
}
if($films.Count){
  & (Join-Path $PSScriptRoot 'build-audio.ps1') -Output (Join-Path $dir 'engine/LeafVein.Audio.exe')
  & $node (Join-Path $PSScriptRoot 'cinema.mjs') $dir $Edition
  if($LASTEXITCODE){throw 'Cinema preview build failed.'}
  $manifest+=@('engine/LeafVein.Audio.exe','开屏预览.html')
}
foreach($film in $films){
  $relative='cinema/'+$film.Name
  Copy-LeafFile $film.FullName $relative
  $manifest+=$relative
}
Copy-LeafFile $node 'runtime/node.exe'
Copy-LeafFile (Get-Item -LiteralPath $Day).FullName 'themes/background.png'
Copy-LeafFile (Get-Item -LiteralPath $Night).FullName 'themes/dark/background.png'
& $node (Join-Path $PSScriptRoot 'studio.mjs') --packaged $dir @prints
if($LASTEXITCODE){throw 'Studio build failed.'}
$index=Join-Path $target 'Studio.html'
[IO.File]::Copy((Join-Path $dir 'Studio.html'),$index,$false)
$manifest+=@('runtime/node.exe','themes/background.png','themes/dark/background.png','Studio.html')
& (Join-Path $PSScriptRoot 'build-launcher.ps1') -Version $parsedVersion -UpdatePublicKey $UpdatePublicKey -Folder $dir -Files $manifest
$manifest+='LeafVein.exe'
# Write one directory, forward-slash paths and a fixed timestamp on every host.
$archive=[IO.Compression.ZipFile]::Open($zip,[IO.Compression.ZipArchiveMode]::Create)
try {
  foreach($entry in $manifest){
    # The published films are already compressed. Store them verbatim so
    # the first launch need not inflate them before verifying the files.
    $level=if($entry -like 'cinema/*.mp4'){[IO.Compression.CompressionLevel]::NoCompression}
           else{[IO.Compression.CompressionLevel]::Optimal}
    $item=$archive.CreateEntry("$buildName/$entry",$level)
    $item.LastWriteTime=[DateTimeOffset]::new(2026,12,24,0,0,0,[TimeSpan]::Zero)
    $sourceStream=[IO.File]::OpenRead((Join-Path $dir $entry))
    try {
      $entryStream=$item.Open()
      try {$sourceStream.CopyTo($entryStream)} finally {$entryStream.Dispose()}
    } finally {$sourceStream.Dispose()}
  }
} finally { $archive.Dispose() }
$artifacts=@($zip,$index)
if($OneClick){
  & (Join-Path $PSScriptRoot 'build-launcher.ps1') -Version $parsedVersion -UpdatePublicKey $UpdatePublicKey -Zip $zip
  $artifacts+=$exe
}
$hashes=foreach($file in $artifacts){
  # Publish the shared standalone Studio once, alongside the effects edition.
  if($Edition -ne 'Effects' -and $file -eq $index){continue}
  (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()+'  '+[IO.Path]::GetFileName($file)
}
[IO.File]::WriteAllText((Join-Path $target 'SHA256SUMS'),($hashes -join [char]10)+[char]10)
if($VerifyOnly){
  Complete-LeafVerification -Run $verification -Name $buildName -Manifest $manifest -Checksums $hashes -OneClick:$OneClick -Keep:$Keep
}else{
  $hashes
}
