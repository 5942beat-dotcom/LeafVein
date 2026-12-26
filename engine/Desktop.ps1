# Quiet EXE/shortcut entry and visible ZIP entry share the same checks.
param(
  [ValidateSet('Open','Restore','Original','Settings')][string]$Action='Open',
  [ValidatePattern('^[0-9]+-[0-9]+$')][string]$ExpectedOwner
)
$ErrorActionPreference='Stop'
try {
  $options=@{Action=$Action}
  if($ExpectedOwner){$options.ExpectedOwner=$ExpectedOwner}
  & (Join-Path $PSScriptRoot 'LeafVein.ps1') @options
} catch {
  $reason=$_.Exception.Message
  # The visible terminal keeps its diagnostic even if a package component
  # needed to draw the notice is itself missing or Windows blocks a script.
  [Console]::Error.WriteLine($reason)
  . (Join-Path $PSScriptRoot 'Rhine.ps1')
  $heading=switch($Action){
    'Restore' {'叶脉退出未完成'}
    'Settings' {'未能保存启动设置'}
    default {'叶脉启动未完成'}
  }
  $help=if($reason -match '实例|另一个入口|托盘'){
    '找不到托盘图标？点任务栏右下角的 ∧，右键 ChatGPT，选择「退出」。等任务结束并保存工作后再操作。'
  }elseif($reason -match '商店|Microsoft Store'){
    '可在 Microsoft Store 搜索 ChatGPT，确认安装的是支持 Codex 的版本。'
  }elseif($Action -eq 'Restore'){
    '可在叶脉文件夹中用 Restore.cmd 查看退出详情。'
  }elseif($Action -eq 'Original'){
    '仍可单独使用原版 ChatGPT。'
  }else{
    '如果使用 ZIP，请右键压缩包选择「全部解压」，保留完整文件夹。'
  }
  [void](Show-LeafNotice -Heading $heading -Text ($reason+[Environment]::NewLine+[Environment]::NewLine+$help) -Kind Error)
  exit 2 # Already displayed. The EXE must not prompt a second time.
}
