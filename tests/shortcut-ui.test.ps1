# Windows PowerShell 5.1 -STA. No desktop enumeration, link writes or real notices.
param([string]$Root=(Split-Path -Parent $PSScriptRoot),[switch]$HiddenHostProbe)
$ErrorActionPreference='Stop'
. (Join-Path $Root 'engine\ShortcutDialog.ps1')

function Assert-ShortcutDialog($Check,$Reason){if(!$Check){throw $Reason}}
function Get-LeafShortcutContext([switch]$Original){
  $script:refreshes++
  [pscustomobject]@{Original=$Original.IsPresent}
}
function Get-LeafLinkTarget($Context){[pscustomobject]@{Entry='C:\测试 目录\engine\Desktop.ps1'}}
$script:recoveryOffer=$null
function Invoke-LeafShortcut($Context,$Selection,[switch]$OfferStoreRecovery,[string]$ConfirmedStoreExecutable){
  if($OfferStoreRecovery -and $script:recoveryOffer){
    $script:answer=$script:recoveryAnswer
    return $script:recoveryOffer
  }
  $script:writes++
  $script:lastWrite=@{original=$Context.Original;selection=$Selection;executable=$ConfirmedStoreExecutable}
  if($script:stale){throw '入口或备份已改变。'}
  if($ConfirmedStoreExecutable){return $script:archive}
}
function Show-LeafNotice($Owner,$Heading,$Text,$Confirm,$Kind){
  if($Confirm){
    $script:notice=@{owner=$Owner;heading=$Heading;text=$Text;confirm=$Confirm;kind=$Kind}
    return $script:answer
  }
  $script:result=@{owner=$Owner;heading=$Heading;text=$Text;kind=$Kind}
  return 'OK'
}

$items=@(
  [pscustomobject]@{Action='Create';Label='桌面  /  ChatGPT · 叶脉';Path='C:\测试\ChatGPT · 叶脉.lnk'}
  [pscustomobject]@{Action='Replace';Label='桌面  /  ChatGPT';Path='C:\测试\ChatGPT.lnk'}
  [pscustomobject]@{Action='Restore';Label='开始菜单  /  Codex';Path='C:\测试\Programs\Codex.lnk'}
  [pscustomobject]@{Action='Remove';Label='桌面  /  ChatGPT · 叶脉';Path='C:\测试\ChatGPT · 叶脉.lnk'}
  [pscustomobject]@{Action='Blocked';Label='桌面  /  Codex';Path='C:\测试\Codex.lnk';Reason='此入口已被改动。'}
)
if($HiddenHostProbe){
  $context=[pscustomobject]@{Original=$false}
  $form=New-LeafShortcutDialog -Context $context -Entries $items -Dark $false
  $form.Tag.path.Text='C:\测试\'+('完整文件夹名称\'*22)+'ChatGPT.lnk'
  $form.Opacity=0
  $form.Add_ContentRendered({
    $button=$this.FindName('Primary')
    $right=$button.TranslatePoint([Windows.Point]::new($button.ActualWidth,0),$this).X
    $this.Tag.within=$right -le $this.ActualWidth -and $this.Tag.path.ActualWidth -le $this.ActualWidth
    $this.Tag.native=[LeafVein.DialogWindow]::IsWindowVisible([Windows.Interop.WindowInteropHelper]::new($this).Handle)
    $this.Tag.initialFocus=$this.FindName('Secondary').IsKeyboardFocused
    $this.Close()
  })
  [void]$form.ShowDialog()
  Assert-ShortcutDialog $form.Tag.within 'Long paths must wrap and keep the action in the window'
  Assert-ShortcutDialog ($form.Tag.native -and $form.Tag.initialFocus -and !$writes -and !$notice) 'Hidden console chooser did not show with close focused'
  'PASS native shortcut chooser'
  return
}
foreach($case in 'Create','Replace','Restore','Remove','Blocked','Stale'){
  $stale=$case -eq 'Stale'
  $target=if($stale){'Replace'}else{$case}
  $original=$case -in 'Remove','Replace'
  $context=[pscustomobject]@{Original=$original}
  $refreshes=$writes=0
  $notice=$result=$lastWrite=$null
  $form=New-LeafShortcutDialog -Context $context -Entries $items -Dark $original
  try {
    $state=$form.Tag
    $options=$form.FindName('Body').Children | Where-Object {$_ -is [Windows.Controls.StackPanel]}
    $choice=$options.Children | Where-Object {$_.Tag.Action -eq $target}
    Assert-ShortcutDialog ($state.selected -eq $items[0] -and $choice) 'Missing default or selected entry'
    Assert-ShortcutDialog ($form.FindName('Secondary').IsCancel -and !$state.apply.IsDefault) 'Enter must not modify a link'
    $choice.IsChecked=$true
    Assert-ShortcutDialog ($state.path.Text -ceq $choice.Tag.Path) 'Wrong path displayed'
    $answer='No'
    Invoke-LeafShortcutSelection $form
    Assert-ShortcutDialog (!$writes -and !$refreshes -and !$result) 'No modification before confirmation'
    if($target -eq 'Blocked'){
      Assert-ShortcutDialog (!$state.apply.IsEnabled -and $state.detail.Text -eq $choice.Tag.Reason -and !$notice) 'Blocked entry still actionable'
      continue
    }
    Assert-ShortcutDialog ($state.apply.IsEnabled -and $notice.owner -eq $form -and $notice.text.Contains($choice.Tag.Path) -and $notice.confirm -eq $state.apply.Content) 'Target missing from confirmation'
    Assert-ShortcutDialog ($notice.text.Contains('C:\测试 目录\engine\Desktop.ps1') -eq ($target -in 'Create','Replace')) 'Unexpected launch script'
    $answer='Yes'
    $state.apply.RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.Primitives.ButtonBase]::ClickEvent))
    Assert-ShortcutDialog ($writes -eq 1 -and $refreshes -eq 1 -and $lastWrite.selection -eq $choice.Tag -and $lastWrite.original -eq $original) 'Changed snapshot or original mode'
    Assert-ShortcutDialog ($result.owner -eq $form -and (($result.kind -eq 'Error') -eq $stale)) 'Incorrect completion notice'
  }finally{$form.Close()}
}
# Simulate the two confirmations without opening real notices or touching disk.
$mockRoot=Join-Path ([IO.Path]::GetTempPath()) ('LeafVein-ui-'+[Guid]::NewGuid().ToString('N'))
$recoveryItem=$items[2].PSObject.Copy()
$recoveryItem.Path=Join-Path $mockRoot 'Programs\Codex.lnk'
$recoveryOffer=[pscustomobject]@{
  Entry='shell:AppsFolder\OpenAI.Codex_2p2nqsd0c76g0!App'
  Executable=Join-Path $mockRoot 'current\app\ChatGPT.exe'
}
$archive=Join-Path $mockRoot 'shortcuts-v1\Programs-Codex.original-fixture.json'
foreach($case in 'CancelRecovery','ConfirmRecovery','StaleRecovery'){
  $stale=$case -eq 'StaleRecovery'
  $recoveryAnswer=if($case -eq 'CancelRecovery'){'No'}else{'Yes'}
  $answer='Yes'
  $refreshes=$writes=0
  $notice=$result=$lastWrite=$null
  $context=[pscustomobject]@{Original=$true}
  $form=New-LeafShortcutDialog -Context $context -Entries @($recoveryItem) -Dark $false
  try {
    Invoke-LeafShortcutSelection $form
    Assert-ShortcutDialog ($notice.owner -eq $form -and $notice.kind -eq 'Warning' -and
      $notice.confirm -ceq '改用商店入口' -and $notice.text.Contains($recoveryItem.Path) -and
      $notice.text.Contains($recoveryOffer.Entry) -and $notice.text.Contains($recoveryOffer.Executable) -and
      $notice.text.Contains('原备份')) 'Recovery requires a separate notice identifying the exact destination and retained backup'
    if($case -eq 'CancelRecovery'){
      Assert-ShortcutDialog ($refreshes -eq 1 -and !$writes -and !$result) 'Declining the second notice must leave the managed entry untouched'
      continue
    }
    Assert-ShortcutDialog ($refreshes -eq 2 -and $writes -eq 1 -and $lastWrite.original -and
      $lastWrite.selection -eq $recoveryItem -and $lastWrite.executable -ceq $recoveryOffer.Executable) 'Recovery must refresh verification and keep the original selection and approved installation'
    if($stale){
      Assert-ShortcutDialog ($result.kind -eq 'Error' -and !$result.text.Contains($archive)) 'A stale recovery must not report success'
    }else{
      Assert-ShortcutDialog ($result.kind -ne 'Error' -and $result.text.Contains($archive)) 'Successful recovery must disclose the preserved backup location'
    }
  }finally{$form.Close()}
}
'PASS shortcut actions, cancellation, blocked entry, stale slot, original mode, complete path and confirmed Store recovery'
