# Windows PowerShell entry for shortcuts. Keep Start.cmd as the visible
# diagnostic entry. Both paths run exactly the same checks and consent flow.
param(
  [ValidateSet('Open','Restore')][string]$Action='Open',
  [ValidatePattern('^[0-9]+-[0-9]+$')][string]$ExpectedOwner
)
$ErrorActionPreference='Stop'
try {
  $options=@{Action=$Action}
  if($ExpectedOwner){$options.ExpectedOwner=$ExpectedOwner}
  & (Join-Path $PSScriptRoot 'LeafVein.ps1') @options
} catch {
  $reason=$_.Exception.Message
  Add-Type -AssemblyName System.Windows.Forms
  $help=if($Action -eq 'Restore'){'请在叶脉目录中运行 Restore.cmd 查看退出详情。'}else{'如需查看详细信息，请在叶脉目录中运行 Start.cmd。'}
  $title=if($Action -eq 'Restore'){'叶脉退出未完成'}else{'叶脉启动未完成'}
  [void][Windows.Forms.MessageBox]::Show(
    ($reason+[Environment]::NewLine+[Environment]::NewLine+$help),$title,'OK','Warning')
  exit 1
}
