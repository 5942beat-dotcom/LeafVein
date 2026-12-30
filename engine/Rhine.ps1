# Only load the fixed, packaged window. Paths, status text and errors are
# assigned as plain text and never interpolated into XAML.
Add-Type -AssemblyName PresentationFramework,PresentationCore,WindowsBase,System.Windows.Forms
. (Join-Path $PSScriptRoot 'Windows.ps1')

function New-LeafText([string]$Text,[switch]$Muted,[string]$Margin='0'){
  $label=[Windows.Controls.TextBlock]::new()
  $label.Text=$Text
  $label.Margin=$Margin
  $label.TextWrapping='Wrap'
  if($Muted){$label.SetResourceReference([Windows.FrameworkElement]::StyleProperty,'MutedText')}
  return $label
}

function Set-LeafPalette($Form,[bool]$Dark){
  if([Windows.SystemParameters]::HighContrast){
    $brushes=@{
      Ink=[Windows.SystemColors]::WindowTextBrush;RhineMark=[Windows.SystemColors]::WindowTextBrush;Muted=[Windows.SystemColors]::WindowTextBrush
      Paper=[Windows.SystemColors]::WindowBrush;Card=[Windows.SystemColors]::WindowBrush
      OnInk=[Windows.SystemColors]::WindowBrush;Wash=[Windows.SystemColors]::WindowBrush
      Line=[Windows.SystemColors]::WindowTextBrush;Accent=[Windows.SystemColors]::WindowTextBrush
    }
    $Form.FindName('Frame').Effect=$null
  }elseif($Dark){
    $brushes=@{Paper='#202020';Card='#2B2B2B';Ink='#FAFAFA';RhineMark='#FAFAFA';Muted='#C7C7C7';Line='#494949'
      Accent='#FF9854';Wash='#402C1E';OnInk='#202020'}
  }else{return}
  foreach($key in $brushes.Keys){$Form.Resources[$key]=[Windows.Media.Brush]$brushes[$key]}
}

function Get-LeafDialogOrigin([Windows.Rect]$Area,[Windows.Size]$Size){
  [Windows.Point]::new(
    $Area.Left + [Math]::Max(0.0,($Area.Width-$Size.Width)/2),
    $Area.Top + [Math]::Max(0.0,($Area.Height-$Size.Height)/2))
}

function Enable-LeafRadioNavigation($Panel){
  # A group has one tab stop. Arrow navigation must update the description
  # and the confirmed value together, even after switching to one column.
  [Windows.Input.KeyboardNavigation]::SetTabNavigation($Panel,'Once')
  $Panel.Add_PreviewKeyDown({
    if($_.Key -notin 'Right','Down','Left','Up'){return}
    $index=$this.Children.IndexOf([Windows.Input.Keyboard]::FocusedElement)
    if($index -lt 0){return}
    $step=if($_.Key -in 'Right','Down'){1}else{-1}
    $count=$this.Children.Count
    $next=$this.Children[($index+$step+$count)%$count]
    $_.Handled=$true
    $next.IsChecked=$true
    [void]$next.Focus()
  })
}

function New-LeafDialog {
  param([string]$Section,[string]$Heading,[string]$Primary,[string]$Secondary='取消',[double]$Width=580,[bool]$Dark)
  $form=[Windows.Markup.XamlReader]::Parse([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'Rhine.xaml')))
  Set-LeafPalette $form $Dark
  $form.Title="叶脉 · $Heading"
  $form.Width=$Width
  $form.FindName('Heading').Text=$Heading
  $form.FindName('Section').Text=$Section
  $form.FindName('Primary').Content=$Primary
  $form.FindName('Secondary').Content=$Secondary
  $form.FindName('CloseButton').Add_Click({[Windows.Window]::GetWindow($this).Close()})
  $form.FindName('TitleBar').Add_MouseLeftButtonDown({
    if($_.LeftButton -eq 'Pressed'){[Windows.Window]::GetWindow($this).DragMove()}
  })
  $form.Add_PreviewKeyDown({
    if([Windows.Input.Keyboard]::FocusedElement -is [Windows.Controls.Slider] -and $_.Key -in @([Windows.Input.Key]::PageUp,[Windows.Input.Key]::PageDown)){return}
    if($_.Key -eq 'Escape'){$_.Handled=$true;$this.Close()}
    elseif($_.Key -eq 'PageDown'){$this.FindName('Scroller').PageDown();$_.Handled=$true}
    elseif($_.Key -eq 'PageUp'){$this.FindName('Scroller').PageUp();$_.Handled=$true}
  })
  [Windows.Input.FocusManager]::SetFocusedElement($form,$form.FindName('Secondary'))
  $form.Add_SourceInitialized({
    # Screen uses physical pixels. Convert through the actual WPF window
    # before constraining the scrollable body and centring on this monitor.
    $screen=[Windows.Forms.Screen]::FromPoint([Windows.Forms.Cursor]::Position).WorkingArea
    $scale=[Windows.PresentationSource]::FromVisual($this).CompositionTarget.TransformFromDevice
    $area=[Windows.Rect]::new($screen.Left*$scale.M11,$screen.Top*$scale.M22,
      $screen.Width*$scale.M11,$screen.Height*$scale.M22)
    $this.MaxHeight=$area.Height
    $this.MaxWidth=[Math]::Min($this.Width,$area.Width)
    if(!$this.Owner){
      $this.Measure([Windows.Size]::new($this.MaxWidth,$area.Height))
      $origin=Get-LeafDialogOrigin $area $this.DesiredSize
      $this.WindowStartupLocation='Manual'
      $this.Left=$origin.X
      $this.Top=$origin.Y
    }
  })
  $form.Add_SizeChanged({
    $footer=$this.FindName('Footer')
    $buttonRow=$footer.Child.Children[0]
    if($this.ActualWidth -lt 440){
      [Windows.Controls.DockPanel]::SetDock($buttonRow,'Bottom')
      $buttonRow.HorizontalAlignment='Right'
      $footer.Padding='12,3,12,8'
    }else{
      [Windows.Controls.DockPanel]::SetDock($buttonRow,'Right')
      $buttonRow.HorizontalAlignment='Stretch'
      $footer.Padding='25,13,23,13'
    }
  })
  $form.Add_Loaded({
    $interop=[Windows.Interop.WindowInteropHelper]::new($this)
    if(!(Show-LeafDialogWindow $interop)){$this.Close();return}
    [void]$this.Activate()
    $focus=[Windows.Input.FocusManager]::GetFocusedElement($this)
    if($focus){[void]$focus.Focus()}
  })
  return $form
}

function New-LeafNotice {
  param([string]$Heading,[string]$Text,[string]$Confirm,[Windows.Window]$Owner,
    [ValidateSet('Info','Error','Warning')][string]$Kind='Info',[string]$Cancel='取消')
  $section=switch($Kind){'Warning'{'操作确认'} 'Error'{'操作未完成'} default{'提示'}}
  $action=if($Confirm){$Confirm}else{'知道了'}
  $theme=@{}
  if($Owner){$theme.Dark=$Owner.FindResource('Paper').Color.R -lt 128}
  $form=New-LeafDialog -Section $section -Heading $Heading -Primary $action -Secondary $Cancel -Width 530 @theme
  if($Owner){$form.Owner=$Owner;$form.WindowStartupLocation='CenterOwner';$form.ShowInTaskbar=$false}
  $accept=$form.FindName('Primary')
  if(!$Confirm){
    $form.FindName('Secondary').Visibility='Collapsed'
    [Windows.Input.FocusManager]::SetFocusedElement($form,$accept)
  }
  $accept.Add_Click({[Windows.Window]::GetWindow($this).DialogResult=$true})
  $panel=[Windows.Controls.Border]::new()
  $panel.Style=$form.FindResource('CardStyle')
  $panel.Child=New-LeafText -Text $Text
  $panel.Child.LineHeight=23
  [void]$form.FindName('Body').Children.Add($panel)
  return $form
}

function Show-LeafNotice {
  param([string]$Heading,[string]$Text,[string]$Confirm,[Windows.Window]$Owner,
    [ValidateSet('Info','Error','Warning')][string]$Kind='Info',[string]$Cancel='取消')
  $form=New-LeafNotice @PSBoundParameters
  $answer=$form.ShowDialog()
  if(!$Confirm){return 'OK'}
  if($answer -eq $true){return 'Yes'}
  return 'No'
}

function New-LeafLaunchHelp($Owner){
  $text=@(
    '1. 把下方文件夹地址复制到文件资源管理器的地址栏，按 Enter。'
    '2. 保存工作，等任务结束。在任务栏右下角右键 ChatGPT，选「退出」。图标可能在 ∧ 里。'
    '3. 双击文件夹里的 Settings.cmd，选好后点「确定并保存」。下次打开叶脉时生效。'
  ) -join [Environment]::NewLine
  $form=New-LeafNotice -Heading '更改启动方式' -Owner $Owner -Text $text
  $body=$form.FindName('Body')
  [void]$body.Children.Add((New-LeafText '这份叶脉所在的文件夹' -Margin '0,14,0,6'))
  $address=[Windows.Controls.TextBox]::new()
  $address.IsReadOnly=$true
  $address.TextWrapping='Wrap'
  $address.Text=Split-Path -Parent $PSScriptRoot
  $address.Padding='8'
  $address.Background=$form.FindResource('Card')
  $address.Foreground=$form.FindResource('Ink')
  $address.CaretBrush=$address.Foreground
  $address.BorderBrush=$form.FindResource('Line')
  $address.Add_GotKeyboardFocus({$this.SelectAll()})
  [Windows.Automation.AutomationProperties]::SetName($address,'叶脉文件夹地址')
  [void]$body.Children.Add($address)
  [void]$body.Children.Add((New-LeafText 'EXE 会自动解压。以后也能在双环菜单的「启动快捷方式」里查看地址。' -Muted -Margin '0,9,0,0'))
  if([IO.File]::Exists((Join-Path $PSScriptRoot 'Native.ps1'))){
    [void]$body.Children.Add((New-LeafText '日常版原桌面入口固定使用原版工作区。这里更改的是 Start.cmd 的启动方式。' -Muted -Margin '0,8,0,0'))
  }
  return $form
}

function Enable-LeafLaunchHelp($Form){
  $help=$Form.FindName('Help')
  $help.Visibility='Visible'
  $help.Add_Click({
    $dialog=New-LeafLaunchHelp ([Windows.Window]::GetWindow($this))
    [void]$dialog.ShowDialog()
  })
}
