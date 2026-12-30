. (Join-Path $PSScriptRoot 'Rhine.ps1')

function Get-LeafFirstRunType {
  $root=Split-Path -Parent $PSScriptRoot
  $exe=Join-Path $root 'LeafVein.exe'
  if([IO.File]::Exists($exe)){
    Assert-DreamSkinNoReparseComponents $exe
    return [Reflection.Assembly]::LoadFile($exe).GetType('LeafVein.FirstRun',$true)
  }
  # A source checkout has neither the bundled launcher nor the cinema assets.
  $source=Join-Path $root 'tools\FirstRun.cs'
  if(![IO.File]::Exists($source) -or [IO.File]::Exists((Join-Path $root 'runtime\node.exe'))){
    throw '未找到叶脉启动器，请重新解压完整包。'
  }
  if(!('LeafVein.FirstRun' -as [type])){
    Add-Type -AssemblyName UIAutomationTypes
    $refs=@('System.dll','System.Core.dll','System.Xaml.dll','System.Web.Extensions.dll','System.Windows.Forms.dll','System.Drawing.dll',
      [Windows.Window].Assembly.Location,[Windows.Media.Brush].Assembly.Location,[Windows.Rect].Assembly.Location,
      [Windows.Automation.AutomationElementIdentifiers].Assembly.Location)
    Add-Type -TypeDefinition ([IO.File]::ReadAllText($source)) -ReferencedAssemblies $refs
  }
  return [LeafVein.FirstRun]
}

function New-LeafWelcomeForm {
  param([string]$Action,[bool]$MeterEnabled,[ValidateSet('Workspace','Isolated')][string]$Mode='Workspace',[bool]$Dark)
  $settings=$Action -eq 'Settings'
  $section=if($settings){'启动设置'}else{'欢迎使用叶脉'}
  $verb=if($settings){'确定并保存'}else{'确定并打开'}
  $theme=@{}
  if($PSBoundParameters.ContainsKey('Dark')){$theme.Dark=$Dark}
  $form=New-LeafDialog -Section $section -Heading '选择 ChatGPT 启动方式' -Primary $verb -Width 608 @theme
  $body=$form.FindName('Body')
  $card=[Windows.Controls.Border]::new()
  $card.Style=$form.FindResource('CardStyle')
  $card.Child=[Windows.Controls.StackPanel]::new()
  [void]$body.Children.Add($card)
  $grid=[Windows.Controls.Primitives.UniformGrid]::new()
  $grid.Columns=2
  Enable-LeafRadioNavigation $grid
  $grid.Add_SizeChanged({$this.Columns=if($this.ActualWidth -lt 380){1}else{2}})
  $grid.Margin='-4,-4,-4,0'
  [void]$card.Child.Children.Add($grid)
  $detail=New-LeafText -Text '' -Margin '2,10,2,0'
  $detail.LineHeight=23
  $form.RegisterName('ModeDetail',$detail)
  [void]$card.Child.Children.Add($detail)
  $details=@{
    Workspace=@(
      '继续用你平时的 ChatGPT 账号和本机工作区。'
      '叶脉使用专用管道，不开放端口。'
      '如果 ChatGPT 正在运行，请先保存工作并从托盘退出。'
    )
    Isolated=@(
      '可能需要重新登录，原有本机工作区未必可用。'
      '叶脉会开放本机回环调试端口 127.0.0.1:9437。'
      '本机其他程序可能通过该端口读取或操作窗口。'
    )
  }
  foreach($name in 'Workspace','Isolated'){
    $option=[Windows.Controls.RadioButton]::new()
    $option.Content=if($name -eq 'Workspace'){'原版工作区（推荐）'}else{'独立窗口'}
    $option.Margin='2,0'
    $option.TabIndex=10
    $option.GroupName='LaunchMode'
    $option.Tag=$details[$name] -join [Environment]::NewLine
    [Windows.Automation.AutomationProperties]::SetHelpText($option,$option.Tag)
    $option.Add_Checked({
      $win=[Windows.Window]::GetWindow($this)
      $win.FindName('ModeDetail').Text=$this.Tag
    })
    $form.RegisterName($name,$option)
    [void]$grid.Children.Add($option)
  }
  $form.FindName($Mode).IsChecked=$true
  $safety=New-LeafText -Text '两种方式都只适合在可信电脑上使用。' -Muted -Margin '2,7,0,0'
  $form.RegisterName('Safety',$safety)
  [void]$card.Child.Children.Add($safety)

  $optional=New-LeafText -Text '可选项' -Margin '2,17,0,5'
  $optional.FontWeight='SemiBold'
  [void]$body.Children.Add($optional)
  $choices=[ordered]@{Meter='允许叶脉查询本机 Codex CLI 账号的剩余额度，在左侧显示'}
  if($Action -eq 'Open'){$choices.Shortcut='在桌面新建「ChatGPT · 叶脉」快捷方式'}
  foreach($name in $choices.Keys){
    $option=[Windows.Controls.CheckBox]::new()
    $option.TabIndex=20
    $option.Content=$choices[$name]
    $option.IsChecked=$name -eq 'Meter' -and $MeterEnabled
    $form.RegisterName($name,$option)
    [void]$body.Children.Add($option)
  }

  if($Action -eq 'Open'){
    $guide=[Windows.Controls.Border]::new()
    $guide.BorderThickness='0,1,0,0'
    $guide.SetResourceReference([Windows.Controls.Border]::BorderBrushProperty,'Line')
    $guide.Margin='0,14,0,0'
    $guide.Padding='2,12,0,0'
    $guide.Child=[Windows.Controls.StackPanel]::new()
    [void]$body.Children.Add($guide)
    $tips=[ordered]@{
      '设置'='点击对话栏右下角的双环，打开叶脉设置。'
      '唤回'='再次双击原来的叶脉入口，找回窗口。'
      '退出'='保存工作后，任务栏右下角 → 右键 ChatGPT → 退出。'
    }
    foreach($tip in $tips.Keys){
      $row=[Windows.Controls.DockPanel]::new()
      $row.Margin='0,3,0,3'
      $title=New-LeafText $tip
      $title.FontWeight='SemiBold'
      $title.Width=49
      [void]$row.Children.Add($title)
      [void]$row.Children.Add((New-LeafText -Text $tips[$tip] -Muted))
      [void]$guide.Child.Children.Add($row)
    }
  }
  $hint=$form.FindName('Footnote')
  if($settings){$hint.Text='保存后，下次启动叶脉时生效。'}else{Enable-LeafLaunchHelp $form}
  $accept=$form.FindName('Primary')
  $accept.IsDefault=$true
  if($Action -in 'Open','Settings'){
    $wizard=Get-LeafFirstRunType
    $wizard::Attach($form,$Action)
  }else{
    $accept.Add_Click({[Windows.Window]::GetWindow($this).DialogResult=$true})
  }
  [Windows.Input.FocusManager]::SetFocusedElement($form,$form.FindName($Mode))
  return $form
}

function Read-LeafWelcomeChoice($Form){
  if($Form.DialogResult -ne $true){return}
  $workspace=$Form.FindName('Workspace').IsChecked
  if($workspace -eq $Form.FindName('Isolated').IsChecked){throw '请选择一种启动方式。'}
  $shortcut=$Form.FindName('Shortcut')
  [pscustomobject]@{
    Mode=if($workspace){'Workspace'}else{'Isolated'}
    Meter=if($Form.FindName('Meter').IsChecked){'On'}else{'Off'}
    Shortcut=[bool]($shortcut -and $shortcut.IsChecked)
    Preferences=$Form.FindName('FirstRun').Selection
    OpenAfterSetup=[bool]$Form.FindName('FirstRun').OpenAfterSetup
  }
}

function Show-LeafWelcome([string]$Action,[bool]$MeterEnabled,[ValidateSet('Workspace','Isolated')][string]$Mode='Workspace'){
  $form=New-LeafWelcomeForm $Action $MeterEnabled $Mode
  [void]$form.ShowDialog()
  Read-LeafWelcomeChoice $form
}
