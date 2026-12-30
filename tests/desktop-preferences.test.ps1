# Windows PowerShell 5.1 x64. Reflect only the preference store, never Main or Open.
param([Parameter(Mandatory)][string]$Root)
$ErrorActionPreference='Stop'
$exe=(Get-Item -LiteralPath (Join-Path $Root 'LeafVein.exe')).FullName
$type=[Reflection.Assembly]::LoadFile($exe).GetType('LeafVein.DesktopPreferences',$true)
$flags=[Reflection.BindingFlags]'Instance,NonPublic'
$ctor=$type.GetConstructor($flags,$null,[type[]]@([string]),$null)
$modeProperty=$type.GetProperty('Mode',$flags)
$meterProperty=$type.GetProperty('Meter',$flags)
$beginMethod=$type.GetMethod('Begin',$flags)
$saveMethod=$type.GetMethod('Save',$flags)
if(!$type.IsSealed -or $type.IsPublic -or !$ctor -or !$modeProperty -or !$meterProperty -or !$beginMethod -or !$saveMethod){
  throw 'Missing internal desktop preference contract'
}

function Assert-Preference($Condition,[string]$Label){
  if(!$Condition){throw "FAIL $Label"}
}
function New-Preferences {
  $ctor.Invoke([object[]]@($box.PSObject.BaseObject))
}
function Assert-Choice($Store,$Mode,$Meter){
  Assert-Preference ([object]::Equals($modeProperty.GetValue($Store,$null),$Mode) -and
    [object]::Equals($meterProperty.GetValue($Store,$null),$Meter)) "confirmed mode [$Mode] and consent [$Meter]"
}
function Begin-Setup($Mode,$Trilingual,$Preferences){
  $beginMethod.Invoke($prefs,[object[]]@($Mode,$Trilingual,$Preferences))
}
function Save-Choice($Mode,$Meter,$Launched,$Pending){
  $saveMethod.Invoke($prefs,[object[]]@($Mode,$Meter,$Launched,$Pending))
}
function Assert-Refused([scriptblock]$Operation,[string]$Pattern){
  try {$null=& $Operation} catch {
    for($cause=$_.Exception;$null -ne $cause;$cause=$cause.InnerException){
      if(($cause.GetType().Name+' '+$cause.Message) -cmatch $Pattern){return}
    }
    throw
  }
  throw "Expected refusal matching $Pattern"
}
function Get-PreferenceSnapshot {
  $rows=foreach($path in ([IO.Directory]::GetFileSystemEntries($box) | Sort-Object)){
    [IO.Path]::GetFileName($path)+'='+[Convert]::ToBase64String([IO.File]::ReadAllBytes($path))
  }
  return ($rows -join "`n")
}
function Assert-Blocked($Path,[scriptblock]$Operation,$Hint,[IO.FileShare]$Share='Read'){
  $before=Get-PreferenceSnapshot
  $handle=[IO.File]::Open($Path,[IO.FileMode]::Open,[IO.FileAccess]::Read,$Share)
  try {Assert-Refused $Operation ('LV-SETTINGS.*'+$Hint)} finally {$handle.Dispose()}
  Assert-Preference ((Get-PreferenceSnapshot) -ceq $before) "rollback and staging cleanup for $Path"
}

# Match the actual consent report independently of the requested new choice.
$allowed='\u5df2\u5141\u8bb8'
$denied='\u672a\u5141\u8bb8'
$unreadable='\u65e0\u6cd5\u8bfb\u53d6'
$sandbox=Join-Path ([IO.Path]::GetTempPath()) ('LeafPrefs-'+[guid]::NewGuid().ToString('N'))
$box=Join-Path $sandbox 'LeafVein'
$modeFile=Join-Path $box 'launch-mode-v1.txt'
$consentFile=Join-Path $box 'consent-v1.txt'
$effects=Join-Path $box 'setup-pending-v1-Workspace-e.txt'
$voice=Join-Path $box 'setup-pending-v1-Workspace-t.txt'
$isolated=Join-Path $box 'setup-pending-v1-Isolated-e.txt'
$json='{ "appearance":"dark", "mode":"off" }'
if(Test-Path -LiteralPath $sandbox){throw 'Test directory already exists'}
[void][IO.Directory]::CreateDirectory($sandbox)
try {
  $prefs=New-Preferences
  Assert-Choice $prefs $null $null
  Assert-Preference ($null -eq (Begin-Setup 'Workspace' $false $null)) 'no selection on first open'
  $draft=Begin-Setup 'Workspace' $false $json
  Assert-Preference ($draft -cmatch '^[a-f0-9]{32}-e:' -and $draft.Substring(35) -ceq $json) 'raw JSON preserved'
  Assert-Preference (![IO.Directory]::Exists($box)) 'reading and preparing a draft create no files'
  Save-Choice 'Workspace' 'Off' $false $true
  Save-Choice 'Workspace' 'Off' $true $true
  Assert-Choice $prefs 'Workspace' 'Off'
  Assert-Preference (![IO.File]::Exists($effects) -and [IO.Directory]::GetFiles($box).Length -eq 2) 'cancelled draft cannot be replayed'
  Assert-Preference ([IO.File]::ReadAllText($modeFile) -ceq 'Workspace' -and [IO.File]::ReadAllText($consentFile) -ceq 'Off') 'legacy filenames and values'

  [IO.File]::WriteAllText($modeFile,'workspace')
  [IO.File]::WriteAllText($consentFile,'on')
  [IO.File]::WriteAllText($consentFile+'.tmp','On')
  Assert-Choice (New-Preferences) $null $null
  [IO.File]::WriteAllText($consentFile,(' '*513)+'On')
  Assert-Choice (New-Preferences) $null $null
  [IO.File]::Delete($modeFile)
  [IO.File]::Delete($consentFile)
  Assert-Choice (New-Preferences) $null $null
  [IO.File]::WriteAllText($consentFile," On`r`n",[Text.Encoding]::UTF8)
  $prefs=New-Preferences
  Assert-Choice $prefs $null 'On'
  $null=Begin-Setup 'Workspace' $false $json
  Assert-Blocked $consentFile {Save-Choice 'Workspace' 'Off' $true $true} $allowed
  Assert-Choice $prefs $null 'On'
  Assert-Preference (![IO.File]::Exists($modeFile) -and ![IO.File]::Exists($effects)) 'first creation rolled back'
  [IO.File]::WriteAllText($modeFile,"Workspace`r`n",[Text.Encoding]::UTF8)
  $prefs=New-Preferences
  Assert-Choice $prefs 'Workspace' 'On'
  Save-Choice 'Workspace' 'Off' $false $false
  Assert-Choice (New-Preferences) 'Workspace' 'Off'
  Assert-Preference ([IO.File]::ReadAllText($consentFile) -ceq 'Off' -and [IO.File]::ReadAllText($modeFile) -ceq "Workspace`r`n") 'explicit opt-out preserves unchanged legacy mode'

  $ticket=Begin-Setup 'Workspace' $false $json
  Save-Choice 'Workspace' 'Off' $true $true
  Assert-Preference ([IO.File]::ReadAllText($effects) -ceq $ticket) 'interrupted login saves receipt'
  $prefs=New-Preferences
  Assert-Preference ((Begin-Setup 'Workspace' $false $null) -ceq $ticket) 'retry preserves receipt identity'
  Assert-Preference ($null -eq (Begin-Setup 'Workspace' $true $null)) 'edition isolation'
  Assert-Preference ($null -eq (Begin-Setup 'Isolated' $false $null)) 'profile isolation'
  $voiceTicket=Begin-Setup 'Workspace' $true '{"voice":"ja"}'
  Save-Choice 'Workspace' 'Off' $true $true
  Assert-Preference ($voiceTicket -cmatch '^[a-f0-9]{32}-t:' -and [IO.File]::ReadAllText($voice) -ceq $voiceTicket) 'trilingual receipt'
  $isoTicket=Begin-Setup 'Isolated' $false '{"landing":"new"}'
  Save-Choice 'Isolated' 'Off' $true $true
  $null=Begin-Setup 'Workspace' $false '{"mode":"trace"}'
  Save-Choice 'Isolated' 'Off' $false $false
  Save-Choice 'Isolated' 'Off' $true $false
  Assert-Preference ([IO.File]::ReadAllText($effects) -ceq $ticket -and [IO.File]::ReadAllText($isolated) -ceq $isoTicket) 'no launch or no Begin leaves pending selections alone'

  foreach($locked in $effects,$modeFile,$consentFile){
    $null=Begin-Setup 'Workspace' $false '{"mode":"trace"}'
    Assert-Blocked $locked {Save-Choice 'Workspace' 'On' $true $true} $denied
    Assert-Choice $prefs 'Isolated' 'Off'
  }
  Save-Choice 'Isolated' 'On' $false $false
  $null=Begin-Setup 'Workspace' $false $null
  Assert-Blocked $consentFile {Save-Choice 'Workspace' 'Off' $true $false} $allowed
  Assert-Choice $prefs 'Isolated' 'On'
  Assert-Blocked $consentFile {Save-Choice 'Workspace' 'Off' $false $false} $unreadable 'None'
  Assert-Choice (New-Preferences) 'Isolated' 'On'
  Assert-Preference ((Begin-Setup 'Workspace' $false '') -ceq $ticket) 'rollback restored the original receipt'
  Save-Choice 'Workspace' 'Off' $true $false
  Assert-Choice (New-Preferences) 'Workspace' 'Off'
  Assert-Preference ([IO.File]::ReadAllBytes($effects).Length -eq 0 -and
    [IO.File]::ReadAllText($voice) -ceq $voiceTicket -and [IO.File]::ReadAllText($isolated) -ceq $isoTicket) 'completion clears only its own receipt'
  Assert-Preference ($null -eq (Begin-Setup 'Workspace' $false $null)) 'completed choice is not replayed'

  $chain=$effects+'.earlier'
  $first=Begin-Setup 'Workspace' $false $json
  Save-Choice 'Workspace' 'Off' $true $true
  $second=Begin-Setup 'Workspace' $false '{"switchMotion":false}'
  Save-Choice 'Workspace' 'Off' $true $true
  $priorChain=[IO.File]::ReadAllText($chain)
  Assert-Preference ($priorChain -ceq ($second.Substring(0,34)+[char]10+$first)) 'unapplied ticket bound to the newer one'
  $null=Begin-Setup 'Workspace' $false '{"timer":true}'
  Assert-Blocked $chain {Save-Choice 'Workspace' 'On' $true $true} $denied
  Assert-Preference ([IO.File]::ReadAllText($effects) -ceq $second) 'history write failure restores the current ticket too'
  [IO.File]::WriteAllText($chain,$priorChain+[char]10+$voiceTicket)
  Assert-Refused {Begin-Setup 'Workspace' $false $null} 'InvalidDataException'
  [IO.File]::WriteAllText($chain,$priorChain)
  [IO.File]::WriteAllText($effects,$ticket)
  $null=Begin-Setup 'Workspace' $false $null
  Assert-Preference ($type.GetMethod('Dispatch',$flags).Invoke($prefs,[object[]]@($ticket)) -ceq $ticket) 'no replay of stale history after a downgrade'
  Save-Choice 'Workspace' 'Off' $true $false
  Assert-Preference ([IO.File]::ReadAllBytes($chain).Length -eq 0) 'consumed history is cleared'

  $before=Get-PreferenceSnapshot
  Assert-Refused {Save-Choice 'Workspace' 'Ask' $false $false} 'LV-SETTINGS'
  Assert-Refused {Begin-Setup 'Other' $false $json} 'InvalidDataException'
  Assert-Refused {Begin-Setup 'Workspace' $false ("{`n}")} 'InvalidDataException'
  $null=Begin-Setup 'Workspace' $false $json
  Assert-Refused {Save-Choice 'Isolated' 'On' $true $true} 'LV-SETTINGS'
  Assert-Preference ((Get-PreferenceSnapshot) -ceq $before) 'invalid choices cannot change authorization'
  foreach($bad in @($voiceTicket,($ticket+"`n"),('a'*32+'-e:{'+(' '*511)+'}'),('a'*32+'-e:{'+[char]0+'}'))){
    [IO.File]::WriteAllText($effects,$bad)
    Assert-Refused {Begin-Setup 'Workspace' $false $null} 'InvalidDataException'
    Assert-Preference ([IO.File]::ReadAllText($effects) -ceq $bad) 'invalid pending file left intact'
  }
  Assert-Choice (New-Preferences) 'Workspace' 'Off'

  $link=Join-Path $sandbox 'linked'
  $null=New-Item -ItemType Junction -Path $link -Target $box
  try {Assert-Refused {$ctor.Invoke([object[]]@($link.PSObject.BaseObject))} 'IOException'} finally {[IO.Directory]::Delete($link)}
  'PASS desktop preferences, scoped receipts, consent diagnostics and grouped rollback'
} finally {
  if([IO.Directory]::Exists($sandbox)){[IO.Directory]::Delete($sandbox,$true)}
}
