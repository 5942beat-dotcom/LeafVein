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
  if($_.Exception -is [Management.Automation.MethodInvocationException]){
    $reason=$_.Exception.GetBaseException().Message
  }
  # The visible terminal keeps its diagnostic even if a package component
  # needed to draw the notice is itself missing or Windows blocks a script.
  [Console]::Error.WriteLine($reason)
  . (Join-Path $PSScriptRoot 'Rhine.ps1')
  $heading=switch($Action){
    'Restore' {'叶脉退出未完成'}
    'Settings' {'未能保存启动设置'}
    default {'叶脉启动未完成'}
  }
  $help=if($reason -match 'LV-W-(SPAWN (EPERM|EACCES)|ALIAS)|应用执行别名'){
    '请先确认开始菜单中的 ChatGPT 能打开。可检查 Windows 的「应用执行别名」中是否启用了 chatgpt-desktop.exe。请勿修改 WindowsApps 权限。'
  }elseif($reason -like '叶脉直接启动 ChatGPT 时权限不足*'){
    '请先从开始菜单使用原版 ChatGPT。请勿修改 WindowsApps 权限或关闭安全防护。反馈时只需提供 errors.log 中 LV-W-SPAWN 开头的短码。'
  }elseif($reason -match 'LV-W-EXIT|LV-W-WATCH|LV-W-INIT'){
    '请先确认原版 ChatGPT 能正常打开。保存工作并等任务结束后，从 ChatGPT 托盘选择「退出」，再启动叶脉。'
  }elseif($reason -match 'LV-W-|未确认原版工作区|原窗口未确认'){
    '请保留当前窗口和任务，完成登录后再用同一份叶脉打开。反馈时只需提供 LV-W- 诊断码。'
  }elseif($reason -match '^(工作区助手提前退出|工作区连接失败|工作区连接已结束|没有收到本次工作区请求的确认|工作区状态文件异常)'){
    '请先确认原版 ChatGPT 能正常打开。保存工作并等任务结束后，从 ChatGPT 托盘选择「退出」，再启动叶脉。'
  }elseif($reason -match '实例|另一个入口|托盘'){
    '找不到托盘图标？点任务栏右下角的 ∧，右键 ChatGPT，选择「退出」。等任务结束并保存工作后再操作。'
  }elseif($reason -match '^商店版 ChatGPT .*验证失败|^文件的嵌入式 Authenticode 签名验证失败'){
    '请先从开始菜单打开原版 ChatGPT。反馈时只需提供失败步骤和版本号。请勿修改 WindowsApps 权限或关闭安全防护。'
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
