[CmdletBinding(SupportsShouldProcess=$true)]
param([switch]$Inspect)
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
if($WhatIfPreference){[void]$PSCmdlet.ShouldProcess('LeafVein','打开快捷方式设置'); return}
. (Join-Path $PSScriptRoot 'Windows.ps1')
. (Join-Path $PSScriptRoot 'Shortcuts.ps1')

if($Inspect){
  $items=@(Get-LeafShortcuts (Get-LeafShortcutContext))
  $counts=[ordered]@{}
  foreach($action in 'Create','Replace','Restore','Remove','Blocked'){
    $counts[$action]=@($items | Where-Object {$_.Action -eq $action}).Count
  }
  $counts | ConvertTo-Json -Compress
  return
}

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[Windows.Forms.Application]::EnableVisualStyles()
$form=[Windows.Forms.Form]::new()
$form.SuspendLayout()
$form.Text='LeafVein  ·  快捷方式'
$form.FormBorderStyle='FixedDialog'
$form.MaximizeBox=$false
$form.MinimizeBox=$false
$form.StartPosition='CenterScreen'
$form.Font=[Drawing.Font]::new('Microsoft YaHei UI',9)
$form.BackColor=[Drawing.Color]::FromArgb(250,250,247)
$form.ClientSize=[Drawing.Size]::new(536,338)
$form.AutoScaleDimensions=[Drawing.SizeF]::new(96,96)
$form.AutoScaleMode='Dpi'

function New-LeafLabel($Text,$X,$Y,$Width,$Height){
  $label=[Windows.Forms.Label]::new()
  $label.UseMnemonic=$false
  $label.Text=$Text
  $label.SetBounds($X,$Y,$Width,$Height)
  $label.ForeColor=[Drawing.Color]::FromArgb(56,65,59)
  $form.Controls.Add($label)
  $label
}

try {
  $context=Get-LeafShortcutContext
  $entries=@(Get-LeafShortcuts $context | Sort-Object {
    switch($_.Action){'Restore'{1} 'Remove'{2} 'Create'{3} 'Replace'{4} default{5}}
  })
  $heading=New-LeafLabel '从哪里打开叶脉？' 24 19 480 34
  $heading.Font=[Drawing.Font]::new('Microsoft YaHei UI',14,[Drawing.FontStyle]::Bold)
  [void](New-LeafLabel '确认后只改动所选入口。商店应用、任务栏和登录启动项保持原样。' 26 59 486 36)
  $picker=[Windows.Forms.ComboBox]::new()
  $picker.DropDownStyle='DropDownList'
  $picker.SetBounds(26,99,484,30)
  $form.Controls.Add($picker)
  $actions=@{
    Create='新建独立入口'; Replace='替换此入口'; Restore='还原快捷方式'; Remove='移除独立入口'; Blocked='受保护'
  }
  foreach($item in $entries){[void]$picker.Items.Add("$($item.Label)     ·     $($actions[$item.Action])")}
  $detail=New-LeafLabel '' 26 145 484 44
  [void](New-LeafLabel '快捷方式位置' 26 192 484 20)
  $path=New-LeafLabel '' 26 212 484 52
  $path.AutoEllipsis=$true
  $path.ForeColor=[Drawing.Color]::FromArgb(94,108,97)
  $cancel=[Windows.Forms.Button]::new()
  $cancel.Text='关闭'
  $cancel.DialogResult='Cancel'
  $cancel.SetBounds(268,278,88,36)
  $form.Controls.Add($cancel)
  $form.CancelButton=$cancel
  $apply=[Windows.Forms.Button]::new()
  $apply.SetBounds(368,278,142,36)
  $apply.FlatStyle='Flat'
  $apply.FlatAppearance.BorderSize=0
  $apply.ForeColor=[Drawing.Color]::White
  $apply.BackColor=[Drawing.Color]::FromArgb(48,91,67)
  $form.Controls.Add($apply)
  $picker.Add_SelectedIndexChanged({
    $current=$entries[$picker.SelectedIndex]
    $apply.Text=$actions[$current.Action]
    $apply.Enabled=$current.Action -ne 'Blocked'
    $path.Text=$current.Path
    $detail.Text=switch($current.Action){
      'Create'  {
        if($entries.Action -contains 'Replace'){
          '另建桌面入口，保留原来的快捷方式。'+[Environment]::NewLine+'如果想替换现有入口，请在上方列表中选择。'
        } else {
          '没有可替换的 ChatGPT 或 Codex 快捷方式。'+[Environment]::NewLine+'可在桌面新建「ChatGPT · 叶脉」，原入口照常使用。'
        }
      }
      'Replace' {'先备份原快捷方式，再让它打开叶脉独立主题窗口。'+[Environment]::NewLine+'以后可在这里还原。还原前请保留当前叶脉目录。'}
      'Restore' {'这个入口由叶脉管理。确认后会写回替换前的快捷方式。'}
      'Remove'  {'只移除由叶脉创建且未经改动的独立桌面快捷方式。'}
      default   {$current.Reason}
    }
  })
  $picker.SelectedIndex=0
  $apply.Add_Click({
    $choice=$entries[$picker.SelectedIndex]
    if($choice.Action -eq 'Blocked'){return}
    $lines=@($detail.Text,'',$choice.Path)
    if($choice.Action -in 'Create','Replace'){$lines+=@('','将打开',(Get-LeafLinkTarget $context).Entry)}
    if([Windows.Forms.MessageBox]::Show($form,($lines -join [Environment]::NewLine),
       "确认$($apply.Text)？",'YesNo','Question','Button2') -ne 'Yes'){return}
    try {
      Invoke-LeafShortcut (Get-LeafShortcutContext) $choice
      [void][Windows.Forms.MessageBox]::Show($form,"$($choice.Label)  ·  已完成",'LeafVein','OK','Information')
    } catch {
      [void][Windows.Forms.MessageBox]::Show($form,$_.Exception.Message,'叶脉未能完成操作','OK','Warning')
    }
    $form.Close()
  })
  $form.Add_Shown({
    if(!(Show-LeafDialogWindow $this)){$this.Close();return}
    $this.Activate()
  })
  $form.ResumeLayout($true)
  [void]$form.ShowDialog()
} catch {
  [void][Windows.Forms.MessageBox]::Show($_.Exception.Message,'无法打开叶脉快捷方式设置','OK','Error')
  exit 1
} finally {$form.Dispose()}
