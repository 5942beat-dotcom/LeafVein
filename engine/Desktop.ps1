# Windows PowerShell entry for shortcuts. Keep Start.cmd as the visible
# diagnostic entry. Both paths run exactly the same checks and consent flow.
$ErrorActionPreference='Stop'
try {
  & (Join-Path $PSScriptRoot 'LeafVein.ps1') -Action Open
} catch {
  $reason=$_.Exception.Message
  Add-Type -AssemblyName System.Windows.Forms
  $help='如需查看详细信息，请在叶脉目录中运行 Start.cmd。'
  [void][Windows.Forms.MessageBox]::Show(
    ($reason+[Environment]::NewLine+[Environment]::NewLine+$help),'叶脉启动未完成','OK','Warning')
  exit 1
}
