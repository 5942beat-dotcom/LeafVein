# Windows PowerShell 5.1 -STA on an isolated desktop. Load only the WPF factory.
param([Parameter(Mandatory)][string]$Root,[string]$Proof)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName PresentationFramework,PresentationCore,WindowsBase,UIAutomationTypes,UIAutomationProvider
if($Proof){[void][IO.Directory]::CreateDirectory($Proof)}
$exe=(Get-Item -LiteralPath (Join-Path $Root 'LeafVein.exe')).FullName
$assembly=[Reflection.Assembly]::LoadFile($exe)
$welcome=$assembly.GetType('LeafVein.DesktopWelcome',$true)
$choiceType=$assembly.GetType('LeafVein.DesktopChoice',$true)
$base=if($Proof){$Proof}else{$Root}
$package=[IO.Path]::Combine($base,'Synthetic & [welcome package]')

function Assert-DesktopWelcome($condition,$message){
  if(!$condition){throw "Desktop welcome failed: $message"}
}
function Invoke-DesktopButton($window,$name){
  $button=$window.FindName($name)
  Assert-DesktopWelcome ($button.IsVisible -and $button.IsEnabled) "available button $name"
  $button.RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.Primitives.ButtonBase]::ClickEvent))
}
function Send-DesktopKey($window,[Windows.Input.Key]$code){
  $eventArgs=[Windows.Input.KeyEventArgs]::new([Windows.Input.Keyboard]::PrimaryDevice,[Windows.PresentationSource]::FromVisual($window),0,$code)
  $eventArgs.RoutedEvent=[Windows.Input.Keyboard]::PreviewKeyDownEvent
  [void][Windows.Input.InputManager]::Current.ProcessInput($eventArgs)
}
function Test-DesktopMode($window,$name){
  $selected=$window.FindName($name)
  $workspace=$window.FindName('Workspace')
  $isolated=$window.FindName('Isolated')
  Assert-DesktopWelcome ($selected.IsChecked -and $workspace.IsChecked -ne $isolated.IsChecked) "exclusive mode $name"
  Assert-DesktopWelcome ($workspace.GroupName -ceq 'LaunchMode' -and $isolated.GroupName -ceq 'LaunchMode') 'radio group'
  $detail=$window.FindName('ModeDetail')
  Assert-DesktopWelcome ($detail.LineHeight -eq 23 -and $detail.Text -ceq $selected.Tag -and ($detail.Text -split '\r?\n').Count -eq 3) 'complete mode detail'
  Assert-DesktopWelcome ([Windows.Automation.AutomationProperties]::GetHelpText($selected) -ceq $detail.Text) 'accessible mode detail'
  Assert-DesktopWelcome ($detail.Text.Contains('127.0.0.1:9437') -eq ($name -eq 'Isolated')) 'port disclosure follows selection'
  Assert-DesktopWelcome ($window.FindName('Safety').Text.Length -gt 0) 'trust warning'
}
function Save-DesktopView($window,$name){
  $window.UpdateLayout()
  $scroll=$window.FindName('Scroller')
  Assert-DesktopWelcome (!$scroll.ScrollableWidth -and $scroll.ActualHeight -gt 40) "$name viewport"
  foreach($id in 'Primary','Secondary','CloseButton','Help','Back','Workspace','Isolated','Meter','Shortcut','ChoosePreferences'){
    $node=$window.FindName($id)
    if(!$node -or !$node.IsVisible){continue}
    $pos=$node.TranslatePoint([Windows.Point]::new(0,0),$window)
    Assert-DesktopWelcome ($pos.X -ge 0 -and $pos.X+$node.ActualWidth -le $window.ActualWidth+1) "$name width $id"
    if($id -in 'Primary','Secondary','Back','Help','CloseButton'){
      Assert-DesktopWelcome ($pos.Y -ge 0 -and $pos.Y+$node.ActualHeight -le $window.ActualHeight+1) "$name height $id"
    }
  }
  if(!$Proof){return}
  $bitmap=[Windows.Media.Imaging.RenderTargetBitmap]::new([Math]::Ceiling($window.ActualWidth),[Math]::Ceiling($window.ActualHeight),96,96,[Windows.Media.PixelFormats]::Pbgra32)
  $bitmap.Render($window)
  $png=[Windows.Media.Imaging.PngBitmapEncoder]::new()
  $png.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($bitmap))
  $stream=[IO.File]::Create([IO.Path]::Combine($Proof,"desktop-welcome-$name.png"))
  try{$png.Save($stream)}finally{$stream.Dispose()}
}
function Test-DesktopHelp($owner){
  $state=@{Seen=$false}
  $inspect=[Windows.Threading.DispatcherTimer]::new()
  $inspect.Interval=[TimeSpan]::FromMilliseconds(50)
  $inspect.Add_Tick({
    if(!$owner.OwnedWindows.Count){return}
    $popup=$owner.OwnedWindows[0]
    if(!$popup.IsLoaded){return}
    $this.Stop()
    try{
      $body=$popup.FindName('Body')
      $address=$body.Children[2]
      Assert-DesktopWelcome ($popup.Owner -eq $owner -and !$popup.ShowInTaskbar -and [Math]::Abs($popup.Width - 530)*[Windows.Media.VisualTreeHelper]::GetDpi($popup).DpiScaleX -le 1) 'owned help dialog'
      Assert-DesktopWelcome ($body.Children[0].Child.Text.Contains('Settings.cmd')) 'settings instructions'
      Assert-DesktopWelcome ($address -is [Windows.Controls.TextBox] -and $address.IsReadOnly -and $address.TextWrapping -eq 'Wrap' -and $address.Text -ceq $package) 'literal supplied package address'
      Assert-DesktopWelcome ([Windows.Automation.AutomationProperties]::GetName($address).Length -gt 0) 'accessible package address'
      [void]$address.Focus()
      Assert-DesktopWelcome ($address.SelectedText -ceq $package) 'address selected on focus'
      Assert-DesktopWelcome ($popup.FindResource('Paper').Color -eq $owner.FindResource('Paper').Color) 'help follows palette'
      Save-DesktopView $popup Help
      $state.Seen=$true
    }catch{$state.Failure=$_.Exception.Message}finally{$popup.Close()}
  })
  $inspect.Start()
  try{Invoke-DesktopButton $owner Help}finally{$inspect.Stop()}
  if($state.Failure){throw $state.Failure}
  Assert-DesktopWelcome ($state.Seen -and $owner.IsVisible -and $null -eq $welcome::Read($owner)) 'help returns without acceptance'
}

Assert-DesktopWelcome ($welcome.IsPublic -and $welcome.IsAbstract -and $welcome.IsSealed -and $choiceType.IsPublic -and $choiceType.IsSealed) 'public API types'
foreach($name in 'Mode','Meter','Shortcut','OpenAfterSetup','Preferences'){
  $expected=if($name -in 'Shortcut','OpenAfterSetup'){[bool]}else{[string]}
  $property=$choiceType.GetProperty($name)
  Assert-DesktopWelcome ($property.CanRead -and $property.PropertyType -eq $expected) "choice property $name"
}
foreach($scenario in 'Open','Customize','Compact','Help','Contrast','Settings','SettingsBack','SettingsOpen','Cancel','Escape','Close'){
  $settings=$scenario.StartsWith('Settings')
  $action=if($settings){'Settings'}else{'Open'}
  $initial=if($settings){'Isolated'}else{'Workspace'}
  $dark=$scenario -in 'Customize','Help','SettingsOpen'
  $form=$welcome::Create($action,$settings,$initial,$dark,$package)
  Assert-DesktopWelcome ($form -is [Windows.Window] -and $form.Width -eq 608 -and $null -eq $welcome::Read($form)) 'unconfirmed window'
  Test-DesktopMode $form $initial
  Assert-DesktopWelcome ($form.FindName('Meter').IsChecked -eq $settings -and $form.FindName('Meter').Content.Contains('Codex CLI')) 'meter seed and caption'
  Assert-DesktopWelcome ($form.FindName('Primary').IsDefault -and !$form.FindName('Primary').IsCancel -and $form.FindName('Secondary').IsCancel) 'default and cancellation buttons'
  Assert-DesktopWelcome ($null -ne $form.FindName('FirstRun') -and $form.FindName('Preferences').Visibility -eq 'Collapsed') 'one initial page'
  if($settings){
    Assert-DesktopWelcome (!$form.FindName('Shortcut') -and $form.FindName('ChoosePreferences') -and $form.FindName('Footnote').Text.Length -gt 0) 'save-only settings available'
  }else{
    Assert-DesktopWelcome ($form.FindName('Shortcut') -and !$form.FindName('Shortcut').IsChecked -and !$form.FindName('ChoosePreferences')) 'shortcut opt-in on first use'
    $guide=$form.FindName('Body').Children | Where-Object {$_ -is [Windows.Controls.Border]} | Select-Object -Last 1
    Assert-DesktopWelcome ($guide.Child.Children.Count -eq 3 -and $guide.Child.Children[2].Children[1].Text.Contains('ChatGPT')) 'three startup tips'
  }
  if([Windows.SystemParameters]::HighContrast){
    Assert-DesktopWelcome ($null -eq $form.FindName('Frame').Effect -and $form.FindResource('Paper').Color -eq [Windows.SystemColors]::WindowColor -and $form.FindResource('Ink').Color -eq [Windows.SystemColors]::WindowTextColor) 'system high contrast'
  }elseif($dark){
    Assert-DesktopWelcome ($form.FindResource('Paper').Color.ToString() -ceq '#FF202020') 'dark palette'
  }
  if($scenario -eq 'Contrast'){
    # Exercise dynamic resources without changing any system preference.
    foreach($id in 'Paper','Card','OnInk','Wash'){$form.Resources[$id]=[Windows.Media.Brushes]::Black}
    foreach($id in 'Ink','RhineMark','Muted','Line','Accent'){$form.Resources[$id]=[Windows.Media.Brushes]::White}
    $form.FindName('Frame').Effect=$null
  }
  if($scenario -eq 'Compact'){$form.Add_SourceInitialized({$this.MaxWidth=410;$this.MaxHeight=360})}
  $form.ShowInTaskbar=$false
  $form.Add_ContentRendered({
    try{
      $f=$this
      $primary=$f.FindName('Primary')
      $originalVerb=$primary.Content
      Assert-DesktopWelcome ($f.FindName($initial).IsKeyboardFocused -and $f.FindName('Help').IsVisible -eq (!$settings)) 'initial keyboard focus and help visibility'
      Assert-DesktopWelcome ([Windows.Input.KeyboardNavigation]::GetTabNavigation($f.FindName('Workspace').Parent) -eq 'Once') 'single radio tab stop'
      if($scenario -in 'Open','Customize','Compact','Contrast','Settings'){Save-DesktopView $f "$scenario-1"}
      if($scenario -eq 'Contrast'){
        Assert-DesktopWelcome ($f.FindName('Safety').Foreground.Color -eq [Windows.Media.Colors]::White) 'muted warning follows contrast resources'
      }
      if($scenario -eq 'Help'){Test-DesktopHelp $f}
      if($scenario -eq 'Compact'){
        $scroll=$f.FindName('Scroller')
        $buttons=$f.FindName('Footer').Child.Children[0]
        Assert-DesktopWelcome ($f.FindName('Workspace').Parent.Columns -eq 1 -and [Windows.Controls.DockPanel]::GetDock($buttons) -eq 'Bottom' -and $scroll.ScrollableHeight -gt 0) 'compact layout'
        Send-DesktopKey $f PageDown
        $f.UpdateLayout()
        Assert-DesktopWelcome ($scroll.VerticalOffset -gt 0) 'page down scrolls the body'
        Send-DesktopKey $f PageUp
        $f.UpdateLayout()
        Assert-DesktopWelcome ($scroll.VerticalOffset -eq 0) 'page up returns to the top'
      }
      if($scenario -in 'Open','Compact'){
        foreach($key in 'Right','Down','Left','Up'){
          Send-DesktopKey $f $key
          $target=if($key -in 'Right','Left'){'Isolated'}else{'Workspace'}
          Test-DesktopMode $f $target
          Assert-DesktopWelcome $f.FindName($target).IsKeyboardFocused "arrow focus $key"
        }
        Send-DesktopKey $f Tab
        Assert-DesktopWelcome $f.FindName('Meter').IsKeyboardFocused 'tab leaves mode group'
      }
      if($scenario -in 'Customize','Cancel','Escape','Close'){
        $f.FindName('Isolated').IsChecked=$true
        $f.FindName('Meter').IsChecked=$true
        $f.FindName('Shortcut').IsChecked=$true
      }
      if($scenario -eq 'Settings'){
        $f.FindName('Workspace').IsChecked=$true
        $f.FindName('Meter').IsChecked=$false
        Invoke-DesktopButton $f Primary
        return
      }
      if($settings){Invoke-DesktopButton $f ChoosePreferences}else{Invoke-DesktopButton $f Primary}
      $f.UpdateLayout()
      Assert-DesktopWelcome ($f.IsVisible -and $f.FindName('Preferences').IsVisible -and !$f.FindName('Body').IsVisible -and $f.FindName('Back').IsVisible -and !$f.FindName('Help').IsVisible) 'preferences page'
      Assert-DesktopWelcome ($null -eq $welcome::Read($f) -and $null -eq $f.FindName('FirstRun').Selection) 'first navigation never accepts'
      Assert-DesktopWelcome ($f.FindName('appearance_light').IsChecked -and $f.FindName('landing_resume').IsChecked -and $f.FindName('PreferenceHint').IsVisible) 'preference defaults'
      if($scenario -in 'Open','Customize','Compact','Contrast','SettingsOpen'){Save-DesktopView $f "$scenario-2"}
      if($scenario -in 'Customize','SettingsBack','SettingsOpen','Cancel','Escape','Close'){$f.FindName('landing_new').IsChecked=$true}
      if($scenario -in 'Customize','SettingsBack'){
        Invoke-DesktopButton $f Back
        Assert-DesktopWelcome ($f.FindName('Body').IsVisible -and $primary.Content -ceq $originalVerb -and $null -eq $welcome::Read($f)) 'back restores first page without committing'
        Test-DesktopMode $f Isolated
        if($settings){
          Assert-DesktopWelcome $f.FindName('ChoosePreferences').IsKeyboardFocused 'settings back focus'
          Invoke-DesktopButton $f Primary
          return
        }
        Assert-DesktopWelcome ($f.FindName('Isolated').IsKeyboardFocused -and $f.FindName('Meter').IsChecked -and $f.FindName('Shortcut').IsChecked -and $f.FindName('Help').IsVisible) 'back preserves launch choices'
        Invoke-DesktopButton $f Primary
        Assert-DesktopWelcome $f.FindName('landing_new').IsChecked 'forward preserves draft'
      }
      if($scenario -eq 'Escape' -and $f.FindName('volume')){
        $f.FindName('mode_full').IsChecked=$true
        $f.FindName('sound').IsChecked=$true
        $f.UpdateLayout()
        $slider=$f.FindName('volume')
        [void]$slider.Focus()
        Send-DesktopKey $f PageUp
        Assert-DesktopWelcome ($slider.Value -eq 55) 'slider receives PageUp'
        Send-DesktopKey $f PageDown
        Assert-DesktopWelcome ($slider.Value -eq 45) 'slider receives PageDown'
      }
      switch($scenario){
        'Cancel' {
          $peer=[Windows.Automation.Peers.ButtonAutomationPeer]::new($f.FindName('Secondary'))
          ([Windows.Automation.Provider.IInvokeProvider]$peer).Invoke()
        }
        'Escape' {Send-DesktopKey $f Escape}
        'Close' {Invoke-DesktopButton $f CloseButton}
        default {Invoke-DesktopButton $f Primary}
      }
    }catch{$this.Tag=$_.Exception.Message+' '+$_.ScriptStackTrace;if($this.IsVisible){$this.Close()}}
  })
  $guard=[Windows.Threading.DispatcherTimer]::new()
  $guard.Interval=[TimeSpan]::FromSeconds(10)
  $guard.Add_Tick({$this.Stop();$form.Tag='Dialog timed out';$form.Close()})
  $guard.Start()
  try{$accepted=$form.ShowDialog()}finally{$guard.Stop()}
  if($form.Tag){throw "$scenario $($form.Tag)"}
  $choice=$welcome::Read($form)
  if($scenario -in 'Cancel','Escape','Close'){
    Assert-DesktopWelcome (!$accepted -and $null -eq $choice -and !$form.FindName('FirstRun').OpenAfterSetup) 'cancel discards the entire draft'
  }else{
    $expectedMode=if($scenario -in 'Customize','SettingsBack','SettingsOpen'){'Isolated'}else{'Workspace'}
    $expectedMeter=if($scenario -in 'Customize','SettingsBack','SettingsOpen'){'On'}else{'Off'}
    Assert-DesktopWelcome ($accepted -and $choice.GetType() -eq $choiceType -and $choice.Mode -ceq $expectedMode -and $choice.Meter -ceq $expectedMeter) "$scenario confirmed launch choices"
    Assert-DesktopWelcome ($choice.Shortcut -eq ($scenario -eq 'Customize') -and $choice.OpenAfterSetup -eq ($scenario -notin 'Settings','SettingsBack')) "$scenario shortcut and opening behavior"
    if($scenario -in 'Customize','SettingsOpen'){
      $preferences=$choice.Preferences | ConvertFrom-Json
      Assert-DesktopWelcome ($preferences.landing -ceq 'new' -and @($preferences.PSObject.Properties).Count -eq 1) 'only selected preferences are returned'
    }else{
      Assert-DesktopWelcome ($null -eq $choice.Preferences) 'untouched or inactive preference draft omitted'
    }
  }
  "PASS desktop welcome $scenario"
}
