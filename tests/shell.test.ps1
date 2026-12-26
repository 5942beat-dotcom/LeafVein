# Run with Windows PowerShell 5.1 -STA. No ChatGPT process or profile is used.
param([string]$Scratch=[IO.Path]::GetTempPath())
$ErrorActionPreference='Stop'
$engine=Join-Path (Split-Path -Parent $PSScriptRoot) 'engine'
. (Join-Path $engine 'Windows.ps1')
. (Join-Path $engine 'Session.ps1')
$work=Join-Path ([IO.Path]::GetFullPath($Scratch)) ('LeafVein Test '+[Guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($work)
$file=Join-Path $work 'LeafVein.ShellFixture.exe'
$proc=$null
try {
  Add-Type -ReferencedAssemblies System.Drawing,System.Windows.Forms -OutputAssembly $file -OutputType WindowsApplication -TypeDefinition @'
using System;
using System.Windows.Forms;
internal class TestWindow : Form {
    protected override bool ShowWithoutActivation { get { return true; } }
    protected override CreateParams CreateParams {
        get { var cp = base.CreateParams; cp.ExStyle |= 0x80; return cp; }
    }
    protected override void WndProc(ref Message m) {
        if (m.Msg==0x8021) { RecreateHandle(); return; }
        if (m.Msg==0x8022) { Show(); return; }
        if (m.Msg==0x8023) { Application.ExitThread(); return; }
        if (m.Msg==0x10) { Hide(); return; } // fixture's own close-to-tray policy
        base.WndProc(ref m);
    }
    [STAThread] static void Main(string[] args) {
        if (args.Length == 1 && args[0] == "--wake") {
            System.Threading.Thread.Sleep(480);
            System.IO.File.WriteAllText(System.IO.Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "forwarded.ok"), "done");
            return;
        }
        var form = new TestWindow {
            StartPosition = FormStartPosition.Manual, Left = -26000, Top = -26000,
            Width = 64, Height = 64, Text = "LeafVein fixture"
        };
        var deadline = new Timer { Interval = 35000 };
        deadline.Tick += delegate { Application.ExitThread(); };
        deadline.Start();
        Application.Run(form);
    }
}
'@
  Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class FixtureWindow {
    [DllImport("user32")] public static extern bool PostMessage(IntPtr hwnd, int msg, IntPtr w, IntPtr l);
    [DllImport("user32")] public static extern bool IsWindowVisible(IntPtr hwnd);
    [StructLayout(LayoutKind.Sequential)] struct Key { public Guid guid; public int id; }
    [StructLayout(LayoutKind.Explicit,Size=24)] struct Value {
        [FieldOffset(0)]public ushort type; [FieldOffset(8)]public IntPtr data;
    }
    [ComImport,Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface Store {
        void GetCount(out int c); void GetAt(int index,out Key k); void GetValue(ref Key k,out Value v);
    }
    [DllImport("shell32")] static extern int SHGetPropertyStoreForWindow(IntPtr h,ref Guid iid,out Store store);
    [DllImport("ole32")] static extern int PropVariantClear(ref Value v);
    public static string AppId(IntPtr h) {
        Store store;
        var iid=typeof(Store).GUID;
        if(SHGetPropertyStoreForWindow(h,ref iid,out store)<0) return null;
        var key=new Key {guid=new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"),id=5};
        Value v=new Value();
        try {
            store.GetValue(ref key,out v);
            return v.type==31?Marshal.PtrToStringUni(v.data):null;
        } finally {PropVariantClear(ref v);Marshal.ReleaseComObject(store);}
    }
}
'@
  function Assert-Check($condition,$message){
    if(!$condition){throw "FAIL $message"}
    "PASS $message"
  }
  function Wait-Surface([IntPtr]$except=[IntPtr]::Zero){
    $timer=[Diagnostics.Stopwatch]::StartNew()
    do {
      $proc.Refresh()
      if($proc.MainWindowHandle -ne [IntPtr]::Zero -and $proc.MainWindowHandle -ne $except){return $proc.MainWindowHandle}
      Start-Sleep -Milliseconds 25
    } while($timer.ElapsedMilliseconds -lt 4000)
    throw 'fixture did not create an HWND'
  }
  function Send-Fixture($msg){
    if(![FixtureWindow]::PostMessage($script:h,$msg,[IntPtr]::Zero,[IntPtr]::Zero)){throw 'fixture message failed'}
  }
  $forwarded=Join-Path $work 'forwarded.ok'
  function Get-ProfileOwner {
    if($script:launches -and ![IO.File]::Exists($forwarded)){throw 'checked before activation finished'}
    if(!$proc.HasExited){return $script:owner}
  }
  function Test-DreamSkinCodexPortOwner {return $true}
  function Get-DreamSkinCdpBrowserIdentity {[pscustomobject]@{BrowserId=$script:browser}}
  function Get-DreamSkinCdpTargets {if([FixtureWindow]::IsWindowVisible($script:h)){'fixture'}}
  function Wait-DreamSkinPortAvailable {return $script:portFree}
  function Show-LeafVeinTrialWindow($target){$script:shown++}
  function Assert-LeafSingleInstance($Codex,$Expected){
    if($Expected -ne $script:owner){throw "activation must be pinned to this fixture"}
  }
  # The original window becomes visible before the forwarding process exits.
  # Only replace Store validation. The test uses the real launch/wait path.
  function Assert-DreamSkinCodexDirectLaunchTarget($Codex){
    if($Codex.Executable -cne $file){throw 'not the owned test executable'}
    if([IO.File]::Exists($forwarded)){[IO.File]::Delete($forwarded)}
    $script:launches++
    if($script:changeBrowser){$script:browser='changed'}
    Send-Fixture 0x8022
  }
  function Show-LeafQuestion {
    $script:questions++
    if($script:swap){$script:owner=[pscustomobject]@{ProcessId=$proc.Id;CreationDate=$proc.StartTime.AddDays(1)}}
    return $script:choice
  }
  function Start-Fixture {
    $script:proc=Start-Process -FilePath $file -WindowStyle Hidden -PassThru
    if(!$proc.WaitForInputIdle(5000)){throw 'Fixture failed to start'}
    $script:h=Wait-Surface
    $script:owner=[pscustomobject]@{ProcessId=$proc.Id;CreationDate=$proc.StartTime}
  }
  $codex=[pscustomobject]@{AppUserModelId='Fixture.Existing';Executable=$file}
  $port=9674
  $script:browser='first'
  $script:shown=$script:launches=$script:questions=0
  $script:portFree=$true
  $ConfirmClose=$false
  Start-Fixture
  Set-LeafTaskbarIdentity $owner
  Assert-Check ([FixtureWindow]::AppId($h) -ceq $codex.AppUserModelId) 'the missing taskbar identity was filled in'
  $codex.AppUserModelId='Fixture.Replacement'
  Set-LeafTaskbarIdentity $owner
  Assert-Check ([FixtureWindow]::AppId($h) -ceq 'Fixture.Existing') 'an explicit identity was preserved'
  Send-Fixture 0x8021
  $h=Wait-Surface $h
  Assert-Check (![LeafVein.WindowIdentity]::Apply([Diagnostics.Process]::GetCurrentProcess(),$h,'WrongOwner')) 'another process cannot claim the HWND'
  Set-LeafTaskbarIdentity $owner
  Assert-Check ([FixtureWindow]::AppId($h) -ceq $codex.AppUserModelId) 'a new main window can receive the taskbar identity'
  $null=Open-LeafWindow $owner @()
  Assert-Check ($script:shown -eq 1 -and $script:launches -eq 0) 'visible owner is reused directly'
  [void]$proc.CloseMainWindow()
  Start-Sleep -Milliseconds 200
  Assert-Check (!$proc.HasExited -and ![FixtureWindow]::IsWindowVisible($h)) 'original close-to-tray behavior is untouched'
  Assert-Check ($null -eq (Get-LeafIdentity $owner)) 'no theme attachment without a verified renderer'
  $id=Open-LeafWindow $owner @('--wake')
  Assert-Check ([IO.File]::Exists($forwarded)) 'the forwarding process exits before checking the restored owner'
  Assert-Check ($script:launches -eq 1 -and $script:shown -eq 2 -and $id.BrowserId -ceq 'first' -and $id.TargetCount -eq 1) 'native activation rechecks the same identity and renderer'
  [void]$proc.CloseMainWindow()
  Start-Sleep -Milliseconds 200
  $script:changeBrowser=$true
  $failed=$false
  try {$null=Open-LeafWindow $owner @('--wake')} catch {$failed=$true}
  Assert-Check ($failed -and $script:shown -eq 2) 'changed browser cannot inherit this activation'
  $script:choice='No'
  $cancelled=Stop-LeafWindow $owner
  Assert-Check (!$cancelled -and !$proc.HasExited -and [FixtureWindow]::IsWindowVisible($h)) 'cancel leaves the window and owner alone'
  $script:swap=$true
  $script:choice='Yes'
  $old=$owner
  $failed=$false
  try {$null=Stop-LeafWindow $old} catch {$failed=$true}
  Assert-Check ($failed -and !$proc.HasExited) 'changed lifetime is not a quit target'
  $script:swap=$false
  $script:owner=$old
  Send-Fixture 0x8023
  Assert-Check ($proc.WaitForExit(3000) -and (Stop-LeafWindow $owner)) 'native exit needs no further confirmation'
  $script:portFree=$false
  $failed=$false
  try {$null=Stop-LeafWindow $owner} catch {$failed=$true}
  Assert-Check $failed 'an occupied port must not be reported as released'
  $script:portFree=$true
  $proc.Dispose()
  Start-Fixture
  $closed=Stop-LeafWindow $owner
  Assert-Check ($closed -and $proc.HasExited -and $script:questions -eq 3) 'confirmed recovery releases only the selected fixture'
} finally {
  if($proc){
    if(!$proc.HasExited){
      if($script:h){[void][FixtureWindow]::PostMessage($script:h,0x8023,[IntPtr]::Zero,[IntPtr]::Zero)}
      if(!$proc.WaitForExit(1500) -and $proc.Path -ieq $file){$proc.Kill();[void]$proc.WaitForExit(2000)}
    }
    $proc.Dispose()
  }
  if($forwarded -and [IO.File]::Exists($forwarded)){[IO.File]::Delete($forwarded)}
  if([IO.File]::Exists($file)){[IO.File]::Delete($file)}
  [IO.Directory]::Delete($work)
}
