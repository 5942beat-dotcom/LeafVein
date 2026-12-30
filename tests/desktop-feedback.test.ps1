# Windows PowerShell 5.1 -STA on an isolated desktop. Exercise only the WPF factory.
param([Parameter(Mandatory)][string]$Root,[string]$Proof)
$ErrorActionPreference='Stop'
if([Threading.Thread]::CurrentThread.GetApartmentState() -ne 'STA'){throw 'An STA thread is required.'}
Add-Type -AssemblyName PresentationFramework,PresentationCore,WindowsBase,UIAutomationTypes
if($Proof){
  $Proof=$ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Proof)
  [void][IO.Directory]::CreateDirectory($Proof)
}
$exe=(Get-Item -LiteralPath (Join-Path $Root 'LeafVein.exe')).FullName
$assembly=[Reflection.Assembly]::LoadFile($exe)
$type=$assembly.GetType('LeafVein.DesktopFeedback',$true)
$flags=[Reflection.BindingFlags]'NonPublic,Static'
$signature=[type[]]@([string],[string],[string],[bool],[Action[string]],[Func[bool]])
$create=$type.GetMethod('Create',$flags,$null,$signature,$null)

function Assert-Feedback($condition,[string]$message){
  if(!$condition){throw "Desktop feedback failed: $message"}
}
function Invoke-FeedbackButton($window,[string]$name){
  $button=$window.FindName($name)
  Assert-Feedback ($button -is [Windows.Controls.Button] -and $button.IsVisible -and $button.IsEnabled) "available button $name"
  [void]$button.Focus()
  $button.BringIntoView()
  $window.UpdateLayout()
  $button.RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.Primitives.ButtonBase]::ClickEvent))
}
function Send-FeedbackKey($source,[Windows.Input.Key]$key){
  $argsKey=[Windows.Input.KeyEventArgs]::new([Windows.Input.Keyboard]::PrimaryDevice,[Windows.PresentationSource]::FromVisual($source),0,$key)
  $argsKey.RoutedEvent=[Windows.Input.Keyboard]::PreviewKeyDownEvent
  $source.RaiseEvent($argsKey)
  Assert-Feedback $argsKey.Handled "handled key $key"
}
function Test-FeedbackView($window,[string]$name,[double]$dpi){
  $window.UpdateLayout()
  $scroll=$window.FindName('Scroller')
  Assert-Feedback ($scroll.ActualHeight -gt 40 -and !$scroll.ScrollableWidth) "$name scrollable viewport"
  foreach($id in 'Primary','CloseButton','Footnote','Instruction','Summary','CopySummary','ExportPackage','ExportScope','SaveLocation'){
    $node=$window.FindName($id)
    Assert-Feedback ($null -ne $node) "$name control $id"
    if(!$node.IsVisible){continue}
    $point=$node.TranslatePoint([Windows.Point]::new(0,0),$window)
    Assert-Feedback ($node.ActualWidth -gt 0 -and $point.X -ge -1 -and $point.X+$node.ActualWidth -le $window.ActualWidth+1) "$name width $id"
    if($id -in 'Primary','CloseButton','Footnote'){
      Assert-Feedback ($point.Y -ge -1 -and $point.Y+$node.ActualHeight -le $window.ActualHeight+1) "$name height $id"
    }
  }
  if(!$Proof){return}
  $width=[int][Math]::Ceiling($window.ActualWidth*$dpi/96.0)
  $height=[int][Math]::Ceiling($window.ActualHeight*$dpi/96.0)
  $bitmap=[Windows.Media.Imaging.RenderTargetBitmap]::new($width,$height,$dpi,$dpi,[Windows.Media.PixelFormats]::Pbgra32)
  $bitmap.Render($window)
  $png=[Windows.Media.Imaging.PngBitmapEncoder]::new()
  $png.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($bitmap))
  $stream=[IO.File]::Create([IO.Path]::Combine($Proof,"desktop-feedback-$name.png"))
  try{$png.Save($stream)}finally{$stream.Dispose()}
}
function Assert-FeedbackStatus($window,[string]$expected){
  $note=$window.FindName('Footnote')
  Assert-Feedback ($note.IsVisible -and $note.Text -ceq $expected) 'static operation feedback'
  foreach($value in @($window.Title,$window.FindName('Heading').Text,$window.FindName('Instruction').Text,
                      $window.FindName('Summary').Text,$window.FindName('ExportScope').Text,$note.Text)){
    Assert-Feedback ($value -notmatch 'SYNTHETIC_PRIVATE|sample-private|hidden-diagnostic|Z:\\') 'no exception, file name or path disclosure'
  }
}

Assert-Feedback ($type.IsNotPublic -and $type.IsAbstract -and $type.IsSealed) 'internal static factory'
Assert-Feedback ($null -ne $create -and $create.IsAssembly -and $create.ReturnType -eq [Windows.Window]) 'factory signature'
$heading='启动检查未完成'
$instruction='请先关闭测试窗口，再重试。此处为合成说明 <A & B>。'
$sample="叶脉 0.5.0`r`n步骤  启动检查`r`n模式  测试`r`n耗时  125 ms`r`n错误编号  LV-TEST-005"
$privateError='SYNTHETIC_PRIVATE Z:\sample-private\hidden-diagnostic.zip'
foreach($scenario in 'Light','Dark','Compact175','Contrast','Dismiss'){
  $dark=$scenario -eq 'Dark'
  $summary=$sample
  if($scenario -eq 'Compact175'){
    $summary+="`r`n"+('合成步骤编号 ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789。' * 6)
  }
  $state=@{Copies=[Collections.Generic.List[string]]::new();Exports=0;Busy=$false;Outcome='Cancel';Seen=$false;Failure=$null}
  $copy=[Action[string]]{
    param([string]$value)
    $state.Copies.Add($value)
    if($state.Busy){throw $privateError}
  }
  $export=[Func[bool]]{
    $state.Exports++
    if($state.Outcome -eq 'Error'){throw $privateError}
    return ($state.Outcome -eq 'Success')
  }
  $form=$create.Invoke($null,[object[]]@($heading,$instruction,$summary,$dark,$copy,$export))
  Assert-Feedback ($form -is [Windows.Window] -and !$form.IsVisible) 'factory returns an unshown window'
  Assert-Feedback (!$state.Copies.Count -and !$state.Exports) 'no factory side effects'
  $form.ShowInTaskbar=$false
  if($scenario -eq 'Contrast'){
    # Substitute only this window's resources. Leave system preferences untouched.
    foreach($id in 'Paper','Card','OnInk','Wash'){$form.Resources[$id]=[Windows.Media.Brushes]::Black}
    foreach($id in 'Ink','RhineMark','Muted','Line','Accent'){$form.Resources[$id]=[Windows.Media.Brushes]::White}
    $form.FindName('Frame').Effect=$null
  }
  if($scenario -eq 'Compact175'){
    # A synthetic 700 x 630 physical-pixel work area at 175%, in WPF DIPs.
    # A 168 DPI render exercises scaled output without changing monitor settings.
    $form.Add_SourceInitialized({
      $this.MaxWidth=[Math]::Min($this.MaxWidth,700.0/1.75)
      $this.MaxHeight=[Math]::Min($this.MaxHeight,630.0/1.75)
    })
  }
  $form.Add_ContentRendered({
    $window=$this
    try{
      $dpi=[Windows.Media.VisualTreeHelper]::GetDpi($window).PixelsPerInchX
      if($scenario -eq 'Compact175'){$dpi=168.0}
      $body=$window.FindName('Body')
      $box=$window.FindName('Summary')
      $primary=$window.FindName('Primary')
      $preview=$window.FindName('ExportPreview')
      $save=$window.FindName('SaveLocation')
      $scope=$window.FindName('ExportScope')
      $scroll=$window.FindName('Scroller')
      Assert-Feedback ($window.FindName('Heading').Text -ceq $heading -and $window.FindName('TitleBar').IsVisible -and $window.FindName('Frame').IsVisible) 'decorated launcher shell'
      Assert-Feedback ($window.FindResource('RhineMark').Color -ne $window.FindResource('Paper').Color) 'visible shell mark palette'
      Assert-Feedback ($body.Children[0] -eq $window.FindName('Instruction') -and $body.Children[0].Text -ceq $instruction) 'literal instruction comes first'
      Assert-Feedback ($box -is [Windows.Controls.TextBox] -and $box.IsReadOnly -and $box.IsEnabled -and $box.Focusable -and $box.TextWrapping -eq 'Wrap' -and $box.Text -ceq $summary) 'selectable, wrapped summary'
      Assert-Feedback ([Windows.Automation.AutomationProperties]::GetName($box) -ceq '诊断摘要') 'accessible summary name'
      Assert-Feedback ($box.Foreground.Color -eq $window.FindResource('Ink').Color) 'summary follows shell palette'
      Assert-Feedback ($primary.Content -ceq '关闭' -and $primary.IsDefault -and !$window.FindName('Secondary').IsVisible) 'default close action'
      Assert-Feedback ($window.FindName('CopySummary').Content -ceq '复制诊断摘要' -and $window.FindName('ExportPackage').Content -ceq '导出脱敏诊断包') 'diagnostic actions'
      Assert-Feedback ($preview.Visibility -eq 'Collapsed' -and !$save.IsVisible -and !$save.IsDefault -and !$state.Exports) 'no initial save action'
      if($dark -and $null -ne $window.FindName('Frame').Effect){
        Assert-Feedback ($window.FindResource('Paper').Color.ToString() -ceq '#FF202020') 'dark shell'
      }
      if($scenario -eq 'Contrast'){
        Assert-Feedback ($box.Foreground.Color -eq [Windows.Media.Colors]::White -and $window.FindResource('Card').Color -eq [Windows.Media.Colors]::Black) 'dynamic contrast palette'
      }
      Test-FeedbackView $window "$scenario-initial" $dpi
      if($scenario -eq 'Dismiss'){
        Invoke-FeedbackButton $window Primary
        Assert-Feedback (!$window.IsVisible -and !$state.Exports -and !$state.Copies.Count) 'dismiss without action'
        $state.Seen=$true
        return
      }
      if($scenario -eq 'Compact175'){
        $buttons=$window.FindName('Footer').Child.Children[0]
        Assert-Feedback ($window.ActualWidth -le 401 -and $window.ActualHeight -le 361 -and $scroll.ScrollableHeight -gt 0) 'constrained work area'
        Assert-Feedback ([Windows.Controls.DockPanel]::GetDock($buttons) -eq 'Bottom') 'narrow footer'
        Send-FeedbackKey $primary PageDown
        $window.UpdateLayout()
        Assert-Feedback ($scroll.VerticalOffset -gt 0) 'keyboard scroll down'
        Send-FeedbackKey $primary PageUp
        $window.UpdateLayout()
        Assert-Feedback ($scroll.VerticalOffset -eq 0) 'keyboard scroll up'
      }
      # A routed event on a hidden button must not bypass preview confirmation.
      $save.RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.Primitives.ButtonBase]::ClickEvent))
      Assert-Feedback (!$state.Exports) 'hidden save is inert'
      if($scenario -in 'Light','Compact175'){
        $state.Busy=$true
        Invoke-FeedbackButton $window CopySummary
        Assert-FeedbackStatus $window '剪贴板正忙，已选中摘要。请稍后按 Ctrl+C 复制。'
        Assert-Feedback ($box.SelectedText -ceq $summary -and $box.IsKeyboardFocused) 'busy clipboard selects the whole summary'
        Assert-Feedback ($state.Copies.Count -eq 1 -and $state.Copies[0] -ceq $summary -and !$state.Exports) 'only the summary reaches the copy delegate'
        Test-FeedbackView $window "$scenario-busy" $dpi
        $state.Busy=$false
        $box.Select(0,2)
        Invoke-FeedbackButton $window CopySummary
        Assert-Feedback ($state.Copies.Count -eq 2 -and $state.Copies[1] -ceq $summary -and !$state.Exports) 'copy ignores partial selection and other UI text'
        Assert-FeedbackStatus $window '诊断摘要已复制。'
      }
      Invoke-FeedbackButton $window ExportPackage
      $window.UpdateLayout()
      Assert-Feedback ($window.IsVisible -and $preview.IsVisible -and $scope.IsVisible -and $save.IsVisible -and $save.IsEnabled -and $save.Content -ceq '选择保存位置' -and !$state.Exports) 'inline preview precedes export'
      foreach($word in '只含','摘要','步骤','版本','模式','耗时','错误编号','不含账号','内容','路径','不会上传'){
        Assert-Feedback ($scope.Text.Contains($word)) "preview disclosure $word"
      }
      Assert-Feedback ([Windows.Automation.AutomationProperties]::GetHelpText($save) -ceq $scope.Text) 'accessible preview disclosure'
      Test-FeedbackView $window "$scenario-preview" $dpi
      Invoke-FeedbackButton $window ExportPackage
      Assert-Feedback (!$state.Exports -and $preview.IsVisible) 'reopening preview never exports'
      if($scenario -eq 'Dark'){
        [void]$box.Focus()
        Send-FeedbackKey $box Escape
        Assert-Feedback (!$state.Exports -and !$state.Copies.Count) 'Escape abandons preview'
      }elseif($scenario -eq 'Contrast'){
        Invoke-FeedbackButton $window CloseButton
        Assert-Feedback (!$state.Exports -and !$state.Copies.Count) 'title bar close abandons preview'
      }else{
        Invoke-FeedbackButton $window SaveLocation
        Assert-FeedbackStatus $window '已取消导出。'
        Assert-Feedback ($state.Exports -eq 1 -and $window.IsVisible -and $save.IsEnabled) 'cancellation permits another selection'
        $state.Outcome='Error'
        Invoke-FeedbackButton $window SaveLocation
        Assert-FeedbackStatus $window '保存失败，请重新选择保存位置。'
        Assert-Feedback ($state.Exports -eq 2 -and $save.IsEnabled -and $preview.IsVisible) 'failed save permits retry'
        Test-FeedbackView $window "$scenario-retry" $dpi
        $state.Outcome='Success'
        Invoke-FeedbackButton $window SaveLocation
        Assert-FeedbackStatus $window '脱敏诊断包已保存。'
        Assert-Feedback ($state.Exports -eq 3 -and $state.Copies.Count -eq 2 -and $box.Text -ceq $summary -and $window.IsVisible) 'successful retry preserves summary'
        Invoke-FeedbackButton $window Primary
        Assert-Feedback ($state.Exports -eq 3 -and $state.Copies.Count -eq 2) 'close has no callback side effects'
      }
      Assert-Feedback (!$window.IsVisible) 'window closed'
      $state.Seen=$true
    }catch{
      $state.Failure=$_.Exception.Message+' '+$_.ScriptStackTrace
    }finally{
      if($window.IsVisible){$window.Close()}
    }
  })
  $guard=[Windows.Threading.DispatcherTimer]::new()
  $guard.Interval=[TimeSpan]::FromSeconds(10)
  $guard.Add_Tick({$this.Stop();$state.Failure='Dialog timed out';$form.Close()})
  $guard.Start()
  try{[void]$form.ShowDialog()}finally{$guard.Stop()}
  if($state.Failure){throw "$scenario $($state.Failure)"}
  Assert-Feedback $state.Seen "$scenario completed"
}
'Desktop feedback passed.'
