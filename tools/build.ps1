#Requires -Version 7.2
# Build the Windows ZIP and a standalone HTML file using pre-verified inputs.
[CmdletBinding()]
param(
  [Parameter(Mandatory)][string]$NodeExe,
  [string]$Output=(Join-Path $PSScriptRoot '..\dist'),
  [string]$Day,
  [string]$Night,
  [string]$Cinema,
  [ValidateSet('Effects','Japanese')][string]$Edition='Effects',
  [string]$Whispers,
  [string]$Version='0.4.0-beta.2'
)
$ErrorActionPreference='Stop'
$env:NODE_OPTIONS=''
$root=Split-Path -Parent $PSScriptRoot
$node=(Get-Item -LiteralPath $NodeExe).FullName
$signature=Get-AuthenticodeSignature -LiteralPath $node
if((Get-FileHash -LiteralPath $node -Algorithm SHA256).Hash -ine '48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e' -or
   $signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch 'CN=OpenJS Foundation'){
  throw 'Use the unmodified Node.js v24.24.0 Windows x64 executable.'
}
if($Whispers -and $Edition -ne 'Japanese'){throw 'In-app recordings require the Japanese edition.'}
if($Edition -eq 'Japanese' -and !$Cinema){throw 'The Japanese edition needs both films in -Cinema.'}
$parsedVersion=$Version -as [semver]
if(!$parsedVersion -or $parsedVersion.ToString() -cne $Version){throw 'Invalid semantic version.'}
$editionName=if($Edition -eq 'Japanese'){'-JP'}else{''}
$buildName="LeafVein-${Version}${editionName}-win-x64"
$target=[IO.Path]::GetFullPath($Output,(Get-Location).Path)
$dir=Join-Path $target $buildName
$zip=$dir+'.zip'
foreach($path in $dir,$zip,(Join-Path $target 'SHA256SUMS'),(Join-Path $target 'Studio.html')){
  if(Test-Path -LiteralPath $path){throw "Build target already exists. Choose an empty output directory. $path"}
}
if([bool]$Day -ne [bool]$Night){throw 'Provide both day and night prints, or neither.'}
$films=@()
if($Cinema){
  $folder=Get-Item -LiteralPath $Cinema
  if(!$folder.PSIsContainer -or $folder.LinkType){throw 'Expected a local film directory.'}
  foreach($cut in 'short.mp4','full.mp4'){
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
# An explicit manifest avoids carrying logs, profiles, user artwork and other
# working files from the development machine into the release.
$manifest=@(
  'README.md','SECURITY.md','LICENSE','THIRD_PARTY_NOTICES.md','快速开始.txt',
  'docs/development.md','docs/guide.md','docs/download.svg','docs/voice.svg','docs/workbench.svg',
  'docs/cover-light.png','docs/cover-dark.png','docs/workspace.png','docs/workspace-dark.png',
  'docs/layout.png','docs/studio.png','docs/settings.png','docs/appearance.png','docs/whispers.png',
  'Start.cmd','Check.cmd','Apply.cmd','Default.cmd','Settings.cmd','Restore.cmd','Shortcut.cmd',
  'legal/engine.txt','legal/node.txt','legal/rhinelab-ui.txt','legal/reference-notice.txt','legal/china-cities.txt',
  'engine/LeafVein.ps1','engine/Theme.ps1','engine/Session.ps1','engine/Windows.ps1',
  'engine/Shortcuts.ps1','engine/ShortcutDialog.ps1','engine/Desktop.ps1','engine/Listener.cs',
  'engine/Shell.cs','engine/scripts/opening-audio.mjs',
  'engine/assets/dream-skin.css','engine/assets/renderer-inject.js',
  'engine/assets/safe-css-policy.json','engine/assets/safe-css-validator.mjs',
  'engine/assets/selectors.json','engine/assets/theme-package-validator.mjs','engine/assets/theme-preferences.mjs',
  'engine/scripts/image-metadata.mjs','engine/scripts/injector.mjs','engine/scripts/print.mjs','engine/scripts/rl09-limits.mjs',
  'engine/scripts/opening.mjs','engine/scripts/shortcuts.mjs',
  'engine/LocationDialog.ps1','engine/scripts/location.mjs',
  'studio/leaf-fit.css','studio/leaf-entry.css','studio/leaf-usage.css','studio/leaf-intro.js','studio/leaf-usage.js',
  'studio/layout-ui.js','studio/layout-model.js','studio/layout-png.cjs','studio/layout.js','studio/layout.css',
  'studio/settings.js','studio/settings.css','studio/framing.js','studio/movie.js',
  'studio/appearance.js','studio/solar.js','studio/cities.js',
  'themes/theme.json','themes/light/theme.css','themes/light/codex-theme.txt',
  'themes/dark/theme.css','themes/dark/codex-theme.txt'
)
function Copy-LeafFile([string]$Source,[string]$Relative) {
  $out=Join-Path $dir $Relative
  [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($out))
  [IO.File]::Copy($Source,$out,$false)
}
foreach($file in $manifest){Copy-LeafFile (Join-Path $root $file) $file}
# Both desktop editions include foreground timing and captions. Only an
# explicitly supplied Japanese recording pack may enable speech.
$takes=if($Whispers){(Get-Item -LiteralPath $Whispers).FullName}else{'--captions'}
& $node (Join-Path $PSScriptRoot 'whispers.mjs') $dir $takes
if($LASTEXITCODE){throw 'Could not package the in-app reminders.'}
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
& $node (Join-Path $PSScriptRoot 'studio.mjs') $dir @prints
if($LASTEXITCODE){throw 'Studio build failed.'}
$index=Join-Path $target 'Studio.html'
[IO.File]::Copy((Join-Path $dir 'Studio.html'),$index,$false)
# Write one directory, forward-slash paths and a fixed timestamp on every host.
$archive=[IO.Compression.ZipFile]::Open($zip,[IO.Compression.ZipArchiveMode]::Create)
try {
  foreach($entry in $manifest+@('runtime/node.exe','themes/background.png','themes/dark/background.png','Studio.html')){
    $item=$archive.CreateEntry("$buildName/$entry",[IO.Compression.CompressionLevel]::Optimal)
    $item.LastWriteTime=[DateTimeOffset]::new(2026,12,24,0,0,0,[TimeSpan]::Zero)
    $sourceStream=[IO.File]::OpenRead((Join-Path $dir $entry))
    try {
      $entryStream=$item.Open()
      try {$sourceStream.CopyTo($entryStream)} finally {$entryStream.Dispose()}
    } finally {$sourceStream.Dispose()}
  }
} finally { $archive.Dispose() }
$hashes=foreach($file in $zip,$index){
  # Publish the shared standalone Studio once, alongside the effects edition.
  if($Edition -eq 'Japanese' -and $file -eq $index){continue}
  (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()+'  '+[IO.Path]::GetFileName($file)
}
[IO.File]::WriteAllText((Join-Path $target 'SHA256SUMS'),($hashes -join [char]10)+[char]10)
$hashes
