[CmdletBinding(SupportsShouldProcess=$true)]
param([switch]$Dark,[switch]$Inspect)
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
if($WhatIfPreference){[void]$PSCmdlet.ShouldProcess('LeafVein','显示 Windows 定位许可窗口');return}

# The renderer can open this dialog, but cannot answer it. No location call
# until the user clicks Allow on the foreground UI thread.
Add-Type -AssemblyName System.Runtime.WindowsRuntime
. (Join-Path $PSScriptRoot 'Rhine.ps1')

function Get-LeafLocationTask($Operation,[Type]$Type,[Threading.CancellationToken]$Token){
  $asTask=[System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetGenericArguments().Count -eq 1 -and
    $_.GetParameters().Count -eq 2 -and $_.GetParameters()[0].ParameterType.Name -ceq 'IAsyncOperation`1' -and
    $_.GetParameters()[1].ParameterType -eq [Threading.CancellationToken]
  }
  $asTask.MakeGenericMethod($Type).Invoke($null,@($Operation,$Token))
}

function ConvertTo-LeafLocation($Coordinate){
  if($null -eq $Coordinate -or $null -eq $Coordinate.Point.Position.Latitude -or $null -eq $Coordinate.Point.Position.Longitude){
    return @{status='unavailable'}
  }
  $lat=[double]$Coordinate.Point.Position.Latitude
  $lon=[double]$Coordinate.Point.Position.Longitude
  if([Double]::IsNaN($lat) -or [Double]::IsNaN($lon) -or [Math]::Abs($lat) -gt 90 -or [Math]::Abs($lon) -gt 180 -or
     [double]$Coordinate.Accuracy -gt 100000){return @{status='unavailable'}}
  # The full position never leaves this process. Only integer tenths of
  # a degree may be returned to the requesting theme document.
  @{status='ok';lat10=[int][Math]::Round($lat*10);lon10=[int][Math]::Round($lon*10)}
}

function Get-LeafLocationFailure([Exception]$ErrorObject){
  $reason=$ErrorObject.GetBaseException()
  if($reason -is [UnauthorizedAccessException] -or $reason.HResult -eq -2147024891){return 'denied'}
  if($reason -is [TimeoutException] -or $reason -is [OperationCanceledException]){return 'timeout'}
  return 'unavailable'
}

function Request-LeafPositionPermission($State){
  $type=[Windows.Devices.Geolocation.GeolocationAccessStatus,Windows.Devices.Geolocation,ContentType=WindowsRuntime]
  $op=[Windows.Devices.Geolocation.Geolocator,Windows.Devices.Geolocation,ContentType=WindowsRuntime]::RequestAccessAsync()
  Get-LeafLocationTask $op $type $State.cancelSource.Token
}

function Request-LeafPositionOnce($State){
  $geo=[Windows.Devices.Geolocation.Geolocator,Windows.Devices.Geolocation,ContentType=WindowsRuntime]::new()
  $geo.DesiredAccuracyInMeters=[uint32]10000
  $State.locator=$geo
  $op=$geo.GetGeopositionAsync([TimeSpan]::FromMinutes(5),[TimeSpan]::FromSeconds(15))
  $type=[Windows.Devices.Geolocation.Geoposition,Windows.Devices.Geolocation,ContentType=WindowsRuntime]
  Get-LeafLocationTask $op $type $State.cancelSource.Token
}

function Start-LeafLocationConsent($State){
  if($State.phase -ne 'prompt' -or !$State.form.IsActive -or !$State.form.IsKeyboardFocusWithin){return}
  $State.form.TopMost=$false  # Keep the Windows permission prompt in front.
  $State.allow.IsEnabled=$false
  $State.cancel.Content='取消'
  $State.phase='permission'
  $State.clock.Restart()
  $State.note.Text='正在等待 Windows 授权…'
  try {
    $State.task=Request-LeafPositionPermission $State
  } catch {
    $State.result=@{status=(Get-LeafLocationFailure $_.Exception)}
    $State.form.Close()
  }
}

function Update-LeafLocationRequest($State){
  if($State.clock.Elapsed.TotalSeconds -gt $State.limit){
    $State.result=@{status='timeout'}
    $State.form.Close()
    return
  }
  if($State.phase -eq 'prompt' -and $State.form.TopMost -and $State.clock.ElapsedMilliseconds -ge 1250){
    $State.form.TopMost=$false
  }
  if(!$State.task -or !$State.task.IsCompleted){return}
  try {
    $value=$State.task.GetAwaiter().GetResult()
    $State.task=$null
    if($State.phase -eq 'permission'){
      if([string]$value -ne 'Allowed'){
        $State.result=@{status='denied'}
        $State.form.Close()
        return
      }
      $State.phase='position'
      $State.note.Text='正在获取本次位置…'
      $State.limit=20
      $State.clock.Restart()
      $State.task=Request-LeafPositionOnce $State
      return
    }
    if($State.phase -eq 'position'){$State.result=ConvertTo-LeafLocation $value.Coordinate}
  } catch {
    $State.result=@{status=(Get-LeafLocationFailure $_.Exception)}
  }
  $State.form.Close()
}

function New-LeafLocationDialog([bool]$Night){
  $form=New-LeafDialog -Section '日照设置' -Heading '允许叶脉使用当前位置吗？' -Primary '允许本次定位' -Secondary '不用定位' -Dark $Night -Width 520
  $form.Title='叶脉定位'
  $body=$form.FindName('Body')
  [void]$body.Children.Add((New-LeafText -Text '叶脉只向 Windows 请求一次位置，用来计算当地的日出和日落。'))
  [void]$body.Children.Add((New-LeafText -Text '本机只保留取整到 0.1° 的坐标，不会持续跟踪。' -Margin '0,6,0,0'))
  $card=[Windows.Controls.Border]::new()
  $card.Style=$form.FindResource('CardStyle')
  $card.Margin='0,16,0,0'
  $note=New-LeafText -Text '也可以点「不用定位」，回到菜单手动选择城市。' -Muted
  [Windows.Automation.AutomationProperties]::SetLiveSetting($note,'Polite')
  $card.Child=$note
  [void]$body.Children.Add($card)
  $allow=$form.FindName('Primary')
  $cancel=$form.FindName('Secondary')
  $allow.IsDefault=$false
  [Windows.Input.FocusManager]::SetFocusedElement($form,$cancel)
  $timer=[Windows.Threading.DispatcherTimer]::new()
  $timer.Interval=[TimeSpan]::FromMilliseconds(150)
  $state=@{form=$form;timer=$timer;note=$note;allow=$allow;cancel=$cancel;phase='prompt';limit=90
    clock=[Diagnostics.Stopwatch]::new();cancelSource=[Threading.CancellationTokenSource]::new()
    result=@{status='cancelled'}}
  $form.Tag=$timer.Tag=$state
  $form.TopMost=$true
  $form.Add_Loaded({
    if(!$this.IsVisible){$this.Tag.result=@{status='unavailable'};return}
    $this.Tag.clock.Start()
    $this.Tag.timer.Start()
  })
  $form.Add_Deactivated({$this.TopMost=$false})
  $allow.Add_Click({Start-LeafLocationConsent ([Windows.Window]::GetWindow($this).Tag)})
  $timer.Add_Tick({Update-LeafLocationRequest $this.Tag})
  $form.Add_Closed({$this.Tag.timer.Stop();$this.Tag.cancelSource.Cancel()})
  $form
}

function Close-LeafLocationDialog($Dialog){
  $Dialog.Tag.timer.Stop()
  $Dialog.Tag.cancelSource.Dispose()
}

if($Inspect){
  $geo=[Windows.Devices.Geolocation.Geolocator,Windows.Devices.Geolocation,ContentType=WindowsRuntime]
  if(!$geo.GetMethod('RequestAccessAsync') -or !$geo.GetMethod('GetGeopositionAsync',[Type[]]@([TimeSpan],[TimeSpan]))){
    throw 'Windows location API unavailable'
  }
  return
}
$dialog=New-LeafLocationDialog $Dark.IsPresent
try{
  [void]$dialog.ShowDialog()
  [Console]::WriteLine(($dialog.Tag.result|ConvertTo-Json -Compress))
}finally{Close-LeafLocationDialog $dialog}
