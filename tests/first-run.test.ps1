# Exercise only the two WPF dialogs on a separate desktop, never Main or Open.
param([Parameter(Mandatory)][string]$Root,[string]$Proof)
$ErrorActionPreference='Stop'
if($Proof){[void][IO.Directory]::CreateDirectory($Proof)}
. (Join-Path $Root 'engine\Welcome.ps1')
$voice=$Root.EndsWith('-Voice-win-x64')
function Expect($test,$why){if(!$test){throw "First run: $why"}}
function Press-Button($Form,$Name) {
  $button=$Form.FindName($Name)
  Expect ($button -and $button.IsVisible -and $button.IsEnabled) "not available $Name"
  $button.RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.Primitives.ButtonBase]::ClickEvent))
}
function Press-Key($Form,[Windows.Input.Key]$Code) {
  $key=[Windows.Input.KeyEventArgs]::new([Windows.Input.Keyboard]::PrimaryDevice,[Windows.PresentationSource]::FromVisual($Form),0,$Code)
  $key.RoutedEvent=[Windows.Input.Keyboard]::PreviewKeyDownEvent
  [void][Windows.Input.InputManager]::Current.ProcessInput($key)
}
function Snapshot($Form,$Name) {
  $Form.UpdateLayout()
  # Render after native layout so the complete footer is part of the evidence.
  $frame=[Windows.Threading.DispatcherFrame]::new()
  $timer=[Windows.Threading.DispatcherTimer]::new()
  $timer.Interval=[TimeSpan]::FromMilliseconds(85)
  $timer.Add_Tick({$this.Stop();$frame.Continue=$false})
  $timer.Start()
  [Windows.Threading.Dispatcher]::PushFrame($frame)
  $Form.UpdateLayout()
  if($Proof){"$Name $($Form.ActualHeight) $($Form.RenderSize) $($Form.DesiredSize) body $($Form.Content.ActualHeight) h=$($Form.Height) top=$($Form.Top) max=$($Form.MaxHeight) content=$($Form.SizeToContent)" |Add-Content -LiteralPath "$Proof\layout.txt"}
  $scroll=$Form.FindName('Scroller')
  Expect (!$scroll.ScrollableWidth -and $scroll.ActualHeight -gt 40) "$Name viewport"
  foreach($item in 'Primary','Secondary','Back','ChoosePreferences','mode_short','mode_full','mode_off','appearance_follow','landing_new','voice_zh','task','minutes_90'){
    $node=$Form.FindName($item)
    if(!$node -or !$node.IsVisible){continue}
    $xy=$node.TranslatePoint([Windows.Point]::new(0,0),$Form)
    Expect ($xy.X -ge 0 -and $xy.X+$node.ActualWidth -le $Form.ActualWidth+1) "$Name width $item"
    if($item -in 'Primary','Secondary','Back'){
      Expect ($xy.Y -ge 0 -and $xy.Y+$node.ActualHeight -le $Form.ActualHeight+1) "$Name height $item = $($xy.Y) + $($node.ActualHeight) of $($Form.ActualHeight)"
    }
  }
  if(!$Proof){return}
  $out=Join-Path $Proof "$Name.png"
  $b=[Windows.Media.Imaging.RenderTargetBitmap]::new([math]::Ceiling($Form.ActualWidth),[math]::Ceiling($Form.ActualHeight),96,96,[Windows.Media.PixelFormats]::Pbgra32)
  $b.Render($Form)
  $png=[Windows.Media.Imaging.PngBitmapEncoder]::new()
  $png.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($b))
  $io=[IO.File]::Create($out)
  try{$png.Save($io)}finally{$io.Dispose()}
}
$cinema=[IO.File]::Exists((Join-Path $Root 'cinema\short.mp4')) -and [IO.File]::Exists((Join-Path $Root 'cinema\full.mp4'))
$shortDefault=$voice -or $Root.EndsWith('-JP-win-x64')
$patches=@{
  Settings=@{mode='off'}
  SettingsNoFilm=@{mode='off'}
  SettingsSound=@{sound=$true}
  SettingsVolume=@{volume=26}
  SettingsMode=@{mode='full'}
  SettingsMute=@{sound=$false}
  SettingsRest=@{rest=$true}
  SettingsInterval=@{rest=$true;minutes=50}
  SettingsRestOff=@{rest=$false}
  SettingsTask=@{task=$true}
  LimitedBack=@{rest=$true}
}
$scenarios=@('First','SettingsBack','SettingsRest','SettingsInterval','SettingsRestOff')
if([IO.File]::Exists((Join-Path $Root 'LeafVein.exe'))){$scenarios+='LimitedPlain','LimitedBack','LimitedCancel'}
if($cinema){
  $scenarios+='Customize','Small','Dark','Contrast','Keyboard','Cancel','Escape','Close','Settings','Limited',
    'SettingsSound','SettingsVolume','SettingsMode','SettingsMute'
}else{$scenarios+='SettingsNoFilm'}
if($voice){$scenarios+='SettingsTask'}
foreach($scenario in $scenarios){
  $limited=$scenario -like 'Limited*'
  $fromSettings=$scenario -like 'Settings*'
  if($limited){
    $type=[Reflection.Assembly]::LoadFile("$Root\LeafVein.exe").GetType('LeafVein.WorkspaceEntry',$true)
    $f=$type.GetMethod('Welcome',[Reflection.BindingFlags]'Static,NonPublic').Invoke($null,$null)
  }elseif($fromSettings){$f=New-LeafWelcomeForm Settings $true}
  else{$f=New-LeafWelcomeForm Open $false -Dark ($scenario -eq 'Dark')}
  if($scenario -eq 'Contrast'){
    # Exercise the same palette mapping without changing this computer's settings.
    foreach($id in 'Paper','Card','OnInk','Wash'){$f.Resources[$id]=[Windows.Media.Brushes]::Black}
    foreach($id in 'Ink','RhineMark','Muted','Line','Accent'){$f.Resources[$id]=[Windows.Media.Brushes]::White}
    $f.FindName('Frame').Effect=$null
  }
  $f.ShowInTaskbar=$false
  if($scenario -eq 'Small'){$f.Add_SourceInitialized({$this.MaxWidth=410;$this.MaxHeight=385})}
  $f.Add_ContentRendered({
    try{
      $controller=$this.FindName('FirstRun')
      Expect ($null -eq $controller.Selection) 'unconfirmed choices'
      if($scenario -in 'First','Limited','Settings','Dark'){Snapshot $this "$scenario-1"}
      if($limited){Expect (!$this.FindName('Meter') -and !$this.FindName('Shortcut')) 'limited consent unchanged'}
      if($scenario -eq 'LimitedPlain'){Press-Button $this Primary;return}
      if($limited -or $fromSettings){Press-Button $this ChoosePreferences}
      else{
        Expect ($this.FindName('Primary').Content -ceq '下一步') 'next before opening'
        if($scenario -eq 'Customize'){
          $this.FindName('Isolated').IsChecked=$true
          $this.FindName('Meter').IsChecked=$true
          $this.FindName('Shortcut').IsChecked=$true
        }
        Press-Button $this Primary
      }
      $this.UpdateLayout()
      Expect ($this.FindName('Preferences').IsVisible -and !$this.FindName('Body').IsVisible -and !$this.DialogResult) 'page two before launch'
      Expect ($this.FindName('appearance_light').IsChecked -and $this.FindName('landing_resume').IsChecked) 'light and resume'
      Expect ($this.FindName('PreferenceHint').IsVisible -and $this.FindName('PreferenceHint').Text.Contains('沿用已有偏好')) 'existing preferences are explained'
      if($cinema){
        Expect ($this.FindName('mode_short').IsChecked -eq $shortDefault -and $this.FindName('mode_trace').IsChecked -ne $shortDefault) 'edition defaults'
        Expect ($this.FindName('volume').Value -eq 45) 'initial volume'
      }else{
        Expect ($this.FindName('mode_trace').IsChecked -and !$this.FindName('mode_short') -and !$this.FindName('mode_full') -and !$this.FindName('sound') -and !$this.FindName('volume')) 'no film controls without cinema'
      }
      Expect ((!$this.FindName('sound').IsChecked) -and !$this.FindName('rest').IsChecked -and !$this.FindName('task').IsChecked) 'quiet by default'
      Expect (([bool]$this.FindName('voice_ja') -eq $voice) -and ([bool]$this.FindName('task') -eq $voice)) 'edition controls'
      if($voice){Expect ($this.FindName('voice_ja').IsChecked) 'Japanese default'}
      if($scenario -in 'First','Limited','Settings','Small','Dark'){Snapshot $this "$scenario-2"}
      if($scenario -eq 'First'){Press-Button $this Primary;return}
      if($scenario -in 'LimitedBack','LimitedCancel','SettingsBack'){
        $this.FindName('rest').IsChecked=$true
        Press-Button $this Back
        Expect ($this.FindName('Body').IsVisible -and !$controller.Selection -and !$controller.OpenAfterSetup) 'back keeps an unconfirmed draft'
        if($fromSettings){
          Expect ($this.FindName('Primary').Content -ceq '确定并保存') 'Settings retains save-only action'
          $this.FindName('Isolated').IsChecked=$true
        }else{Expect ($this.FindName('Primary').Content -ceq '确定并打开') 'limited still opens'}
        if($scenario -eq 'LimitedCancel'){Press-Button $this CloseButton}else{Press-Button $this Primary}
        return
      }
      if($fromSettings -and $scenario -ne 'Settings'){
        switch($scenario){
          'SettingsNoFilm' {$this.FindName('mode_off').IsChecked=$true}
          'SettingsSound' {
            Expect ($this.FindName('sound').IsVisible) 'sound can be selected without choosing a cut'
            $this.FindName('sound').IsChecked=$true
          }
          'SettingsVolume' {
            Expect ($this.FindName('volume').IsVisible -and $this.FindName('volume').IsEnabled) 'volume can be edited without opting into sound'
            $this.FindName('volume').Value=26
            Expect (!$this.FindName('sound').IsChecked) 'volume does not opt into sound'
          }
          'SettingsMode' {$this.FindName('mode_full').IsChecked=$true}
          'SettingsMute' {
            $this.FindName('sound').IsChecked=$true
            $this.FindName('volume').Value=29
            $this.FindName('sound').IsChecked=$false
            Expect (!$this.FindName('volume').IsEnabled) 'explicit mute disables volume'
          }
          'SettingsRest' {$this.FindName('rest').IsChecked=$true}
          'SettingsInterval' {
            $this.FindName('rest').IsChecked=$true
            $this.UpdateLayout()
            Expect ($this.FindName('minutes_50').IsChecked) 'initial interval'
            Press-Button $this minutes_50
          }
          'SettingsRestOff' {
            $this.FindName('rest').IsChecked=$true
            $this.FindName('minutes_30').IsChecked=$true
            $this.FindName('rest').IsChecked=$false
          }
          'SettingsTask' {$this.FindName('task').IsChecked=$true}
        }
        Expect (!$controller.Selection) 'editing does not confirm preferences'
        Press-Button $this Primary
        return
      }
      if($scenario -eq 'Keyboard'){
        $target=if($shortDefault){'mode_full'}else{'mode_short'}
        Press-Key $this Right
        Expect ($this.FindName($target).IsChecked -and $this.FindName($target).IsKeyboardFocused) 'arrow key follows focus'
      }
      $this.FindName('mode_full').IsChecked=$true
      $this.UpdateLayout()
      Expect ($this.FindName('sound').IsVisible -and !$this.FindName('sound').IsChecked) 'film audio opt in'
      if(!$fromSettings -and !$limited){Expect (!$this.FindName('volume').IsEnabled) 'initial volume waits for sound opt in'}
      $this.FindName('sound').IsChecked=$true
      if($scenario -eq 'Keyboard'){
        [void]$this.FindName('volume').Focus()
        Press-Key $this PageUp
        Expect ($this.FindName('volume').Value -eq 55) 'PageUp adjusts the focused slider'
        Press-Key $this PageDown
        Expect ($this.FindName('volume').Value -eq 45) "PageDown adjusts the focused slider, got $($this.FindName('volume').Value)"
        if($voice){
          [void]$this.FindName('landing_resume').Focus()
          Press-Key $this Tab
          Expect ($this.FindName('voice_ja').IsKeyboardFocused) 'Tab enters selected voice'
        }
      }
      $this.FindName('volume').Value=32
      $this.FindName('mode_off').IsChecked=$true
      Expect (!$this.FindName('sound').IsVisible) 'off cannot offer sound'
      if($scenario -eq 'Settings'){Press-Button $this Primary;return}
      $this.FindName('mode_full').IsChecked=$true
      $this.FindName('appearance_dark').IsChecked=$true
      $this.FindName('landing_new').IsChecked=$true
      $this.FindName('switchMotion').IsChecked=$false
      $this.FindName('rest').IsChecked=$true
      Expect (!$this.FindName('timer').IsChecked) 'rest does not enable the timer'
      if($scenario -eq 'Keyboard'){
        [void]$this.FindName('timer').Focus()
        Press-Key $this Tab
        Expect ($this.FindName('minutes_50').IsKeyboardFocused) 'Tab enters selected duration'
        $this.FindName('timer').IsChecked=$true
      }
      $this.FindName('minutes_30').IsChecked=$true
      if($voice){$this.FindName('voice_zh').IsChecked=$true;$this.FindName('task').IsChecked=$true}
      if($scenario -in 'Customize','Dark','Contrast','Small','Limited'){Snapshot $this "$scenario-3"}
      Expect ($null -eq $controller.Selection) 'nothing escapes before confirmation'
      if($scenario -eq 'Customize'){
        Press-Button $this Back
        Expect ($this.FindName('Body').IsVisible -and $this.FindName('Isolated').IsChecked -and $this.FindName('Meter').IsChecked -and $this.FindName('Shortcut').IsChecked) 'back keeps original consent'
        Press-Button $this Primary
        Expect ($this.FindName('mode_full').IsChecked -and $this.FindName('rest').IsChecked) 'forward keeps preferences'
      }
      switch($scenario){
        'Cancel' {
          $peer=[Windows.Automation.Peers.ButtonAutomationPeer]::new($this.FindName('Secondary'))
          ([Windows.Automation.Provider.IInvokeProvider]$peer).Invoke()
        }
        'Close' {Press-Button $this CloseButton}
        'Escape' {
          $evt=[Windows.Input.KeyEventArgs]::new([Windows.Input.Keyboard]::PrimaryDevice,[Windows.PresentationSource]::FromVisual($this),0,[Windows.Input.Key]::Escape)
          $evt.RoutedEvent=[Windows.Input.Keyboard]::PreviewKeyDownEvent
          $this.RaiseEvent($evt)
        }
        default {Press-Button $this Primary}
      }
    }catch{$this.Tag=$_.Exception.Message+' '+$_.ScriptStackTrace;$this.Close()}
  })
  $guard=[Windows.Threading.DispatcherTimer]::new()
  $guard.Interval=[TimeSpan]::FromSeconds(8)
  $guard.Add_Tick({$this.Stop();$f.Tag='Timed out waiting for dialog';$f.Close()})
  $guard.Start()
  try{$ok=$f.ShowDialog()}finally{$guard.Stop()}
  if($f.Tag){throw "$scenario $($f.Tag)"}
  $controller=$f.FindName('FirstRun')
  $raw=$controller.Selection
  if($scenario -in 'Cancel','Close','Escape','LimitedCancel'){
    Expect (!$ok -and !$raw -and !$controller.OpenAfterSetup -and $null -eq (Read-LeafWelcomeChoice $f)) 'cancel has no output'
  }elseif($scenario -eq 'SettingsBack'){
    $choice=Read-LeafWelcomeChoice $f
    Expect ($ok -and !$raw -and !$choice.OpenAfterSetup -and !$choice.Preferences -and $choice.Mode -eq 'Isolated' -and $choice.Meter -eq 'On') 'Settings page one saves launch choices only'
  }elseif($scenario -in 'First','LimitedPlain'){
    Expect ($ok -and !$raw) 'untouched preferences stay untouched'
  }else{
    Expect ($ok -and $raw) 'choices emitted only on final acceptance'
    $prefs=$raw|ConvertFrom-Json
    if($patches.ContainsKey($scenario)){
      $expected=$patches[$scenario]
      Expect ($controller.OpenAfterSetup -and @($prefs.PSObject.Properties).Count -eq $expected.Count) "$scenario only selected fields: $raw"
      foreach($field in $expected.Keys){
        Expect ($null -ne $prefs.PSObject.Properties[$field] -and $prefs.$field -ceq $expected[$field]) "$scenario field $field"
      }
      if($fromSettings){
        $choice=Read-LeafWelcomeChoice $f
        Expect ($choice.OpenAfterSetup -and $choice.Preferences -ceq $raw) 'Settings explicit confirm and open'
      }
    }else{
      Expect ($prefs.mode -ceq 'full' -and $prefs.sound -and $prefs.volume -eq 32 -and $prefs.appearance -eq 'dark' -and $prefs.landing -eq 'new') 'movie and appearance'
      Expect ([bool]$prefs.timer -eq ($scenario -eq 'Keyboard')) 'independent timer'
      Expect ($prefs.rest -and $prefs.minutes -eq 30 -and $prefs.switchMotion -eq $false) 'rest interval and motion'
      Expect (([bool]$prefs.task -eq $voice) -and (($prefs.voice -ceq 'zh') -eq $voice)) 'voice fields'
      if($scenario -eq 'Customize'){
        $choice=Read-LeafWelcomeChoice $f
        Expect ($choice.Mode -eq 'Isolated' -and $choice.Shortcut -and $choice.Meter -eq 'On' -and $choice.Preferences -ceq $raw) 'issued together'
      }
    }
    if($Proof){[IO.File]::WriteAllText((Join-Path $Proof "$scenario.json"),$raw)}
  }
  "PASS first-run $scenario"
}
