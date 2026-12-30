# Windows PowerShell 5.1. All .lnk writes stay inside a fresh test directory.
param([string]$Scratch=[IO.Path]::GetTempPath(),[switch]$Keep)
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$engine=Join-Path (Split-Path -Parent $PSScriptRoot) 'engine'
. (Join-Path $engine 'Windows.ps1')
. (Join-Path $engine 'Shortcuts.ps1')

$script:passed=0
function Assert-Result($Ok,$Name){
  if(!$Ok){throw "FAILED $Name"}
  $script:passed++
  "PASS $Name"
}
function Assert-Rejected($Operation,$Name){
  $rejected=$false
  try {& $Operation} catch {$rejected=$true}
  Assert-Result $rejected $Name
}
function New-TestLink($Path,$Target,$Arguments=''){
  $link=(New-Object -ComObject WScript.Shell).CreateShortcut($Path)
  $link.TargetPath=$Target
  $link.Arguments=$Arguments
  $link.Save()
}

$scratchRoot=[IO.Path]::GetFullPath($Scratch)
$caseName='LeafVein 测试 '+[Guid]::NewGuid().ToString('N')
$root=Join-Path $scratchRoot $caseName
if(Test-Path -LiteralPath $root){throw 'Test directory already exists.'}
$explorer=Join-Path ([Environment]::GetFolderPath('Windows')) 'explorer.exe'
$app='shell:AppsFolder\OpenAI.Codex_2p2nqsd0c76g0!App'
$realExe=(Get-LeafShortcutContext).Executable
$ctx=[pscustomobject]@{
  Desktop=Join-Path $root '桌 面'; Programs=Join-Path $root '用户 Programs'
  Startup=Join-Path $root '用户 Programs\Startup'; Store=Join-Path $root '用户 数据\shortcuts-v1'
  Launcher=Join-Path $root '叶脉 发行\Start.cmd'
  Executable=if($realExe){$realExe}else{Join-Path $root 'app\ChatGPT.exe'}
}
foreach($dir in $ctx.Desktop,$ctx.Startup,([IO.Path]::GetDirectoryName($ctx.Launcher))){
  [void][IO.Directory]::CreateDirectory($dir)
}
$marker=Join-Path ([IO.Path]::GetDirectoryName($ctx.Launcher)) 'opened.ok'
$fixture=@('@echo off','if /I not "%CD%\"=="%~dp0" exit /b 91','echo LeafVein>"%~dp0opened.ok"','exit /b 0')
[IO.File]::WriteAllLines($ctx.Launcher,$fixture,[Text.Encoding]::ASCII)
if(!$realExe){
  [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($ctx.Executable))
  [IO.File]::WriteAllText($ctx.Executable,'Test fixture only')
}
$entries=@(Get-LeafShortcuts $ctx)
Assert-Result ($entries.Count -eq 1 -and $entries[0].Action -eq 'Create' -and !(Test-Path -LiteralPath $ctx.Store)) 'inspection is read only'
$create=$entries[0]
Invoke-LeafShortcut $ctx $create
$remove=Get-LeafShortcut $ctx $create.Key
Assert-Result ($remove.Action -eq 'Remove' -and (Get-LeafLinkType $ctx $remove.Path) -eq 'LeafVein') 'dedicated link points at local Start.cmd'
# Exercise ShellExecute on the newly created link. Its target is the marker-only fixture above.
Start-Process -FilePath $remove.Path -WindowStyle Hidden -Wait -ErrorAction Stop
Assert-Result ([IO.File]::Exists($marker) -and [IO.File]::ReadAllText($marker).Trim() -ceq 'LeafVein') 'the Windows shell opens Start.cmd with its own Chinese and space-containing working directory'
Assert-Rejected {Invoke-LeafShortcut $ctx $create} 'stale create cannot overwrite an occupied slot'
$launcher=$ctx.Launcher
$ctx.Launcher=Join-Path $root 'moved\Start.cmd'
Assert-Rejected {Invoke-LeafShortcut $ctx $remove} 'a different release folder cannot remove the link'
$ctx.Launcher=$launcher
[IO.File]::Move($remove.Path,"$($remove.Path).moved")
Assert-Rejected {Invoke-LeafShortcut $ctx $remove} 'a missing link cannot be silently removed'
[IO.File]::Move("$($remove.Path).moved",$remove.Path)
$bytes=[IO.File]::ReadAllBytes($remove.Path)
New-TestLink $remove.Path $explorer '--custom'
$foreignDigest=Get-LeafLinkDigest (Read-LeafLinkFile $remove.Path)
Assert-Rejected {Add-LeafDesktopShortcut $ctx} 'opt-in cannot claim a different target'
Assert-Result ((Get-LeafLinkDigest (Read-LeafLinkFile $remove.Path)) -ceq $foreignDigest) 'changed target remains intact'
Assert-Rejected {Invoke-LeafShortcut $ctx $remove} 'edited dedicated link cannot be deleted'
Assert-Result ((Get-LeafShortcut $ctx $create.Key).Action -eq 'Blocked') 'changed ownership is visible'
[IO.File]::WriteAllBytes($remove.Path,$bytes)
Invoke-LeafShortcut $ctx $remove
Assert-Result (!(Test-Path -LiteralPath $remove.Path) -and !(Test-Path -LiteralPath $remove.Record)) 'dedicated entry and record removed together'
$support=Join-Path (Split-Path -Parent $ctx.Launcher) 'engine'
[void][IO.Directory]::CreateDirectory($support)
$entry=Join-Path $support 'Desktop.ps1'
[IO.File]::Copy((Join-Path $engine 'Desktop.ps1'),$entry)
$fake=@'
param([string]$Action,[string]$ExpectedOwner,[switch]$ConfirmClose)
if($ExpectedOwner){$Action+=" $ExpectedOwner $($ConfirmClose.IsPresent)"}
[IO.File]::WriteAllText((Join-Path (Split-Path -Parent $PSScriptRoot) "opened.ok"), $Action)
'@
[IO.File]::WriteAllText((Join-Path $support 'LeafVein.ps1'),$fake)
Add-LeafDesktopShortcut $ctx
$quiet=Get-LeafShortcut $ctx 'Desktop-LeafVein'
Add-LeafDesktopShortcut $ctx
Assert-Result ((Get-LeafShortcut $ctx 'Desktop-LeafVein').Digest -eq $quiet.Digest) 'first-launch opt-in does not replace a dedicated link that already works'
$quietLink=(New-Object -ComObject WScript.Shell).CreateShortcut($quiet.Path)
Assert-Result ($quietLink.IconLocation -match ('^'+[regex]::Escape($ctx.Executable)+',\s*0$')) 'desktop link keeps the original ChatGPT application icon'
Assert-Result ($quiet.Action -eq 'Remove' -and $quietLink.WindowStyle -eq 7 -and
  $quietLink.TargetPath -ieq (Join-Path $PSHOME 'powershell.exe') -and
  $quietLink.Arguments -ceq ('-NoLogo -NoProfile -STA -WindowStyle Hidden -File "'+$entry+'"')) 'fixed Windows PowerShell host and quoted launcher'
$proc=Start-Process -FilePath $quiet.Path -WindowStyle Hidden -PassThru -Wait -ErrorAction Stop
Assert-Result ($proc.ExitCode -eq 0 -and [IO.File]::ReadAllText($marker) -ceq 'Open') 'the desktop wrapper opens the same application in a Chinese path with spaces'
& $entry -Action Restore -ExpectedOwner '234-567'
Assert-Result ([IO.File]::ReadAllText($marker) -ceq 'Restore 234-567 False') 'targeted restore checks the same owner and never bypasses confirmation'
Assert-Rejected {& $entry -Action Restore -ExpectedOwner '234-567 -ConfirmClose'} 'invalid owner token rejected'
$other=Join-Path $root 'foreign.lnk'
$testLink=(New-Object -ComObject WScript.Shell).CreateShortcut($other)
$testLink.TargetPath=$quietLink.TargetPath
$testLink.Description=$quietLink.Description
$testLink.Arguments=$quietLink.Arguments+' -Extra'
$testLink.Save()
Assert-Result (!(Get-LeafLinkType $ctx $other)) 'a similar PowerShell shortcut with extra arguments is foreign'
Assert-Result ($quietLink.Description -ceq 'LeafVein · 叶脉主题') 'a new shortcut does not promise a specific mode'
$testLink.Description='LeafVein · 叶脉独立主题窗口'
$testLink.Save()
Assert-Result (!(Get-LeafLinkType $ctx $other)) 'a legacy description never authorizes different arguments'
$testLink.Arguments=$quietLink.Arguments
$testLink.Save()
Assert-Result ((Get-LeafLinkType $ctx $other) -ceq 'LeafVein') 'unchanged historical target and arguments keep the old managed type'
# An upgrade in the test folder must still recognize a legacy desktop link.
$portable=Join-Path (Split-Path -Parent $ctx.Launcher) 'LeafVein.exe'
[IO.File]::WriteAllText($portable,'fixture only, never executed')
Assert-Result ((Get-LeafLinkType $ctx $quiet.Path) -ceq 'LeafVein') 'legacy script link stays recognizable after adding the portable launcher'
Invoke-LeafShortcut $ctx $quiet
Add-LeafDesktopShortcut $ctx
$built=Get-LeafShortcut $ctx 'Desktop-LeafVein'
$link=(New-Object -ComObject WScript.Shell).CreateShortcut($built.Path)
Assert-Result ($built.Action -eq 'Remove' -and $link.TargetPath -ieq $portable -and !$link.Arguments -and $link.WindowStyle -eq 1) 'packaged desktop link opens the verified launcher with no arguments'
$link.Arguments='-Extra'
$link.Save()
Assert-Result (!(Get-LeafLinkType $ctx $built.Path)) 'unrecognized portable arguments are never managed'
$link.Arguments=''
$link.Save()
Invoke-LeafShortcut $ctx (Get-LeafShortcut $ctx 'Desktop-LeafVein')
[IO.File]::Delete($portable)
New-TestLink $create.Path $explorer $app
Assert-Rejected {Invoke-LeafShortcut $ctx $create} 'a foreign same-name file cannot be replaced'

$menu=Join-Path $ctx.Programs 'Codex.lnk'
$desk=Join-Path $ctx.Desktop 'ChatGPT.lnk'
$auto=Join-Path $ctx.Startup 'ChatGPT.lnk'
$variant='shell:AppsFolder\OPENAI.CODEX_2P2NQSD0C76G0!App'
foreach($arguments in @($variant,('"'+$variant+'"'))){
  New-TestLink $menu $explorer $arguments
  Assert-Result ((Get-LeafLinkType $ctx $menu) -ceq 'AppsFolder') 'Store link accepts package casing only'
}
foreach($arguments in @($variant.Replace('!App','!app'),$variant.Replace('!App','!Skydive'),($variant+' x'),$variant.Replace('2P2N','AAAA'))){
  New-TestLink $menu $explorer $arguments
  Assert-Result (!(Get-LeafLinkType $ctx $menu)) 'wrong App ID, extra argument or unrelated family is not a Store link'
}
New-TestLink $menu $explorer $app
New-TestLink $desk $ctx.Executable
$unverified=$ctx.PSObject.Copy()
$unverified.Executable=$null
$refusal=Get-LeafShortcut $unverified 'Desktop-ChatGPT'
Assert-Result ($refusal.Action -eq 'Blocked' -and $refusal.Reason.Contains('安装与签名')) 'unavailable Store verification is not a changed shortcut'
New-TestLink $auto $explorer $app
$replace=Get-LeafShortcut $ctx 'Programs-Codex'
Assert-Result ($replace.Action -eq 'Replace' -and (Get-LeafShortcut $ctx 'Desktop-ChatGPT').Action -eq 'Replace') 'explicit Store and explorer shortcuts detected'
Assert-Result (@(Get-LeafShortcuts $ctx | Where-Object {$_.Path -eq $auto}).Count -eq 0) 'no Startup traversal'
Assert-Rejected {Get-LeafShortcut $ctx 'Programs-Startup\ChatGPT'} 'arbitrary or nested keys refused'
$programs=$ctx.Programs
$ctx.Programs=$ctx.Startup
Assert-Result ((Get-LeafShortcut $ctx 'Programs-ChatGPT').Action -eq 'Blocked') 'redirected Programs folder cannot target Startup'
$ctx.Programs=$programs
New-TestLink $menu $explorer ('"'+$app+'"')
Assert-Rejected {Invoke-LeafShortcut $ctx $replace} 'valid replacement changed since confirmation'
$replace=Get-LeafShortcut $ctx 'Programs-Codex'
$original=[IO.File]::ReadAllBytes($menu)
$lock=[IO.File]::Open($menu,'Open','Read','Read')
try {Assert-Rejected {Invoke-LeafShortcut $ctx $replace} 'locked original cannot be replaced'}
finally {$lock.Dispose()}
Assert-Result (![IO.File]::Exists($replace.Record) -and (Get-LeafLinkDigest ([IO.File]::ReadAllBytes($menu))) -ceq $replace.Digest) 'failed replacement leaves the original and releases the slot'
Invoke-LeafShortcut $ctx $replace
$restore=Get-LeafShortcut $ctx $replace.Key
Assert-Result ($restore.Action -eq 'Restore' -and [IO.File]::Exists($restore.Record)) 'record created before handoff'
$backup=[IO.File]::ReadAllBytes($restore.Record)
[IO.File]::WriteAllText($restore.Record,'{"Version":1}')
Assert-Rejected {Invoke-LeafShortcut $ctx $restore} 'invalid backup refused'
[IO.File]::WriteAllBytes($restore.Record,$backup)
$managed=[IO.File]::ReadAllBytes($menu)
New-TestLink $menu $ctx.Executable '--extra'
Assert-Rejected {Invoke-LeafShortcut $ctx $restore} 'user edit after replacement survives restore request'
Assert-Result ([IO.File]::Exists($restore.Record) -and !(Get-LeafLinkType $ctx $menu)) 'edited file and original backup retained'
[IO.File]::WriteAllBytes($menu,$managed)
Invoke-LeafShortcut $ctx $restore
Assert-Result ([Convert]::ToBase64String([IO.File]::ReadAllBytes($menu)) -ceq [Convert]::ToBase64String($original)) 'restored original is byte-for-byte identical'
Assert-Result (![IO.File]::Exists($restore.Record)) 'completed restore releases its slot'
# A Store update can retire a direct, versioned path. Never put an unverified
# executable back, and never lose the original bytes on a refused restore.
$direct=Get-LeafShortcut $ctx 'Desktop-ChatGPT'
Invoke-LeafShortcut $ctx $direct
$revert=Get-LeafShortcut $ctx $direct.Key
$changed=$ctx.PSObject.Copy()
$changed.Executable=Join-Path $root 'updated\app\ChatGPT.exe'
Assert-Rejected {Invoke-LeafShortcut $changed $revert} 'cannot restore a direct link targeting a different installation'
Assert-Result ([IO.File]::Exists($revert.Record) -and
  (Get-LeafLinkDigest ([IO.File]::ReadAllBytes($desk))) -ceq $revert.Digest) 'changed Store installation retains the managed link and backup'
Invoke-LeafShortcut $ctx $revert
Assert-Result ((Get-LeafLinkDigest ([IO.File]::ReadAllBytes($desk))) -ceq $direct.Digest) 'verified direct link restores exactly'

foreach($argsText in ($app+' --extra'),($app.Replace('!App','!Skydive')),''){
  New-TestLink $menu $explorer $argsText
  Assert-Result ((Get-LeafShortcut $ctx 'Programs-Codex').Action -eq 'Blocked') 'additional arguments and unrelated Explorer targets refused'
}
New-TestLink $desk $ctx.Executable '--profile'
Assert-Result ((Get-LeafShortcut $ctx 'Desktop-ChatGPT').Action -eq 'Blocked') 'extra arguments on executable refused'
New-TestLink $desk $ctx.Launcher
Assert-Result ((Get-LeafShortcut $ctx 'Desktop-ChatGPT').Action -eq 'Blocked') 'proxy launcher not mistaken for Store shortcut'
if($realExe){
  $native=Join-Path $ctx.Desktop 'Codex.lnk'
  New-TestLink $native $app
  Assert-Result ((Get-LeafShortcut $ctx 'Desktop-Codex').Action -eq 'Replace') 'native AppsFolder PIDL is recognized'
  $nativeSky=Join-Path $ctx.Programs 'ChatGPT.lnk'
  New-TestLink $nativeSky ($app.Replace('!App','!Skydive'))
  Assert-Result ((Get-LeafShortcut $ctx 'Programs-ChatGPT').Action -eq 'Blocked') 'native Skydive PIDL refused'
}
# Simulate two Store versions and two release directories entirely in scratch.
# The executable fixtures are inert and no link in this scenario is launched.
$oldA=$ctx.PSObject.Copy()
$oldA.Desktop=Join-Path $root '商店升级测试'
$oldA.Executable=Join-Path $root 'WindowsApps\OpenAI.Codex_1.0.0.0_x64__2p2nqsd0c76g0\app\ChatGPT.exe'
$currentA=$oldA.PSObject.Copy()
$currentA.Executable=Join-Path $root 'WindowsApps\OpenAI.Codex_2.0.0.0_x64__2p2nqsd0c76g0\app\ChatGPT.exe'
$releaseB=$currentA.PSObject.Copy()
$releaseB.Launcher=Join-Path $root '发行目录 B\Start.cmd'
[void][IO.Directory]::CreateDirectory($oldA.Desktop)
foreach($fixturePath in $oldA.Executable,$currentA.Executable,$releaseB.Launcher){
  [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($fixturePath))
  [IO.File]::WriteAllText($fixturePath,'inert fixture')
}
$upgradePath=Join-Path $oldA.Desktop 'ChatGPT.lnk'
New-TestLink $upgradePath $oldA.Executable
$beforeUpgrade=Get-LeafShortcut $oldA 'Desktop-ChatGPT'
Invoke-LeafShortcut $oldA $beforeUpgrade
[IO.File]::Delete($oldA.Executable)
$snapshot=Get-LeafShortcut $currentA $beforeUpgrade.Key
$recordBytes=[IO.File]::ReadAllBytes($snapshot.Record)
$managedBytes=[IO.File]::ReadAllBytes($snapshot.Path)
Assert-Result ($snapshot.Action -ceq 'Restore' -and (Get-LeafShortcut $releaseB $snapshot.Key).Action -ceq 'Blocked') 'only directory A can restore its managed entry after a Store upgrade'
Assert-Rejected {Invoke-LeafShortcut $currentA $snapshot} 'ordinary restore never silently substitutes the current Store entry'
Assert-Rejected {Invoke-LeafShortcut $releaseB $snapshot -ConfirmedStoreExecutable $releaseB.Executable} 'directory B cannot recover an entry owned by A'
$missingStore=$currentA.PSObject.Copy()
$missingStore.Executable=$null
Assert-Rejected {Invoke-LeafShortcut $missingStore $snapshot -OfferStoreRecovery} 'unverified installation cannot offer recovery'
Assert-Rejected {Invoke-LeafShortcut $oldA $snapshot -OfferStoreRecovery} 'a disappeared executable is not restored from a stale context'
$offer=Invoke-LeafShortcut $currentA $snapshot -OfferStoreRecovery
Assert-Result ($offer.Entry -ceq $app -and $offer.Executable -ceq $currentA.Executable) 'recovery offers the stable main application identity'
Assert-Result ((Get-LeafLinkDigest (Read-LeafLinkFile $snapshot.Path)) -ceq $snapshot.Digest -and
  (Get-LeafLinkDigest (Read-LeafLinkFile $snapshot.Record 2097152)) -ceq $snapshot.RecordDigest) 'an unanswered recovery offer preserves both files'
Assert-Rejected {Invoke-LeafShortcut $currentA $snapshot -ConfirmedStoreExecutable $oldA.Executable} 'confirmation is bound to the verified installation'
Assert-Rejected {Invoke-LeafShortcut $missingStore $snapshot -ConfirmedStoreExecutable $offer.Executable} 'lost verification after confirmation prevents recovery'

# Even a self-consistent altered backup must pass the original identity and
# argument checks and agree with the managed link's historical icon.
$badPath=Join-Path $root 'altered-backup.lnk'
foreach($badTarget in $oldA.Executable,(Join-Path $root 'unrelated\app\ChatGPT.exe')){
  $badArgs=if($badTarget -eq $oldA.Executable){'--extra'}else{''}
  New-TestLink $badPath $badTarget $badArgs
  $badBytes=[IO.File]::ReadAllBytes($badPath)
  $badRecord=[Text.Encoding]::UTF8.GetString($recordBytes) | ConvertFrom-Json
  $badRecord.Original=[Convert]::ToBase64String($badBytes)
  $badRecord.OriginalDigest=Get-LeafLinkDigest $badBytes
  [IO.File]::WriteAllText($snapshot.Record,($badRecord | ConvertTo-Json -Compress))
  $badSelection=Get-LeafShortcut $currentA $snapshot.Key
  Assert-Rejected {Invoke-LeafShortcut $currentA $badSelection -OfferStoreRecovery} 'custom arguments or an unrelated ChatGPT.exe cannot offer recovery'
  Assert-Rejected {Invoke-LeafShortcut $currentA $badSelection -ConfirmedStoreExecutable $offer.Executable} 'explicit recovery cannot override an invalid backup target'
  Assert-Rejected {Invoke-LeafShortcut $currentA $snapshot -ConfirmedStoreExecutable $offer.Executable} 'changed backup invalidates the pending confirmation'
}
[IO.File]::WriteAllBytes($snapshot.Record,$recordBytes)
New-TestLink $snapshot.Path $explorer '--foreign'
$foreignDigest=Get-LeafLinkDigest (Read-LeafLinkFile $snapshot.Path)
Assert-Rejected {Invoke-LeafShortcut $currentA $snapshot -ConfirmedStoreExecutable $offer.Executable} 'foreign link appearing after the offer is protected'
Assert-Result ((Get-LeafLinkDigest (Read-LeafLinkFile $snapshot.Path)) -ceq $foreignDigest) 'foreign link is byte-for-byte untouched'
[IO.File]::WriteAllBytes($snapshot.Path,$managedBytes)
$recordLock=[IO.File]::Open($snapshot.Record,'Open','Read','Read')
try {Assert-Rejected {Invoke-LeafShortcut $currentA $snapshot -ConfirmedStoreExecutable $offer.Executable} 'locked record prevents archival and publication'}
finally {$recordLock.Dispose()}
Assert-Result ((Get-LeafLinkDigest (Read-LeafLinkFile $snapshot.Path)) -ceq $snapshot.Digest -and
  (Get-LeafLinkDigest (Read-LeafLinkFile $snapshot.Record 2097152)) -ceq $snapshot.RecordDigest) 'failed archival rolls back the staged managed link'
$archive=Invoke-LeafShortcut $currentA $snapshot -ConfirmedStoreExecutable $offer.Executable
$recovered=(New-Object -ComObject WScript.Shell).CreateShortcut($snapshot.Path)
Assert-Result ($recovered.TargetPath -ieq $explorer -and $recovered.Arguments -ceq $app -and
  (Get-LeafLinkType $currentA $snapshot.Path) -ceq 'AppsFolder') 'confirmed recovery publishes only the verified AppsFolder entry'
Assert-Result (![IO.File]::Exists($snapshot.Record) -and [IO.Path]::GetDirectoryName($archive) -ieq $currentA.Store -and
  (Get-LeafLinkDigest (Read-LeafLinkFile $archive 2097152)) -ceq $snapshot.RecordDigest) 'complete original record survives outside the active slot'
$takeB=Get-LeafShortcut $releaseB $snapshot.Key
Assert-Result ($takeB.Action -ceq 'Replace') 'directory B can manage the restored Store entry after A releases it'
Invoke-LeafShortcut $releaseB $takeB
$restoreB=Get-LeafShortcut $releaseB $snapshot.Key
Invoke-LeafShortcut $releaseB $restoreB -OfferStoreRecovery
Assert-Result ((Get-LeafLinkDigest (Read-LeafLinkFile $snapshot.Path)) -ceq $takeB.Digest -and
  (Get-LeafLinkDigest (Read-LeafLinkFile $archive 2097152)) -ceq $snapshot.RecordDigest) 'B restores AppsFolder exactly and preserves A original backup'
Assert-Result (@(Get-ChildItem -LiteralPath $oldA.Desktop -File -Filter 'LeafVein-*.lnk*').Count -eq 0) 'recovery leaves no staged links'

$ctx.Executable=$null
New-TestLink $menu $explorer $app
Assert-Result ((Get-LeafShortcut $ctx 'Programs-Codex').Action -eq 'Blocked') 'missing verified Store installation prevents replacement'
Assert-Result (@(Get-ChildItem -LiteralPath $ctx.Desktop,$ctx.Programs -File -Filter 'LeafVein-*.lnk*').Count -eq 0) 'no staging files left behind'
if(!$Keep){
  $actual=(Get-Item -LiteralPath $root -Force).FullName
  if($actual -ine [IO.Path]::GetFullPath((Join-Path $scratchRoot $caseName))){throw 'Unexpected scratch directory.'}
  Assert-DreamSkinNoReparseComponents $actual
  Remove-Item -LiteralPath $actual -Recurse -Force -ErrorAction Stop
}
"Passed $script:passed shortcut checks."
