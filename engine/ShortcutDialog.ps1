[CmdletBinding(SupportsShouldProcess=$true)]
param([switch]$Inspect,[switch]$Original)
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
if($WhatIfPreference){[void]$PSCmdlet.ShouldProcess('LeafVein','打开快捷方式设置'); return}
. (Join-Path $PSScriptRoot 'Shortcuts.ps1')

if($Inspect){
  . (Join-Path $PSScriptRoot 'Windows.ps1')
  $items=@(Get-LeafShortcuts (Get-LeafShortcutContext -Original:$Original))
  $counts=[ordered]@{}
  foreach($action in 'Create','Replace','Restore','Remove','Blocked'){
    $counts[$action]=@($items | Where-Object {$_.Action -eq $action}).Count
  }
  $counts | ConvertTo-Json -Compress
  return
}

. (Join-Path $PSScriptRoot 'Rhine.ps1')

function Select-LeafShortcutEntry($State,$Item){
  $State.selected=$Item
  $State.apply.Content=$State.actions[$Item.Action]
  $State.apply.IsEnabled=$Item.Action -in 'Create','Replace','Restore','Remove'
  $State.path.Text=if($Item.Path){$Item.Path}else{'无法确认快捷方式的位置。'}
  $State.detail.Text=switch($Item.Action){
    'Create'  {"在桌面新建「ChatGPT · 叶脉」，保留原来的入口。新入口会$($State.destination)。"}
    'Replace' {"先备份所选快捷方式。替换后，这个入口会$($State.destination)。可在这里还原，还原前请保留叶脉目录。"}
    'Restore' {'用备份还原这个快捷方式。如果备份指向旧版 ChatGPT.exe，改用当前商店入口前会另行确认。'}
    'Remove'  {'只移除叶脉创建的这个桌面快捷方式，保留应用和个人设置。'}
    default   {$Item.Reason}
  }
}

function Invoke-LeafShortcutSelection($Form){
  $state=$Form.Tag
  $item=$state.selected
  if(!$item -or $item.Action -notin 'Create','Replace','Restore','Remove'){return}
  try {
    $verb=$state.actions[$item.Action]
    $lines=@($state.detail.Text,'','快捷方式位置',$item.Path)
    if($item.Action -in 'Create','Replace'){
      $entry=(Get-LeafLinkTarget $state.context).Entry
      $label=if([IO.Path]::GetExtension($entry) -eq '.exe'){'启动程序'}else{'启动脚本'}
      $lines+=@('',$label,$entry)
    }
    $answer=Show-LeafNotice -Owner $Form -Heading "确认$verb？" -Text ($lines -join [Environment]::NewLine) -Confirm $verb -Kind Warning
    if($answer -cne 'Yes'){return}
    # Re-read the fixed slot and verify its path and digests after confirmation.
    $original=Test-LeafOriginalContext $state.context
    $context=Get-LeafShortcutContext -Original:$original
    $offer=Invoke-LeafShortcut $context $item -OfferStoreRecovery:($item.Action -ceq 'Restore')
    $message="$($item.Label)  ·  $verb"
    if($item.Action -ceq 'Restore' -and $offer){
      $lines=@(
        '备份中的快捷方式指向旧版 ChatGPT.exe，无法按原样还原。'
        '确认后将改用已核验的商店应用标识打开 ChatGPT，保留原备份，并结束当前目录对这个入口的管理。'
        '','快捷方式位置',$item.Path
        '','商店应用标识',$offer.Entry
        '','当前已核验的程序',$offer.Executable
      )
      $answer=Show-LeafNotice -Owner $Form -Heading '改用当前商店入口？' -Text ($lines -join [Environment]::NewLine) -Confirm '改用商店入口' -Kind Warning
      if($answer -cne 'Yes'){return}
      # Refresh the signed installation and the original selection after the
      # second consent. A different installation requires a new confirmation.
      $context=Get-LeafShortcutContext -Original:$original
      $archive=Invoke-LeafShortcut $context $item -ConfirmedStoreExecutable $offer.Executable
      $message=@("$($item.Label)  ·  已恢复商店入口",'','原备份保留在',$archive) -join [Environment]::NewLine
    }
    [void](Show-LeafNotice -Owner $Form -Heading '快捷方式已更新' -Text $message)
  } catch {
    [void](Show-LeafNotice -Owner $Form -Heading '未能更新快捷方式' -Text $_.Exception.Message -Kind Error)
  }
  $Form.Close()
}

function New-LeafShortcutDialog($Context,$Entries,[bool]$Dark){
  if(!$Entries){throw '没有可管理的快捷方式。'}
  $theme=@{}
  if($PSBoundParameters.ContainsKey('Dark')){$theme.Dark=$Dark}
  $form=New-LeafDialog @theme -Section '快捷方式' -Heading '从哪里打开叶脉？' -Primary '继续' -Secondary '关闭' -Width 560
  Enable-LeafLaunchHelp $form
  $body=$form.FindName('Body')
  $state=@{
    context=$Context
    destination=if(Test-LeafOriginalContext $Context){'打开带主题的原版 ChatGPT'}else{'按叶脉的启动设置打开 ChatGPT'}
    actions=@{Create='新建桌面入口'; Replace='替换此入口'; Restore='还原此入口'; Remove='移除此入口'; Blocked='受保护'}
    apply=$form.FindName('Primary')
    detail=New-LeafText -Text ''
    path=New-LeafText -Text '' -Muted -Margin '0,3,0,0'
  }
  $form.Tag=$state
  [void]$body.Children.Add((New-LeafText -Text '确认后只改动所选入口。商店应用、任务栏和登录启动项保持原样。' -Muted))
  $options=[Windows.Controls.StackPanel]::new()
  $options.Margin='0,12,0,14'
  Enable-LeafRadioNavigation $options
  [void]$body.Children.Add($options)
  foreach($item in $Entries){
    $button=[Windows.Controls.RadioButton]::new()
    $button.Content="$($item.Label)   ·   $($state.actions[$item.Action])"
    $button.Margin='0,3,0,3'
    $button.TabIndex=10
    $button.Tag=$item
    $button.Add_Checked({
      $ui=[Windows.Window]::GetWindow($this).Tag
      Select-LeafShortcutEntry $ui $this.Tag
      [Windows.Automation.AutomationProperties]::SetHelpText($this,($ui.detail.Text+[Environment]::NewLine+$ui.path.Text))
    })
    [void]$options.Children.Add($button)
  }
  $card=[Windows.Controls.Border]::new()
  $card.Style=$form.FindResource('CardStyle')
  $card.Child=[Windows.Controls.StackPanel]::new()
  [void]$card.Child.Children.Add($state.detail)
  [void]$card.Child.Children.Add((New-LeafText -Text '快捷方式位置' -Margin '0,12,0,0'))
  [void]$card.Child.Children.Add($state.path)
  [void]$body.Children.Add($card)
  $options.Children[0].IsChecked=$true
  $state.apply.IsDefault=$false
  $state.apply.Add_Click({Invoke-LeafShortcutSelection ([Windows.Window]::GetWindow($this))})
  $form
}

# Importing the UI for an offline preview must not enumerate real shortcuts.
if($MyInvocation.InvocationName -eq '.'){return}
try {
  $context=Get-LeafShortcutContext -Original:$Original
  $entries=@(Get-LeafShortcuts $context | Sort-Object {
    switch($_.Action){'Restore'{1} 'Remove'{2} 'Create'{3} 'Replace'{4} default{5}}
  })
  $form=New-LeafShortcutDialog -Context $context -Entries $entries
  [void]$form.ShowDialog()
} catch {
  [void](Show-LeafNotice -Heading '无法打开快捷方式设置' -Text $_.Exception.Message -Kind Error)
  exit 1
}
