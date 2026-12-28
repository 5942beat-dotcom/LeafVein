# Adapted from LeafVein engine/LocationDialog.ps1. MIT, see LICENSE-LeafVein.txt.
[CmdletBinding(SupportsShouldProcess=$true)]
param([switch]$Dark,[switch]$Inspect,[switch]$ReportShown)
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
if($WhatIfPreference){[void]$PSCmdlet.ShouldProcess('RhineDew','显示 Windows 定位许可窗口');return}

# The renderer can open this dialog, but cannot answer it. No location call
# until the user clicks Allow on the foreground UI thread.
Add-Type -AssemblyName System.Windows.Forms,System.Drawing,System.Runtime.WindowsRuntime
[Windows.Forms.Application]::EnableVisualStyles()

# Node hides the console with STARTF_USESHOWWINDOW/SW_HIDE. On Windows this
# can suppress the first ShowWindow on the form, even when Form.Visible and
# ContainsFocus both report true. Only operate on our own consent window.
if(-not ('DewLocationWindow' -as [type])){
  Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class DewLocationWindow {
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hwnd, int command);
}
"@
}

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
  if($State.phase -ne 'prompt' -or !$State.form.ContainsFocus -or !$State.announced -or ![DewLocationWindow]::IsWindowVisible($State.form.Handle)){return}
  $State.form.TopMost=$false
  $State.allow.Enabled=$false
  $State.cancel.Text='取消'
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

function Confirm-LeafWindowShown($State){
  if(!$State.announced -and $State.form.Visible -and $State.form.IsHandleCreated -and
     [DewLocationWindow]::IsWindowVisible($State.form.Handle) -and
     $State.form.WindowState -ne 'Minimized' -and
     [Windows.Forms.Screen]::FromControl($State.form).WorkingArea.IntersectsWith($State.form.Bounds)){
    $State.announced=$true
    # A sidecar started before this update still expects just the final JSON.
    if($ReportShown){
      [Console]::WriteLine('shown')
      [Console]::Out.Flush()
    }
  }
}

function Update-LeafLocationRequest($State){
  if(!$State.announced){Confirm-LeafWindowShown $State}
  if($State.clock.Elapsed.TotalSeconds -gt $State.limit){
    $State.result=@{status='timeout'}
    $State.form.Close()
    return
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
  $form=[Windows.Forms.Form]::new()
  $form.SuspendLayout()
  $form.Text='晨露  ·  日出日落'
  $form.FormBorderStyle='FixedDialog'
  $form.ShowIcon=$false
  $form.MaximizeBox=$false
  $form.MinimizeBox=$false
  # The AGY sidecar has no owner window. Keep the prompt above the maximized
  # workspace on the requesting monitor until the user makes a choice.
  $form.StartPosition='Manual'
  $form.ShowInTaskbar=$true
  $form.TopMost=$true
  $form.Font=[Drawing.Font]::new('Microsoft YaHei UI',9)
  $form.ClientSize=[Drawing.Size]::new(430,248)
  $form.AutoScaleDimensions=[Drawing.SizeF]::new(96,96)
  $form.AutoScaleMode='Dpi'
  if($Night){$paper='#1f1f1f';$ink='#eeeeec';$muted='#c0c1bd';$accent='#ff9d52';$line='#575756'}
  else{$paper='#fffefa';$ink='#272923';$muted='#5e6259';$accent='#bf5215';$line='#d2d3c9'}
  $form.BackColor=[Drawing.ColorTranslator]::FromHtml($paper)
  $form.ForeColor=[Drawing.ColorTranslator]::FromHtml($ink)
  function Add-LocationLabel($text,$y,$height,$size,$color,[bool]$bold=$false){
    $label=[Windows.Forms.Label]::new()
    $label.SetBounds(24,$y,382,$height)
    $label.Text=$text
    $label.ForeColor=[Drawing.ColorTranslator]::FromHtml($color)
    $label.UseMnemonic=$false
    $weight=if($bold){[Drawing.FontStyle]::Bold}else{[Drawing.FontStyle]::Regular}
    $label.Font=[Drawing.Font]::new('Microsoft YaHei UI',[single]$size,$weight)
    $form.Controls.Add($label)
    $label
  }
  [void](Add-LocationLabel 'RHINE LAB     /     日照设置' 19 23 9 $accent $true)
  [void](Add-LocationLabel '允许晨露使用当前位置吗？' 46 37 14 $ink $true)
  [void](Add-LocationLabel "仅向 Windows 请求一次位置，用来计算日出和日落。`n本机只保留取整到 0.1° 的坐标，不持续跟踪。" 93 48 10 $ink)
  $note=Add-LocationLabel '也可以不用定位，直接在菜单中选择城市。' 145 27 9 $muted
  $allow=[Windows.Forms.Button]::new()
  $allow.Text='允许本次定位'
  $allow.SetBounds(270,187,136,38)
  $allow.TabIndex=1
  $cancel=[Windows.Forms.Button]::new()
  $cancel.Text='不用定位'
  $cancel.SetBounds(148,187,110,38)
  $cancel.TabIndex=0
  foreach($button in $cancel,$allow){
    $button.FlatStyle='Flat'
    $button.FlatAppearance.BorderColor=[Drawing.ColorTranslator]::FromHtml($line)
    $button.Cursor=[Windows.Forms.Cursors]::Hand
    $form.Controls.Add($button)
  }
  $allow.BackColor=$form.ForeColor
  $allow.ForeColor=$form.BackColor
  $allow.FlatAppearance.BorderSize=0
  $form.CancelButton=$cancel
  $form.ActiveControl=$cancel
  $timer=[Windows.Forms.Timer]::new()
  $timer.Interval=150
  $state=@{announced=$false;form=$form;timer=$timer;note=$note;allow=$allow;cancel=$cancel;phase='prompt';limit=90
    clock=[Diagnostics.Stopwatch]::new();cancelSource=[Threading.CancellationTokenSource]::new()
    result=@{status='cancelled'}}
  $form.Tag=$timer.Tag=$state
  $form.Add_Load({
    $area=[Windows.Forms.Screen]::FromPoint([Windows.Forms.Cursor]::Position).WorkingArea
    $this.Left=$area.Left+[Math]::Max(0,[int](($area.Width-$this.Width)/2))
    $this.Top=$area.Top+[Math]::Max(0,[int](($area.Height-$this.Height)/2))
  })
  $form.Add_Shown({
    if(![DewLocationWindow]::IsWindowVisible($this.Handle)){
      [void][DewLocationWindow]::ShowWindow($this.Handle,5)
    }
    $this.BringToFront()
    $this.Activate()
    Confirm-LeafWindowShown $this.Tag
    $this.Tag.clock.Start()
    $this.Tag.timer.Start()
  })
  $allow.Add_Click({Start-LeafLocationConsent $this.FindForm().Tag})
  $cancel.Add_Click({$this.FindForm().Close()})
  $timer.Add_Tick({Update-LeafLocationRequest $this.Tag})
  $form.Add_FormClosing({$this.Tag.timer.Stop();$this.Tag.cancelSource.Cancel()})
  $form.ResumeLayout()
  $form
}

function Close-LeafLocationDialog($Dialog){
  $Dialog.Tag.timer.Dispose()
  $Dialog.Tag.cancelSource.Dispose()
  $Dialog.Dispose()
}

if($Inspect){
  $geo=[Windows.Devices.Geolocation.Geolocator,Windows.Devices.Geolocation,ContentType=WindowsRuntime]
  if(!$geo.GetMethod('RequestAccessAsync') -or !$geo.GetMethod('GetGeopositionAsync',[Type[]]@([TimeSpan],[TimeSpan]))){
    throw 'Windows location API unavailable'
  }
  return
}
if(![Environment]::UserInteractive){return}
$dialog=New-LeafLocationDialog $Dark.IsPresent
try{
  [void]$dialog.ShowDialog()
  [Console]::WriteLine(($dialog.Tag.result|ConvertTo-Json -Compress))
}finally{Close-LeafLocationDialog $dialog}
