# Windows PowerShell 5.1. Inspect the actual forms and WinRT task adapter
# without a live position request or a desktop permission prompt.
param([string]$Root=(Split-Path $PSScriptRoot -Parent),[switch]$HiddenHostProbe)
$ErrorActionPreference='Stop'
. (Join-Path $Root 'engine\LocationDialog.ps1') -Inspect

function Assert-LocationTest([bool]$Check,[string]$Reason){if(!$Check){throw $Reason}}
function New-TestValue($Value){
  $task=[Threading.Tasks.TaskCompletionSource[object]]::new()
  $task.SetResult($Value)
  $task.Task
}
# Replace BOTH OS calls before exercising the state transitions.
function Request-LeafPositionPermission($State){
  $script:accessCalls++
  New-TestValue $script:permission
}
function Request-LeafPositionOnce($State){
  $script:positionCalls++
  New-TestValue @{Coordinate=@{Point=@{Position=@{Latitude=26.075302;Longitude=119.306239}};Accuracy=100}}
}
$accessCalls=$positionCalls=0
if($HiddenHostProbe){
  # Match the production taskbar setting. Hiding the taskbar button creates
  # another owner HWND and can accidentally absorb the hidden first show.
  $form=New-LeafLocationDialog $true
  try{
    $form.Opacity=0
    $form.Tag.allow.Enabled=$false
    $form.Add_Shown({
      $this.Tag.native=[LeafVein.DialogWindow]::IsWindowVisible($this.Handle)
      $this.Tag.cancel.PerformClick()
    })
    [void]$form.ShowDialog()
    Assert-LocationTest ($form.Tag.native -and $form.Tag.result.status -eq 'cancelled') 'Native HWND hidden by console startup'
    Assert-LocationTest (!$accessCalls -and !$positionCalls) 'Prompt opened without a grant'
    'PASS native consent window'
  }finally{Close-LeafLocationDialog $form}
  return
}
foreach($night in $true,$false){
  $form=New-LeafLocationDialog $night
  try{
    $state=$form.Tag
    Assert-LocationTest ($form.Text -eq '叶脉定位' -and $form.ShowInTaskbar) 'Picker title and task switcher'
    $area=[Drawing.Rectangle]::new(-1920,-80,1920,1040)
    $point=Get-LeafDialogOrigin $area ([Drawing.Size]::new(480,280))
    Assert-LocationTest ($point.X -eq -1200 -and $point.Y -eq 300) 'Secondary monitor work area'
    $small=[Drawing.Rectangle]::new(240,32,400,210)
    Assert-LocationTest ((Get-LeafDialogOrigin $small ([Drawing.Size]::new(480,280))) -eq $small.Location) 'Keep title bar reachable'
    Assert-LocationTest ($state.phase -eq 'prompt' -and $state.result.status -eq 'cancelled') 'Default consent'
    Assert-LocationTest ($form.CancelButton -eq $state.cancel -and $form.AcceptButton -ne $state.allow) 'Implicit consent'
    Assert-LocationTest ($state.timer.Tag -eq $state) 'Missing timer state'
    Start-LeafLocationConsent $state
    Assert-LocationTest (!$state.task -and !$accessCalls) 'Hidden dialog may not request access'
  }finally{Close-LeafLocationDialog $form}
}

$path=(Get-Item -LiteralPath $Root).FullName
$op=[Windows.Storage.StorageFolder,Windows.Storage,ContentType=WindowsRuntime]::GetFolderFromPathAsync($path)
$job=Get-LeafLocationTask $op ([Windows.Storage.StorageFolder,Windows.Storage,ContentType=WindowsRuntime]) ([Threading.CancellationToken]::None)
Assert-LocationTest ($job.Wait(4000) -and $job.GetAwaiter().GetResult().Path -ieq $path) 'WinRT async adapter'

foreach($permission in 'Denied','Unspecified','Allowed','Expired'){
  $accessCalls=$positionCalls=0
  $window=[pscustomobject]@{ContainsFocus=$true;TopMost=$true;Closed=$false}
  Add-Member -InputObject $window -MemberType ScriptMethod -Name Close -Value {$this.Closed=$true}
  $state=@{form=$window;allow=@{};cancel=@{};note=@{};phase='prompt';clock=[Diagnostics.Stopwatch]::new();limit=90}
  if($permission -eq 'Expired'){
    $state.limit=-1
    Update-LeafLocationRequest $state
    Assert-LocationTest ($state.result.status -eq 'timeout' -and !$accessCalls -and !$positionCalls) 'Timed out prompt'
    continue
  }
  Start-LeafLocationConsent $state
  Start-LeafLocationConsent $state
  Assert-LocationTest (!$window.TopMost) 'Windows consent cannot be covered'
  Assert-LocationTest ($accessCalls -eq 1 -and !$positionCalls) 'One consent per prompt'
  Update-LeafLocationRequest $state
  if($permission -eq 'Allowed'){
    Update-LeafLocationRequest $state
    $r=$state.result
    Assert-LocationTest ($positionCalls -eq 1 -and $r.status -eq 'ok' -and $r.lat10 -eq 261 -and $r.lon10 -eq 1193 -and $r.Count -eq 3) 'Coarse one-shot location'
  }else{
    Assert-LocationTest (!$positionCalls -and $state.result.status -eq 'denied' -and $state.result.Count -eq 1) 'OS denial'
  }
  Assert-LocationTest $window.Closed 'Dialog completion'
}
foreach($coordinate in @($null,@{},@{Point=@{Position=@{Latitude=91;Longitude=2}}},
  @{Point=@{Position=@{Latitude=0;Longitude=0}};Accuracy=400000})){
  Assert-LocationTest ((ConvertTo-LeafLocation $coordinate).status -eq 'unavailable') 'Insufficient position'
}
Assert-LocationTest ((Get-LeafLocationFailure ([UnauthorizedAccessException]::new())) -eq 'denied') 'Denied error mapping'
Assert-LocationTest ((Get-LeafLocationFailure ([TimeoutException]::new())) -eq 'timeout') 'Timeout error mapping'
'PASS consent defaults, hidden prompt, WinRT task adapter, simulated OS allow/denial, coarse coordinates and timeout'
