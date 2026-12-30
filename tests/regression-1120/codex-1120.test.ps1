# Windows PowerShell 5.1 -STA regression checks for 1120/1148 Codex revisions.
param([string]$Exe = '', [string]$Scratch = [IO.Path]::GetTempPath())
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$engine = Join-Path $root 'engine'

function Assert-Check([bool]$Ok, [string]$Message) {
  if (!$Ok) { throw "FAILED $Message" }
  Write-Output "PASS $Message"
}

# C-01: Load non-public LeafVein.Launcher via reflection (never widen visibility or invoke Main).
if ($Exe) {
  $exeFile = Get-Item -LiteralPath $Exe
  $assembly = [Reflection.Assembly]::LoadFile($exeFile.FullName)
} else {
  $launcherSource = [IO.File]::ReadAllText((Join-Path $root 'tools\Launcher.cs'), [Text.Encoding]::UTF8)
  $provider = New-Object Microsoft.CSharp.CSharpCodeProvider
  try {
    $params = New-Object System.CodeDom.Compiler.CompilerParameters
    $params.GenerateInMemory = $true
    $params.GenerateExecutable = $false
    $wpf = Join-Path ([Runtime.InteropServices.RuntimeEnvironment]::GetRuntimeDirectory()) 'WPF'
    foreach ($ref in @('System.dll','System.Core.dll','System.Drawing.dll','System.Windows.Forms.dll','System.Xaml.dll','System.Xml.dll','System.IO.Compression.dll','System.IO.Compression.FileSystem.dll',
        "$wpf\WindowsBase.dll","$wpf\PresentationCore.dll","$wpf\PresentationFramework.dll","$wpf\UIAutomationTypes.dll")) {
      [void]$params.ReferencedAssemblies.Add($ref)
    }
    # The source-only diagnostic test never calls the workspace launcher.
    # The -Exe suite below uses the full compiled Windows SDK implementation.
    $stub = 'namespace LeafVein { static class DesktopHost { internal static int Run(string local, string[] args) { throw new System.NotSupportedException(); } } }'
    $compiled = $provider.CompileAssemblyFromSource($params, @($launcherSource,$stub))
    if ($compiled.Errors.HasErrors) {
      throw ($compiled.Errors | Out-String)
    }
    $assembly = $compiled.CompiledAssembly
  } finally {
    $provider.Dispose()
  }
}
$launcherType = $assembly.GetType('LeafVein.Launcher', $true)
Assert-Check (-not $launcherType.IsPublic) 'C-01 LeafVein.Launcher remains non-public'
$isPolicy = $launcherType.GetMethod('IsScriptPolicyFailure', [Reflection.BindingFlags]'NonPublic,Static')
$diagnose = $launcherType.GetMethod('DiagnoseLaunchFailure', [Reflection.BindingFlags]'NonPublic,Static')
$decodeStderr = $launcherType.GetMethod('DecodeStderr', [Reflection.BindingFlags]'NonPublic,Static')

Assert-Check ([bool]$isPolicy.Invoke($null, [object[]]@('PSSecurityException: running scripts is disabled on this system'))) 'C-01 detects PSSecurityException'
Assert-Check ([bool]$isPolicy.Invoke($null, [object[]]@('未对文件 C:\Test\Desktop.ps1 进行数字签名。'))) 'C-01 detects unsigned script message'
# 1207: PowerShell 5.1 hard-wraps strong evidence across CRLF/LF depending on path length.
Assert-Check ([bool]$isPolicy.Invoke($null, [object[]]@("因为在此系统上禁止运`r`n行脚本。"))) 'C-01 detects CRLF-wrapped Chinese block (运/行)'
Assert-Check ([bool]$isPolicy.Invoke($null, [object[]]@("因为在此系统上禁止运行脚`r`n本。"))) 'C-01 detects CRLF-wrapped Chinese block (脚/本)'
Assert-Check ([bool]$isPolicy.Invoke($null, [object[]]@("因为在此系统上禁止运`n行脚本。"))) 'C-01 detects LF-wrapped Chinese block'
Assert-Check ([bool]$isPolicy.Invoke($null, [object[]]@("running scri`r`npts is disabled"))) 'C-01 detects mid-word CRLF-wrapped English block'
Assert-Check ([bool]$isPolicy.Invoke($null, [object[]]@("running scripts`r`nis disabled"))) 'C-01 detects between-word CRLF-wrapped English block'
Assert-Check ([bool]$isPolicy.Invoke($null, [object[]]@("running scripts`nis disabled"))) 'C-01 detects LF-wrapped English block'
Assert-Check ([bool]$isPolicy.Invoke($null, [object[]]@("is not digi`r`ntally`nsigned"))) 'C-01 detects wrapped unsigned English block'
Assert-Check ([bool]$isPolicy.Invoke($null, [object[]]@("PSSecur`r`nityException"))) 'C-01 detects wrapped PSSecurityException'
Assert-Check ([bool]$isPolicy.Invoke($null, [object[]]@("未对文件 C:\long\path\Desktop.ps1 进`r`n行数字签名。"))) 'C-01 detects wrapped unsigned Chinese block'
Assert-Check (-not [bool]$isPolicy.Invoke($null, [object[]]@("CategoryInfo : SecurityError: (:) [], ParentContainsErrorRecordException`r`nFullyQualifiedErrorId : UnauthorizedAccess"))) 'C-01 does not classify bare CategoryInfo/UnauthorizedAccess as script policy'
Assert-Check (-not [bool]$isPolicy.Invoke($null, [object[]]@('SecurityError'))) 'C-01 does not classify bare SecurityError as script policy'
Assert-Check (-not [bool]$isPolicy.Invoke($null, [object[]]@("execution`r`npolicy"))) 'C-01 does not classify wrapped bare execution policy text as script policy'
Assert-Check (-not [bool]$isPolicy.Invoke($null, [object[]]@("System.UnauthorizedAccessException: Access to the path 'C:\Test\out.txt' is denied."))) 'C-01 does not classify UnauthorizedAccessException as script policy'
Assert-Check (-not [bool]$isPolicy.Invoke($null, [object[]]@('无法读取远程文件'))) 'C-01 does not classify generic remote-file text as script policy'
Assert-Check (-not [bool]$isPolicy.Invoke($null, [object[]]@('execution policy note'))) 'C-01 does not classify bare execution policy text as script policy'

$policyMsg = [string]$diagnose.Invoke($null, [object[]]@(1, 'PSSecurityException: running scripts is disabled on this system', 'C:\Test\LeafVein'))
Assert-Check (!$policyMsg.Contains('解除锁定') -and $policyMsg.Contains('请勿降低系统安全策略') -and $policyMsg.Contains('设备管理员')) 'C-01 policy block diagnosis provides safe recovery steps'
$accessMsg = [string]$diagnose.Invoke($null, [object[]]@(5, "System.UnauthorizedAccessException: Access to the path 'C:\Test\out.txt' is denied.", 'C:\Test\LeafVein'))
Assert-Check ($accessMsg.Contains('退出码 5') -and $accessMsg.Contains('UnauthorizedAccessException') -and !$accessMsg.Contains('执行策略')) 'C-01 file access denial is not mislabeled as execution policy block'
$genericMsg = [string]$diagnose.Invoke($null, [object[]]@(7, 'Runtime failure sample', 'C:\Test\LeafVein'))
Assert-Check ($genericMsg.Contains('退出码 7') -and $genericMsg.Contains('Runtime failure sample') -and !$genericMsg.Contains('执行策略')) 'C-01 generic error is not mislabeled as execution policy block'

Assert-Check ($policyMsg.Contains('Get-ExecutionPolicy -List')) 'C-01 confirmed policy failure suggests a read-only check'
foreach($text in @('', 'UnauthorizedAccessException: file access denied','Other error')) {
  $uncertain = [string]$diagnose.Invoke($null,[object[]]@(1,$text,'fixture'))
  Assert-Check ($uncertain.Contains('退出码 1') -and $uncertain.Contains('Start.cmd') -and
    $uncertain.Contains('若提示') -and !$uncertain.Contains('Windows 阻止了')) 'C-01 exit 1 alone does not establish a script policy block'
}
foreach($encoding in @([Text.Encoding]::Unicode,[Text.Encoding]::BigEndianUnicode)){
  $bytes=$encoding.GetBytes("无法加载 Desktop.ps1，因为在此系统上禁止运"+[Environment]::NewLine+"行脚本。")
  foreach($bom in @($true,$false)){
    $arg=New-Object 'object[]' 1
    $arg[0]=if($bom){[byte[]]($encoding.GetPreamble()+$bytes)}else{$bytes}
    $arg[0]=[byte[]]$arg[0]
    $decoded=[string]$decodeStderr.Invoke($null,$arg)
    Assert-Check ([bool]$isPolicy.Invoke($null,[object[]]@($decoded))) "C-01 UTF-16 policy diagnostic $($encoding.WebName) BOM=$bom"
  }
}

# Verify stderr decoding handles UTF-8 BOM and native OEM code page bytes.
$utf8Bom = [byte[]]::new(3 + [Text.Encoding]::UTF8.GetByteCount('PSSecurityException'))
$utf8Bom[0] = 0xEF; $utf8Bom[1] = 0xBB; $utf8Bom[2] = 0xBF
[Array]::Copy([Text.Encoding]::UTF8.GetBytes('PSSecurityException'), 0, $utf8Bom, 3, $utf8Bom.Length - 3)
$argBom = New-Object 'object[]' 1; $argBom[0] = $utf8Bom.PSObject.BaseObject
Assert-Check (([string]$decodeStderr.Invoke($null, $argBom)) -ceq 'PSSecurityException') 'C-01 DecodeStderr strips UTF-8 BOM'
$oemPage = [Globalization.CultureInfo]::CurrentCulture.TextInfo.OEMCodePage
if ($oemPage -eq 936) {
  $cp936 = [Text.Encoding]::GetEncoding(936).GetBytes('无法加载文件 Desktop.ps1，因为在此系统上禁止运行脚本。')
  $argOem = New-Object 'object[]' 1; $argOem[0] = $cp936.PSObject.BaseObject
  $decodedOem = [string]$decodeStderr.Invoke($null, $argOem)
  Assert-Check ($decodedOem.Contains('禁止运行脚本') -and [bool]$isPolicy.Invoke($null, [object[]]@($decodedOem))) 'C-01 DecodeStderr handles CP936 PowerShell 5.1 stderr'
  $cp936Wrapped = [Text.Encoding]::GetEncoding(936).GetBytes("无法加载文件 Desktop.ps1，因为在此系统上禁止运`r`n行脚本。`r`n    + CategoryInfo : SecurityError: (:) []，ParentContainsErrorRecordException`r`n    + FullyQualifiedErrorId : UnauthorizedAccess")
  $argOemWrapped = New-Object 'object[]' 1; $argOemWrapped[0] = $cp936Wrapped.PSObject.BaseObject
  $decodedWrapped = [string]$decodeStderr.Invoke($null, $argOemWrapped)
  $wrappedDiag = [string]$diagnose.Invoke($null, [object[]]@(1, $decodedWrapped, 'C:\Test\LeafVein'))
  Assert-Check ([bool]$isPolicy.Invoke($null, [object[]]@($decodedWrapped)) -and $wrappedDiag.Contains('请勿降低系统安全策略')) 'C-01 DecodeStderr + IsScriptPolicyFailure handles wrapped CP936 stderr'
}

# C-01: Traditional Chinese Windows PowerShell diagnostics, including non-native Big5.
$twCases = @(
  @{ Name = 'short'; Text = '已停用指令碼執行'; Policy = $true }
  @{ Name = 'CRLF'; Text = "因為這個系統上已停用指令`r`n碼執行，所以無法載入 C:\Test\Desktop.ps1 檔案。`r`n    + FullyQualifiedErrorId : UnauthorizedAccess"; Policy = $true }
  @{ Name = 'LF'; Text = "已停用指令碼執`n行"; Policy = $true }
  @{ Name = 'access denied'; Text = "無法載入檔案 C:\Test\Desktop.ps1，因為拒絕存取。`r`n    + CategoryInfo : SecurityError: (:) [], ParentContainsErrorRecordException`r`n    + FullyQualifiedErrorId : UnauthorizedAccess"; Policy = $false }
  @{ Name = 'script error'; Text = 'Desktop.ps1 : 指令碼執行失敗，找不到指定的檔案。'; Policy = $false }
  @{ Name = 'unrelated setting'; Text = '已停用指令碼偵錯。'; Policy = $false }
)
$twEncodings = @([Text.Encoding]::UTF8, [Text.Encoding]::Unicode, [Text.Encoding]::BigEndianUnicode, [Text.Encoding]::GetEncoding(950))
foreach ($sample in $twCases) {
  $direct = [bool]$isPolicy.Invoke($null, [object[]]@($sample.Text))
  Assert-Check ($direct -eq $sample.Policy) "C-01 Traditional Chinese $($sample.Name) classification"
  foreach ($encoding in $twEncodings) {
    $preamble = $encoding.GetPreamble()
    foreach ($bom in @($false, $true)) {
      if ($bom -and !$preamble.Length) { continue }
      $bytes = $encoding.GetBytes($sample.Text)
      if ($bom) { $bytes = [byte[]]($preamble + $bytes) }
      $arg = New-Object 'object[]' 1
      $arg[0] = $bytes
      $decoded = [string]$decodeStderr.Invoke($null, $arg)
      $detected = [bool]$isPolicy.Invoke($null, [object[]]@($decoded))
      $diag = [string]$diagnose.Invoke($null, [object[]]@(1, $decoded, 'C:\Test\LeafVein'))
      $label = "C-01 Traditional Chinese $($sample.Name) $($encoding.WebName) BOM=$bom"
      if ($sample.Policy -or $bom -or $encoding.CodePage -eq 65001 -or ($encoding.CodePage -eq 950 -and $oemPage -eq 950)) {
        Assert-Check ($decoded -ceq $sample.Text) "$label preserves diagnostic text"
      }
      if ($sample.Policy) {
        Assert-Check ($detected -and $diag.Contains('Windows 阻止了') -and $diag.Contains('退出码 1') -and $diag.Contains('请勿降低系统安全策略')) "$label confirms script policy block"
      } else {
        Assert-Check (!$detected -and $diag.Contains('退出码 1') -and $diag.Contains('若提示') -and !$diag.Contains('Windows 阻止了')) "$label stays on the ordinary exit 1 path"
      }
    }
  }
}

# C-04: Shortcut cross-directory upgrade guidance preserves original link and backup.
. (Join-Path $engine 'Windows.ps1')
. (Join-Path $engine 'Shortcuts.ps1')
$temp = Join-Path ([IO.Path]::GetFullPath($Scratch)) ('LeafVein-1120-' + [Guid]::NewGuid().ToString('N'))
try {
  $oldDir = Join-Path $temp 'old-pack'
  $newDir = Join-Path $temp 'new-pack'
  $desk = Join-Path $temp 'Desktop'
  $startup = Join-Path $temp 'Startup'
  $store = Join-Path $temp 'shortcuts-v1'
  foreach ($d in @($oldDir, $newDir, $desk, $startup)) { [void][IO.Directory]::CreateDirectory($d) }
  $oldStart = Join-Path $oldDir 'Start.cmd'
  $newStart = Join-Path $newDir 'Start.cmd'
  [IO.File]::WriteAllText($oldStart, '@echo off')
  [IO.File]::WriteAllText($newStart, '@echo off')
  $fakeExe = Join-Path $temp 'ChatGPT.exe'
  [IO.File]::WriteAllText($fakeExe, 'fixture')
  $oldCtx = [pscustomobject]@{Desktop=$desk; Programs=$temp; Startup=$startup; Store=$store; Launcher=$oldStart; Executable=$fakeExe}
  $create = Get-LeafShortcut $oldCtx 'Desktop-LeafVein'
  Invoke-LeafShortcut $oldCtx $create
  $linkBefore = Get-LeafLinkDigest (Read-LeafLinkFile $create.Path)
  $backupBefore = Get-LeafLinkDigest (Read-LeafLinkFile $create.Record 2097152)
  $newCtx = [pscustomobject]@{Desktop=$desk; Programs=$temp; Startup=$startup; Store=$store; Launcher=$newStart; Executable=$fakeExe}
  $blocked = Get-LeafShortcut $newCtx 'Desktop-LeafVein'
  Assert-Check ($blocked.Action -eq 'Blocked') 'C-04 cross-directory shortcut stays blocked'
  Assert-Check ($blocked.Reason.Contains('Shortcut.cmd') -and $blocked.Reason.Contains($oldDir)) 'C-04 reason points back to original directory and Shortcut.cmd'
  Assert-Check ((Get-LeafLinkDigest (Read-LeafLinkFile $create.Path)) -ceq $linkBefore) 'C-04 existing shortcut bytes untouched'
  Assert-Check ((Get-LeafLinkDigest (Read-LeafLinkFile $create.Record 2097152)) -ceq $backupBefore) 'C-04 existing backup bytes untouched'
} finally {
  if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp -Recurse -Force }
}

# C-05: the port disclosure follows the current radio selection. Quota
# remains optional in both modes and never enables a debugging port.
. (Join-Path $engine 'Welcome.ps1')
foreach ($mode in @('Open', 'Settings')) {
  foreach ($selection in @('Workspace','Isolated')) {
    $form = New-LeafWelcomeForm $mode $false $selection
    try {
      $form.ShowInTaskbar = $false
      $form.Add_ContentRendered({
        $this.Tag = $this.FindName($selection).IsKeyboardFocused
        if($mode -eq 'Open'){
          $this.FindName('Primary').RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.Primitives.ButtonBase]::ClickEvent))
        }
        $this.FindName('Primary').RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.Primitives.ButtonBase]::ClickEvent))
      })
      $null = $form.ShowDialog()
      $detail=$form.FindName('ModeDetail').Text
      $meter=$form.FindName('Meter')
      $label="C-05 $mode $selection"
      Assert-Check ($meter -and !$meter.IsChecked -and $meter.Content.Contains('剩余额度') -and
        !$meter.Content.Contains('9437') -and !$detail.Contains('额度')) "$label keeps quota separate and optional"
      Assert-Check ($detail.Contains('127.0.0.1:9437') -eq ($selection -eq 'Isolated')) "$label shows the port only for the isolated mode"
      Assert-Check ($detail.Contains('不开放端口') -eq ($selection -eq 'Workspace')) "$label explains the selected transport"
      foreach ($name in 'Workspace','Isolated','ModeDetail','Meter','Secondary','Primary'){
        $c=$form.FindName($name)
        $pos=$c.TranslatePoint([Windows.Point]::new(0,0),$form)
        Assert-Check ($pos.X -ge 0 -and $pos.X+$c.ActualWidth -le $form.ActualWidth+1 -and $c.ActualHeight -gt 0) "$label within horizontal bounds $name"
      }
      Assert-Check ($form.Tag -eq $true) "$label focuses the selected mode"
      Assert-Check ((Read-LeafWelcomeChoice $form).Mode -ceq $selection) "$label confirms the chosen mode"
    } finally {
      $form.Close()
    }
  }
}
Write-Output 'All Codex 1120/1148 PowerShell checks passed.'
