# Run with Windows PowerShell 5.1 -STA. No ChatGPT process or profile is used.
param([string]$Scratch=[IO.Path]::GetTempPath())
$ErrorActionPreference='Stop'
$engine=Join-Path (Split-Path -Parent $PSScriptRoot) 'engine'
. (Join-Path $engine 'Session.ps1')
$work=Join-Path ([IO.Path]::GetFullPath($Scratch)) ('LeafVein Test '+[Guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($work)
$file=Join-Path $work 'LeafVein.ShellFixture.exe'
$proc=$null
$signal=$null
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
        base.WndProc(ref m);
    }
    [STAThread] static void Main() {
        var form = new TestWindow {
            StartPosition = FormStartPosition.Manual, Left = -26000, Top = -26000,
            Width = 64, Height = 64, Text = "LeafVein fixture"
        };
        var deadline = new Timer { Interval = 35000 };
        deadline.Tick += delegate { form.Close(); };
        deadline.Start();
        Application.Run(form);
    }
}
'@
  $tests=@'
namespace LeafVein {
    public static class ShellChecks {
        [StructLayout(LayoutKind.Sequential)] struct Identifier {
            public int size; public IntPtr hwnd; public int id; public Guid guid;
        }
        [DllImport("shell32")] static extern int Shell_NotifyIconGetRect(ref Identifier item, out System.Drawing.Rectangle rect);
        [DllImport("user32")] static extern bool IsWindowVisible(IntPtr window);
        [DllImport("user32")] static extern bool PostMessage(IntPtr window, int message, IntPtr w, IntPtr l);
        static IntPtr testHandle;
        const string AppId = "LeafVein.Test.Shell";
        static bool HasIdentity(IntPtr h, string id) {
            // Only the disposable fixture. Removal succeeds iff the expected
            // property is present, then leaves the same value for cleanup.
            return WindowIdentity.Change(h, id, true) && WindowIdentity.Change(h, id, false);
        }
        static bool Registered() {
            var entry = new Identifier { size = Marshal.SizeOf(typeof(Identifier)), hwnd = testHandle, id = ShellHost.TrayId };
            System.Drawing.Rectangle r;
            return Shell_NotifyIconGetRect(ref entry, out r) >= 0;
        }
        static void Check(string what, Func<bool> test) {
            var elapsed = Stopwatch.StartNew();
            do {
                Application.DoEvents();
                if (test()) { Console.WriteLine("PASS " + what); return; }
                Thread.Sleep(20);
            } while (elapsed.ElapsedMilliseconds < 4000);
            throw new Exception("FAILED " + what);
        }
        static IntPtr Surface(Process p) { p.Refresh(); return p.MainWindowHandle; }
        public static void Run(Process owner, string exe, EventWaitHandle signal, Action wake, Func<bool> completed) {
            Check("fixture has a main HWND", delegate { return Surface(owner) != IntPtr.Zero; });
            IntPtr h = Surface(owner);
            int opens = 0, exits = 0;
            Action reopen = delegate { opens++; };
            Action quit = delegate { exits++; };
            using (var host = new ShellHost(owner, exe, AppId, reopen, quit)) {
                host.Start(signal);
                testHandle = host.Handle;
                Check("Windows registered the notification icon", Registered);
                Check("app identity applied to trial window", delegate { return HasIdentity(h, AppId); });
                host.Choose(2);
                Check("hide preserves the window", delegate { return !IsWindowVisible(h) && !owner.HasExited; });
                // NIN_SELECT from the tray. A second click must never hide the window again.
                PostMessage(host.Handle, 0x8001, IntPtr.Zero, (IntPtr)0x400);
                PostMessage(host.Handle, 0x8001, IntPtr.Zero, (IntPtr)0x400);
                Check("mouse activation reuses original window", delegate { return IsWindowVisible(h) && Surface(owner) == h; });
                host.Choose(2);
                Check("hidden before desktop reopen", delegate { return !IsWindowVisible(h); });
                wake();
                Check("desktop activation signals original helper", delegate { return completed() && IsWindowVisible(h) && Surface(owner) == h; });
                host.Choose(2);
                Check("hidden before keyboard reopen", delegate { return !IsWindowVisible(h); });
                PostMessage(host.Handle, 0x8001, IntPtr.Zero, (IntPtr)0x401);
                Check("keyboard activation works", delegate { return IsWindowVisible(h) && opens == 0; });
                host.Choose(3);
                Check("quit invokes only the confirmation path", delegate { return exits == 1 && !owner.HasExited; });
                PostMessage(h, 0x8021, IntPtr.Zero, IntPtr.Zero);
                Check("new HWND gets the original app identity", delegate {
                    IntPtr next = Surface(owner);
                    return next != h && next != IntPtr.Zero && HasIdentity(next, AppId);
                });
                h = Surface(owner);
                host.Choose(2);
                Check("hidden before detaching", delegate { return !IsWindowVisible(h); });
            }
            Check("detaching returns hidden window and original identity", delegate {
                return IsWindowVisible(h) && WindowIdentity.Change(h, "Fixture.Other", false);
            });
            Check("tray icon removed on detach", delegate { return !Registered(); });
            using (var host = new ShellHost(owner, exe, AppId, reopen, quit)) {
                host.Start(signal);
                testHandle = host.Handle;
                Check("preserves existing app identity", delegate { return HasIdentity(h, "Fixture.Other"); });
                WindowIdentity.Change(h, "Fixture.Other", true);
                PostMessage(h, 0x10, IntPtr.Zero, IntPtr.Zero);
                Check("fixture closes", delegate { return owner.HasExited; });
                host.Choose(3);
                Check("stale menu ignores requests", delegate { return exits == 1; });
            }
            Check("notification removed after owner exit", delegate { return !Registered(); });
        }
    }
}
'@
  $source=[IO.File]::ReadAllText((Join-Path $engine 'Shell.cs'))
  Add-Type -TypeDefinition ($source+[Environment]::NewLine+$tests) -ReferencedAssemblies System.Drawing,System.Windows.Forms
  $proc=Start-Process -FilePath $file -WindowStyle Hidden -PassThru
  if(!$proc.WaitForInputIdle(5000)){throw 'Fixture failed to start'}
  $name='Local\LeafVein-Tray-v1-'+(Get-LeafOwnerKey $proc)
  $first=$false
  $signal=[Threading.EventWaitHandle]::new($false,[Threading.EventResetMode]::AutoReset,$name,[ref]$first)
  if(!$first -or !(Test-LeafTray $proc)){throw 'Missing live helper'}
  $again=$true
  $second=[Threading.EventWaitHandle]::new($false,[Threading.EventResetMode]::AutoReset,$name,[ref]$again)
  $second.Dispose()
  if($again){throw 'Duplicate helper was not blocked'}
  'PASS one helper per process lifetime'
  # Dispatch the real launcher wait on its own thread. The tray needs the
  # current thread to handle the wake message while the launcher waits.
  $loop=[PowerShell]::Create()
  try {
    [void]$loop.AddScript({
      param($folder,$id)
      $ErrorActionPreference='Stop'
      . (Join-Path $folder 'Session.ps1')
      $p=Get-Process -Id $id
      try {Show-LeafTrayWindow $p; $p.MainWindowHandle.ToInt64()} finally {$p.Dispose()}
    }).AddArgument($engine).AddArgument($proc.Id)
    $wake=[Action]{$script:result=$loop.BeginInvoke()}
    $done=[Func[bool]]{$script:result.IsCompleted}
    [LeafVein.ShellChecks]::Run($proc,"$PSHOME\powershell.exe",$signal,$wake,$done)
    $seen=$loop.EndInvoke($script:result)
    if($loop.HadErrors -or !$seen[0]){throw 'Launcher did not observe a restored window'}
    'PASS restored HWND is visible to the desktop launcher'
  } finally {$loop.Dispose()}
} finally {
  if($signal){$signal.Dispose()}
  if($proc){
    if(!$proc.HasExited){[void]$proc.CloseMainWindow();[void]$proc.WaitForExit(5000)}
    $proc.Dispose()
  }
  if([IO.File]::Exists($file)){[IO.File]::Delete($file)}
  [IO.Directory]::Delete($work)
}
