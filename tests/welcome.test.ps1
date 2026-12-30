# Run on an isolated Windows PowerShell 5.1 -STA desktop. No client or file writes outside Proof.
param([string]$Root=(Split-Path -Parent $PSScriptRoot),[string]$Proof)
$ErrorActionPreference='Stop'
if($Proof){[void][IO.Directory]::CreateDirectory($Proof)}
. (Join-Path $Root 'engine\Welcome.ps1')
function Assert-Welcome($ok,$message){if(!$ok){throw "FAILED $message"}}
function Check-Selection($Window,$Mode){
  $one=$Window.FindName('Workspace')
  $two=$Window.FindName('Isolated')
  Assert-Welcome ($one.IsEnabled -and $two.IsEnabled -and $one.Content -ceq '原版工作区（推荐）' -and $two.Content -ceq '独立窗口') 'mode titles'
  Assert-Welcome ($one.IsChecked -ne $two.IsChecked -and $Window.FindName($Mode).IsChecked) "exactly one $Mode"
  $detail=$Window.FindName('ModeDetail').Text
  if($Mode -eq 'Workspace'){
    Assert-Welcome ($detail -match '平时的 ChatGPT 账号和本机工作区' -and $detail -match '专用管道.*不开放端口' -and
      $detail -match '保存工作.*托盘退出' -and $detail -notmatch '9437') 'primary workspace explanation'
  }else{
    Assert-Welcome ($detail -match '可能.*重新登录' -and $detail -match '本机工作区未必可用' -and
      $detail -match '回环.*127\.0\.0\.1:9437' -and $detail -match '本机其他程序.*读取或操作' -and
      $detail -notmatch '不开放端口') 'isolated consent'
  }
  Assert-Welcome ([Windows.Automation.AutomationProperties]::GetHelpText($Window.FindName($Mode)) -ceq $detail) 'screen reader mode information'
  Assert-Welcome ($Window.FindName('Safety').Text -match '两种方式.*可信电脑') 'local trust'
}
function Invoke-Click($button){
  $peer=[Windows.Automation.Peers.ButtonAutomationPeer]::new($button)
  ([Windows.Automation.Provider.IInvokeProvider]$peer).Invoke()
}
function Send-Escape($Window){
  $key=[Windows.Input.KeyEventArgs]::new([Windows.Input.Keyboard]::PrimaryDevice,[Windows.PresentationSource]::FromVisual($Window),0,[Windows.Input.Key]::Escape)
  $key.RoutedEvent=[Windows.Input.Keyboard]::PreviewKeyDownEvent
  $Window.RaiseEvent($key)
  Assert-Welcome $key.Handled 'Escape handled'
}
function Send-LeafKey($Window,[Windows.Input.Key]$Code){
  $key=[Windows.Input.KeyEventArgs]::new([Windows.Input.Keyboard]::PrimaryDevice,[Windows.PresentationSource]::FromVisual($Window),0,$Code)
  $key.RoutedEvent=[Windows.Input.Keyboard]::PreviewKeyDownEvent
  [void][Windows.Input.InputManager]::Current.ProcessInput($key)
}
function Check-Layout($Window){
  $Window.UpdateLayout()
  $scroller=$Window.FindName('Scroller')
  Assert-Welcome (!$scroller.ScrollableWidth -and $scroller.ActualHeight -gt 40) 'no horizontal clipping'
  foreach($name in 'Primary','Secondary','CloseButton','Workspace','Isolated','Meter','Help','Shortcut'){
    $node=$Window.FindName($name)
    if(!$node -or !$node.IsVisible){continue}
    $pos=$node.TranslatePoint([Windows.Point]::new(0,0),$Window)
    Assert-Welcome ($pos.X -ge 0 -and $pos.X+$node.ActualWidth -le $Window.ActualWidth+1) "width $name"
    if($name -in 'Primary','Secondary','CloseButton','Help'){
      Assert-Welcome ($pos.Y -ge 0 -and $pos.Y+$node.ActualHeight -le $Window.ActualHeight+1) "visible action $name"
    }
  }
  $guide=$Window.FindName('Body').Children | Where-Object {$_ -is [Windows.Controls.Border]} | Select-Object -Last 1
  if($Window.FindName('Shortcut')){
    $tips=$guide.Child.Children
    Assert-Welcome ($tips.Count -eq 3 -and $tips[0].Children[1].Text.Contains('双环') -and $tips[1].Children[1].Text.Contains('双击') -and $tips[2].Children[1].Text.Contains('右键 ChatGPT')) 'complete find/return/quit guide'
  }
}
foreach($test in 'Open','Isolated','Cancel','Escape','Close','Both','Meter','Shortcut','Settings','Apply','Default','Small','Help'){
  $action=if($test -in 'Settings','Apply','Default'){$test}else{'Open'}
  $initial=if($test -in 'Isolated','Settings'){'Isolated'}else{'Workspace'}
  $form=if($test -eq 'Open'){New-LeafWelcomeForm Open $false}else{New-LeafWelcomeForm $action ($test -eq 'Settings') $initial -Dark ($test -in 'Isolated','Small')}
  Check-Selection $form $initial
  Assert-Welcome ($null -eq (Read-LeafWelcomeChoice $form)) 'requires confirmation'
  Assert-Welcome ($form.FindName('Meter').IsChecked -eq ($test -eq 'Settings')) 'meter'
  Assert-Welcome (([bool]$form.FindName('Shortcut')) -eq ($action -eq 'Open') -and !$form.FindName('Shortcut').IsChecked) 'shortcut opt-in only at Open'
  if($action -eq 'Settings'){
    Assert-Welcome ($form.FindName('Footnote').Text -match '下次启动.*生效') 'effective next launch'
  }
  if($test -eq 'Small'){$form.Add_SourceInitialized({$this.MaxWidth=415;$this.MaxHeight=340})}
  $form.ShowInTaskbar=$false
  $form.Add_ContentRendered({
    try{
      Assert-Welcome ([LeafVein.DialogWindow]::IsWindowVisible([Windows.Interop.WindowInteropHelper]::new($this).Handle)) 'native visibility'
      Assert-Welcome ($this.FindName($initial).IsKeyboardFocused -and $this.FindName('ModeDetail').IsVisible) 'focus on selected mode'
      Check-Layout $this
      if($test -eq 'Small'){Assert-Welcome ($this.FindName('Scroller').ScrollableHeight -gt 0) 'compact scroll'}
      if($test -eq 'Help'){
        $popup=New-LeafLaunchHelp $this
        $addr=$popup.FindName('Body').Children[2]
        Assert-Welcome ($addr.IsReadOnly -and $addr.Text -eq $Root -and $popup.Owner -eq $this) 'correct settings folder'
        $popup.Close()
      }
      if($Proof -and $test -in 'Open','Isolated','Settings','Small'){
        $bitmap=[Windows.Media.Imaging.RenderTargetBitmap]::new([math]::Ceiling($this.ActualWidth),[math]::Ceiling($this.ActualHeight),96,96,[Windows.Media.PixelFormats]::Pbgra32)
        $bitmap.Render($this)
        $png=[Windows.Media.Imaging.PngBitmapEncoder]::new()
        $png.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($bitmap))
        $stream=[IO.File]::Create((Join-Path $Proof "$test.png"))
        try{$png.Save($stream)}finally{$stream.Dispose()}
      }
      if($test -in 'Small','Open'){
        if($test -eq 'Small'){
          Send-LeafKey $this PageDown
          $this.UpdateLayout()
          Assert-Welcome ($this.FindName('Scroller').VerticalOffset -gt 0) 'keyboard page scroll'
          Send-LeafKey $this PageUp
        }
        Send-LeafKey $this Right
        Check-Selection $this 'Isolated'
        Send-LeafKey $this Left
        Check-Selection $this 'Workspace'
        Send-LeafKey $this Tab
        Assert-Welcome $this.FindName('Meter').IsKeyboardFocused 'one tab stop in mode group'
      }
      if($test -in 'Both','Meter','Settings','Cancel'){$this.FindName('Meter').IsChecked=$test -ne 'Settings'}
      if($test -in 'Both','Shortcut','Cancel'){$this.FindName('Shortcut').IsChecked=$true}
      if($test -in 'Both','Cancel'){$this.FindName('Isolated').IsChecked=$true}
      if($test -eq 'Settings'){$this.FindName('Workspace').IsChecked=$true}
      switch($test){
        'Cancel' {Invoke-Click $this.FindName('Secondary')}
        'Escape' {Send-Escape $this}
        'Close'  {Invoke-Click $this.FindName('CloseButton')}
        default  {
          if($action -eq 'Open'){
            $this.FindName('Primary').RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.Primitives.ButtonBase]::ClickEvent))
            Assert-Welcome ($this.FindName('Preferences').IsVisible -and $null -eq (Read-LeafWelcomeChoice $this)) 'first page never commits'
          }
          Invoke-Click $this.FindName('Primary')
        }
      }
    }catch{$this.Tag=$_.Exception.Message;$this.Close()}
  })
  $answer=$form.ShowDialog()
  if($form.Tag){throw "$test $($form.Tag)"}
  $result=Read-LeafWelcomeChoice $form
  $mode=if($test -in 'Isolated','Both','Cancel'){'Isolated'}else{'Workspace'}
  Check-Selection $form $mode
  if($test -in 'Cancel','Escape','Close'){
    Assert-Welcome (!$answer -and $null -eq $result) 'cancel discards mode and optional choices'
  }else{
    $expected=if($test -in 'Both','Meter'){'On'}else{'Off'}
    Assert-Welcome ($answer -and $result.Mode -ceq $mode -and $result.Meter -eq $expected -and $result.Shortcut -eq ($test -in 'Both','Shortcut')) "$test state"
  }
  "PASS welcome $test"
}
foreach($action in 'Escape','Return','Secondary','CloseButton','Primary'){
  $form=New-LeafNotice -Heading '强制结束独立窗口？' -Text '示例 <路径> & 未保存内容可能丢失。' -Confirm '强制结束' -Cancel '保留窗口' -Kind Warning
  $form.ShowInTaskbar=$false
  $form.Add_ContentRendered({
    try{
      Assert-Welcome ($this.FindName('Secondary').IsKeyboardFocused -and !$this.FindName('Primary').IsDefault) 'safe focus'
      if($action -eq 'Escape'){Send-Escape $this}elseif($action -eq 'Return'){Send-LeafKey $this Return}else{Invoke-Click $this.FindName($action)}
    }catch{$this.Tag=$_.Exception.Message;$this.Close()}
  })
  $answer=$form.ShowDialog()
  if($form.Tag){throw $form.Tag}
  Assert-Welcome ($answer -eq ($action -eq 'Primary')) 'only explicit confirmation counts'
  "PASS destructive confirmation $action"
}
