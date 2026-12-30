# Windows PowerShell 5.1 x64. Load the packaged assembly without invoking Main.
# All shortcuts, package targets, client images and management data are synthetic.
param([Parameter(Mandatory)][string]$Root)
$ErrorActionPreference='Stop'
$base=(Get-Item -LiteralPath $Root).FullName
$assembly=[Reflection.Assembly]::LoadFile((Join-Path $base 'LeafVein.exe'))
$type=$assembly.GetType('LeafVein.DesktopShortcut',$true)
$flags=[Reflection.BindingFlags]'Static,NonPublic'
$create=$type.GetMethod('Create',$flags)
$isolated=$type.GetMethod('CreateAt',$flags)
if(!$create -or !$create.IsAssembly -or $create.ReturnType -ne [void] -or $type.IsPublic -or
   ($create.GetParameters().ParameterType.FullName -join ',') -cne 'System.String,System.String,System.String' -or
   !$isolated -or !$isolated.IsPrivate){throw 'Unexpected compiled desktop shortcut interface'}
. (Join-Path $base 'engine\Windows.ps1')
. (Join-Path $base 'engine\Shortcuts.ps1')

function Assert-Shortcut($Ok,[string]$Message){
  if(!$Ok){throw "FAIL $Message"}
  "PASS $Message"
}
function Assert-ShortcutRefused([scriptblock]$Operation,[string]$Message){
  $refused=$false
  try {& $Operation} catch {
    $cause=$_.Exception.GetBaseException()
    if($cause -isnot [IO.IOException] -and $cause -isnot [IO.InvalidDataException]){throw}
    $refused=$true
  }
  Assert-Shortcut $refused $Message
}
function New-IsolatedShortcut([string]$Package=$release,[string]$Desktop=$ctx.Desktop,
                              [string]$Startup=$ctx.Startup,[string]$Client=$ctx.Executable){
  $isolated.Invoke($null,[object[]]@($Package.PSObject.BaseObject,$dataDir.PSObject.BaseObject,$Client.PSObject.BaseObject,$Desktop.PSObject.BaseObject,$Startup.PSObject.BaseObject))
}
function Get-FixtureHash([string]$Path){
  (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash
}
function Assert-EmptySlot([string]$Message){
  Assert-Shortcut (!(Test-Path -LiteralPath $path) -and !(Test-Path -LiteralPath $record) -and
    ![IO.Directory]::GetFiles($ctx.Desktop,'LeafVein-*.lnk').Length) $Message
}

# Keep this script ASCII-safe when the host writes UTF-8 without a BOM.
$leaf=([string][char]0x53f6)+[char]0x8109
$dot=[char]0x00b7
$description='LeafVein '+$dot+' '+$leaf+[char]0x4e3b+[char]0x9898
$tempRoot=[IO.Path]::GetFullPath([IO.Path]::GetTempPath())
if($tempRoot -notmatch '\A[A-Za-z]:\\' -or
   [IO.DriveInfo]::new([IO.Path]::GetPathRoot($tempRoot)).DriveType -ne 'Fixed'){
  throw 'A local fixed temporary volume is required'
}
$scratch=Join-Path $tempRoot ('LV-'+[guid]::NewGuid().ToString('N'))
Assert-DreamSkinNoReparseComponents $scratch
if(Test-Path -LiteralPath $scratch){throw 'Scratch path already occupied'}
$release=Join-Path $scratch ($leaf+' package A')
$other=Join-Path $scratch 'package B'
$dataDir=Join-Path $scratch 'data\LeafVein'
$ctx=[pscustomobject]@{
  Desktop=Join-Path $scratch ($leaf+' desktop')
  Programs=Join-Path $scratch 'programs'
  Startup=Join-Path $scratch 'programs\Startup'
  Store=Join-Path $dataDir 'shortcuts-v1'
  Launcher=Join-Path $release 'Start.cmd'
  Executable=Join-Path $scratch 'store fixture\app\ChatGPT.exe'
}
$path=Join-Path $ctx.Desktop ('ChatGPT '+$dot+' '+$leaf+'.lnk')
$record=Join-Path $ctx.Store 'Desktop-LeafVein.json'
$target=Join-Path $release 'LeafVein.exe'
$otherTarget=Join-Path $other 'LeafVein.exe'
$otherLauncher=Join-Path $other 'Start.cmd'
$ordinary=Join-Path $ctx.Desktop 'ChatGPT.lnk'
$codex=Join-Path $ctx.Desktop 'Codex.lnk'
[void][IO.Directory]::CreateDirectory($scratch)
try {
  foreach($dir in $ctx.Desktop,$ctx.Startup,$dataDir,$release,$other,([IO.Path]::GetDirectoryName($ctx.Executable))){
    [void][IO.Directory]::CreateDirectory($dir)
  }
  foreach($file in $ctx.Launcher,$target,$otherLauncher,$otherTarget,$ctx.Executable,$ordinary,$codex){
    [IO.File]::WriteAllText($file,'inert fixture only')
  }
  $ordinaryHash=Get-FixtureHash $ordinary
  $codexHash=Get-FixtureHash $codex
  Assert-ShortcutRefused {New-IsolatedShortcut -Desktop $ctx.Startup} 'refuse Startup itself'
  $nested=Join-Path $ctx.Startup 'nested'
  [void][IO.Directory]::CreateDirectory($nested)
  Assert-ShortcutRefused {New-IsolatedShortcut -Desktop $nested} 'refuse descendants of Startup'
  Assert-Shortcut (![IO.Directory]::GetFiles($ctx.Startup,'*.lnk',[IO.SearchOption]::AllDirectories).Length) 'Startup remains empty'
  Assert-ShortcutRefused {New-IsolatedShortcut -Client $otherTarget} 'reject unrelated icon executable'
  [IO.File]::Delete($target)
  Assert-ShortcutRefused {New-IsolatedShortcut} 'missing portable launcher cannot select a fallback target'
  [IO.File]::WriteAllText($target,'inert fixture only')
  [IO.File]::Delete($ctx.Launcher)
  Assert-ShortcutRefused {New-IsolatedShortcut} 'missing Start.cmd cannot establish package ownership'
  [IO.File]::WriteAllText($ctx.Launcher,'inert fixture only')
  Assert-EmptySlot 'invalid inputs leave no shortcut or record'

  $redirect=Join-Path $scratch 'redirect'
  [void][IO.Directory]::CreateDirectory($redirect)
  foreach($junction in $ctx.Store,(Join-Path $scratch 'linked desktop')){
    [void](New-Item -ItemType Junction -Path $junction -Value $redirect)
    try {
      $desktop=if($junction -eq $ctx.Store){$ctx.Desktop}else{$junction}
      Assert-ShortcutRefused {New-IsolatedShortcut -Desktop $desktop} 'refuse a redirected desktop or management directory'
      Assert-Shortcut (![IO.Directory]::GetFileSystemEntries($redirect).Length) 'no writes through a junction'
    } finally {[IO.Directory]::Delete($junction,$false)}
  }
  [IO.File]::WriteAllText($ctx.Store,'occupied')
  try {
    Assert-ShortcutRefused {New-IsolatedShortcut} 'a file occupying the data directory prevents publication'
    Assert-Shortcut ([IO.File]::ReadAllText($ctx.Store) -ceq 'occupied' -and ![IO.File]::Exists($path) -and
      ![IO.Directory]::GetFiles($ctx.Desktop,'LeafVein-*.lnk').Length) 'failed publication preserves the blocker and cleans staging'
  } finally {[IO.File]::Delete($ctx.Store)}

  New-IsolatedShortcut
  $row=Get-LeafShortcut $ctx 'Desktop-LeafVein'
  Assert-Shortcut ($row.Action -ceq 'Remove' -and $row.Path -ieq $path -and $row.Record -ieq $record -and
    (Get-LeafLinkType $ctx $path) -ceq 'LeafVein') 'packaged manager recognizes the compiled entry'
  $shell=New-Object -ComObject WScript.Shell
  $link=$shell.CreateShortcut($path)
  Assert-Shortcut ($link.TargetPath -ieq $target -and !$link.Arguments -and $link.WindowStyle -eq 1 -and
    $link.WorkingDirectory -ieq $release -and $link.Description -ceq $description -and
    $link.IconLocation -match ('\A'+[regex]::Escape($ctx.Executable)+',\s*0\z')) 'portable target, empty arguments, work directory, description and Store icon'
  $saved=[IO.File]::ReadAllText($record,[Text.Encoding]::UTF8) | ConvertFrom-Json
  $linkHash=Get-FixtureHash $path
  $recordHash=Get-FixtureHash $record
  Assert-Shortcut ($saved.Version -eq 1 -and $saved.Path -ieq $path -and $saved.Launcher -ieq $ctx.Launcher -and
    $saved.Digest -ceq $linkHash -and $saved.Original -ceq '' -and $saved.OriginalDigest -ceq '') 'v1 record has exact package ownership and uppercase SHA256'
  $stamp=[datetime]::UtcNow.AddDays(-1)
  [IO.File]::SetLastWriteTimeUtc($path,$stamp)
  [IO.File]::SetLastWriteTimeUtc($record,$stamp)
  $linkTime=[IO.File]::GetLastWriteTimeUtc($path)
  $recordTime=[IO.File]::GetLastWriteTimeUtc($record)
  New-IsolatedShortcut
  Add-LeafDesktopShortcut $ctx
  Assert-ShortcutRefused {New-IsolatedShortcut -Package $other} 'a second package cannot claim the entry'
  Assert-Shortcut ((Get-FixtureHash $path) -ceq $linkHash -and (Get-FixtureHash $record) -ceq $recordHash -and
    [IO.File]::GetLastWriteTimeUtc($path) -eq $linkTime -and [IO.File]::GetLastWriteTimeUtc($record) -eq $recordTime) 'repeated opt-in and foreign ownership leave both files untouched'
  $originalLink=[IO.File]::ReadAllBytes($path)
  $originalRecord=[IO.File]::ReadAllBytes($record)
  Invoke-LeafShortcut $ctx $row
  Assert-EmptySlot 'packaged manager removes both compiled files'

  [IO.File]::WriteAllBytes($path,$originalLink)
  Assert-ShortcutRefused {New-IsolatedShortcut} 'a matching but unowned filename cannot be adopted'
  Assert-Shortcut ((Get-FixtureHash $path) -ceq $linkHash -and ![IO.File]::Exists($record)) 'unowned shortcut survives unchanged'
  [IO.File]::Delete($path)
  [IO.File]::WriteAllBytes($record,$originalRecord)
  Assert-ShortcutRefused {New-IsolatedShortcut} 'an orphaned record prevents recreation'
  Assert-Shortcut ((Get-FixtureHash $record) -ceq $recordHash -and ![IO.File]::Exists($path)) 'orphaned record survives unchanged'
  [IO.File]::WriteAllBytes($path,$originalLink)
  $link=$shell.CreateShortcut($path)
  $link.TargetPath=$otherTarget
  $link.Save()
  $foreignHash=Get-FixtureHash $path
  Assert-ShortcutRefused {New-IsolatedShortcut} 'changed shortcut digest is refused'
  $saved.Digest=$foreignHash
  [IO.File]::WriteAllBytes($record,[Text.Encoding]::UTF8.GetBytes(($saved | ConvertTo-Json -Compress)))
  $foreignRecord=Get-FixtureHash $record
  Assert-ShortcutRefused {New-IsolatedShortcut} 'matching digest cannot authorize another package target'
  Assert-Shortcut ((Get-LeafShortcut $ctx 'Desktop-LeafVein').Action -ceq 'Blocked' -and
    (Get-FixtureHash $path) -ceq $foreignHash -and (Get-FixtureHash $record) -ceq $foreignRecord) 'foreign target and record remain intact'
  $link.TargetPath=$target
  $link.Arguments='--unexpected'
  $link.Save()
  $saved.Digest=Get-FixtureHash $path
  [IO.File]::WriteAllBytes($record,[Text.Encoding]::UTF8.GetBytes(($saved | ConvertTo-Json -Compress)))
  Assert-ShortcutRefused {New-IsolatedShortcut} 'matching digest cannot authorize extra arguments'
  [IO.File]::WriteAllBytes($path,$originalLink)
  [IO.File]::WriteAllBytes($record,$originalRecord)
  Invoke-LeafShortcut $ctx (Get-LeafShortcut $ctx 'Desktop-LeafVein')
  Add-LeafDesktopShortcut $ctx
  $scriptLink=Get-FixtureHash $path
  $scriptRecord=Get-FixtureHash $record
  New-IsolatedShortcut
  Assert-Shortcut ((Get-FixtureHash $path) -ceq $scriptLink -and (Get-FixtureHash $record) -ceq $scriptRecord) 'compiled opt-in preserves a valid script-created entry'
  Invoke-LeafShortcut $ctx (Get-LeafShortcut $ctx 'Desktop-LeafVein')
  Assert-EmptySlot 'no dedicated shortcut or staging file remains'
  Assert-Shortcut ((Get-FixtureHash $ordinary) -ceq $ordinaryHash -and (Get-FixtureHash $codex) -ceq $codexHash) 'ordinary ChatGPT and Codex entries are untouched'
} finally {
  [IO.Directory]::Delete($scratch,$true)
}
