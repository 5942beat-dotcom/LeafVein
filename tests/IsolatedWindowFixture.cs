// Windows PowerShell harness compiles this with IsolatedEntry.cs and the
// marker-only copy of WorkspaceProcesses.cs. No production peer or shell.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32.SafeHandles;

namespace LeafCore {
    internal enum OwnerState { Absent, Ours }
    internal enum OpenAction { Start, Wake }
    internal static class SessionRules {
        internal static OpenAction Open(OwnerState owner, bool allowed) {
            if (!allowed) throw new InvalidOperationException();
            return owner == OwnerState.Absent ? OpenAction.Start : OpenAction.Wake;
        }
    }
}

namespace LeafVein {
    static class Launcher {
        internal static void CheckPath(string path) {
            string root = IsolatedWindowFixture.Root + "\\";
            if (!Path.GetFullPath(path).StartsWith(root, StringComparison.OrdinalIgnoreCase))
                throw new IOException("Outside fixture root");
            // Stop StartTray before Process.Start, even if a tray file appears.
            if (String.Equals(path, Path.Combine(root, @"engine\LeafVein.Tray.exe"), StringComparison.OrdinalIgnoreCase))
                throw new NotSupportedException("No tray in the fixture");
            for (string p = path; p != null && p.Length >= root.Length; p = Path.GetDirectoryName(p)) {
                if ((File.Exists(p) || Directory.Exists(p)) && (File.GetAttributes(p) & FileAttributes.ReparsePoint) != 0)
                    throw new IOException("Unexpected reparse point");
            }
        }
    }

    static class WorkspaceStore {
        internal static string Resolve() { return IsolatedWindowFixture.Marker; }
        internal static bool IsClientImage(string expected, string actual) {
            return String.Equals(expected, Resolve(), StringComparison.OrdinalIgnoreCase) &&
                String.Equals(actual, Resolve(), StringComparison.OrdinalIgnoreCase);
        }
    }

    static class DesktopHost {
        internal static string Usage(string client, bool consent) {
            if (client != WorkspaceStore.Resolve() || consent) throw new InvalidOperationException();
            return null;
        }
        internal static bool Confirm(string title, string body, string yes, string no) {
            throw new NotSupportedException("No forced exit");
        }
    }

    static class WindowIdentity {
        internal static void Apply(Process app, IntPtr handle, string id) {
            throw new NotSupportedException("No shell identity");
        }
    }

    static class WorkspaceTheme {
        internal sealed class ThemeFile {
            internal readonly string Target;
            internal byte[] Data;
            internal ThemeFile(string path) {
                Launcher.CheckPath(path);
                if (path != IsolatedWindowFixture.Record) throw new IOException("Unexpected state target");
                Target = path;
            }
        }
        internal static void Prepare(string package, string home) {
            if (package != IsolatedWindowFixture.Root || home != IsolatedWindowFixture.Home)
                throw new InvalidOperationException();
            Directory.CreateDirectory(Path.Combine(home, "active"));
        }
        internal static void PublishAll(ThemeFile[] files) {
            if (files.Length != 1) throw new InvalidOperationException();
            var file = files[0];
            using (var output = new FileStream(file.Target, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                output.Write(file.Data, 0, file.Data.Length);
        }
    }

    sealed class WorkspaceEntry {
        internal static int Clients, Nodes;
        internal string Client { get { return WorkspaceStore.Resolve(); } }
        internal string Runtime { get { return Path.Combine(IsolatedWindowFixture.Root, @"runtime\node.exe"); } }
        internal static string Quote(string text) {
            if (String.IsNullOrWhiteSpace(text) || text.IndexOf('"') >= 0 || text.EndsWith("\\"))
                throw new IOException("Invalid fixture argument");
            return "\"" + text + "\"";
        }
        internal static void CleanEnvironment(ProcessStartInfo info) {
            if (info.UseShellExecute) throw new InvalidOperationException();
            if (info.FileName == IsolatedWindowFixture.Marker) {
                if (++Clients != 1 || File.Exists(IsolatedWindowFixture.FileInCase("hidden")))
                    throw new InvalidOperationException("Repeated marker launch");
            } else if (info.FileName == Path.Combine(IsolatedWindowFixture.Root, @"runtime\node.exe")) {
                ++Nodes;
            } else throw new InvalidOperationException("Unexpected executable");
            info.CreateNoWindow = true;
            info.WorkingDirectory = IsolatedWindowFixture.Local;
            info.EnvironmentVariables.Clear();
            string windows = Path.GetDirectoryName(Environment.SystemDirectory);
            info.EnvironmentVariables["SystemRoot"] = windows;
            info.EnvironmentVariables["WINDIR"] = windows;
            foreach (string key in new[] { "LOCALAPPDATA", "APPDATA", "USERPROFILE", "HOME", "TEMP", "TMP" })
                info.EnvironmentVariables[key] = IsolatedWindowFixture.Local;
        }
        internal ProcessStartInfo NodeInfo(string args) {
            string bootstrap = Path.Combine(IsolatedWindowFixture.Root, @"engine\scripts\watch-bootstrap.cjs");
            if (args != Quote(bootstrap) + " " + IsolatedWindowFixture.Id + " --cold-opening" &&
                !args.StartsWith(Quote(IsolatedWindowFixture.Script) + " --verify ", StringComparison.Ordinal))
                throw new InvalidOperationException("Unexpected Node entry");
            var info = new ProcessStartInfo(Runtime, args) {
                UseShellExecute = false, RedirectStandardInput = true,
                RedirectStandardOutput = true, RedirectStandardError = true
            };
            CleanEnvironment(info);
            info.WorkingDirectory = Path.GetDirectoryName(IsolatedWindowFixture.Script);
            return info;
        }
        internal void CheckTheme() {
            if (!Directory.Exists(Path.Combine(IsolatedWindowFixture.Home, "active")) ||
                !File.Exists(IsolatedWindowFixture.Script)) throw new IOException("Missing fixture payload");
        }
    }

    // The marker publishes its own PID only after its window is visible.
    // No TCP tables, listening sockets, HTTP requests or client discovery.
    static class IsolatedPeer {
        internal static bool Occupied;
        internal static bool Free() {
            return !Occupied && !File.Exists(IsolatedWindowFixture.FileInCase("marker.ready"));
        }
        internal static string Identify(int pid, bool hidden) {
            if (Occupied || pid <= 0 || Free()) return null;
            return File.ReadAllText(IsolatedWindowFixture.FileInCase("marker.ready")) == pid.ToString()
                ? IsolatedWindowFixture.Id : null;
        }
    }

    internal static class IsolatedWindowFixture {
        static readonly string Image = typeof(IsolatedWindowFixture).Assembly.Location;
        internal static readonly string Root = Path.GetDirectoryName(Path.GetDirectoryName(Image));
        internal static readonly string Id = Path.GetFileName(Root);
        internal static readonly string Marker = Path.Combine(Root, "app", Id + ".exe");
        internal static readonly string Local = Environment.GetEnvironmentVariable("LOCALAPPDATA");
        internal static readonly string Home = Path.Combine(Local, "LeafVein");
        internal static readonly string Record = Path.Combine(Home, "running.json");
        internal static readonly string Script = Path.Combine(Root, @"engine\scripts\injector.mjs");
        static readonly string Profile = Path.Combine(Home, "profile");
        static readonly JavaScriptSerializer Json = new JavaScriptSerializer();
        internal static string FileInCase(string name) { return Path.Combine(Local, name); }
        static bool Has(string name) { return File.Exists(FileInCase(name)); }
        static void Signal(string name) { File.WriteAllText(FileInCase(name), Id); }
        static void Check(bool ok, string label) {
            if (!ok) throw new Exception("FAIL " + label);
            Console.WriteLine("PASS " + label);
        }
        static void Wait(Func<bool> ready, int milliseconds, string label) {
            var timer = Stopwatch.StartNew();
            while (!ready()) {
                if (timer.ElapsedMilliseconds >= milliseconds) throw new TimeoutException(label);
                Thread.Sleep(40);
            }
        }

        [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
        [DllImport("user32.dll")] static extern IntPtr GetThreadDesktop(uint thread);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        static extern bool GetUserObjectInformation(IntPtr handle, int index, StringBuilder value, int size, out int needed);
        [DllImport("user32.dll")] static extern bool IsIconic(IntPtr handle);
        [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr handle);
        [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr handle,int command);
        [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr handle,StringBuilder text,int size);
        static string ClassName(IntPtr handle) {
            var b = new StringBuilder(256); GetClassName(handle,b,b.Capacity); return handle.ToString()+" "+b;
        }
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr handle, out int pid);
        static bool MarkerWindow(Process app, IntPtr window, bool visible) {
            int owner;
            return !app.HasExited && window != IntPtr.Zero &&
                GetWindowThreadProcessId(window, out owner) != 0 && owner == app.Id &&
                IsWindowVisible(window) == visible && !IsIconic(window);
        }
        static void RequireTestDesktop() {
            var name = new StringBuilder(256);
            int needed;
            IntPtr desktop = GetThreadDesktop(GetCurrentThreadId());
            if (desktop == IntPtr.Zero || !GetUserObjectInformation(desktop, 2, name, name.Capacity * 2, out needed) ||
                name.Length == 0 || Regex.IsMatch(name.ToString(), @"\A(?:Default|Winlogon|Disconnect|Screen-saver)\z",
                    RegexOptions.IgnoreCase | RegexOptions.CultureInvariant))
                throw new InvalidOperationException("A private test desktop is required");
        }

        // An unnamed job counts only this probe and its descendants. No kill
        // flags. It also covers failures before running.json has been written.
        [StructLayout(LayoutKind.Sequential)]
        struct Accounting {
            public long UserTime, KernelTime, PeriodUserTime, PeriodKernelTime;
            public uint PageFaults, TotalProcesses, ActiveProcesses, TerminatedProcesses;
        }
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern SafeFileHandle CreateJobObject(IntPtr security, string name);
        [DllImport("kernel32.dll", SetLastError = true)]
        static extern bool AssignProcessToJobObject(SafeFileHandle job, IntPtr process);
        [DllImport("kernel32.dll", SetLastError = true)]
        static extern bool QueryInformationJobObject(SafeFileHandle job, int kind, out Accounting info, int length, IntPtr returned);
        static bool Drained(SafeFileHandle job) {
            Accounting info;
            if (!QueryInformationJobObject(job, 1, out info, Marshal.SizeOf(typeof(Accounting)), IntPtr.Zero))
                throw new Win32Exception(Marshal.GetLastWin32Error());
            return info.ActiveProcesses == 1;
        }

        static int RunMarker(string[] args) {
            if (args.Length != 3 || args[0] != "--remote-debugging-address=127.0.0.1" ||
                args[1] != "--remote-debugging-port=9437" || args[2] != "--user-data-dir=" + Profile)
                throw new InvalidOperationException("Unexpected marker arguments");
            Application.SetUnhandledExceptionMode(UnhandledExceptionMode.ThrowException);
            var lifetime = Stopwatch.StartNew();
            using (var window = new Form { Text = Id, FormBorderStyle = FormBorderStyle.Sizable,
                Width = 300, Height = 140, MinimizeBox = true })
            using (var timer = new System.Windows.Forms.Timer { Interval = 50 }) {
                // Model the client's own close-to-tray policy and an unsaved edit.
                // There is no shell tray icon, account or persistent draft store.
                var draft = new TextBox { Dock = DockStyle.Top };
                window.Controls.Add(draft);
                string draftAtClose = null;
                bool hideOnClose = false;
                window.FormClosing += delegate(object sender, FormClosingEventArgs e) {
                    if (!hideOnClose || e.CloseReason != CloseReason.UserClosing) return;
                    draftAtClose = draft.Text;
                    e.Cancel = true;
                    window.Hide();
                };
                window.Shown += delegate {
                    draft.Text = Guid.NewGuid().ToString("N");
                    using (var self = Process.GetCurrentProcess())
                        File.WriteAllText(FileInCase("marker.tmp"), self.Id.ToString());
                    File.WriteAllText(FileInCase("shown"), ClassName(window.Handle));
                    File.Move(FileInCase("marker.tmp"), FileInCase("marker.ready"));
                };
                timer.Tick += delegate {
                    if (Has("stop") || lifetime.ElapsedMilliseconds >= 90000) { window.Close(); return; }
                    if (Has("minimize")) {
                        File.Delete(FileInCase("minimize"));
                        ShowWindow(window.Handle, 6);
                        File.WriteAllText(FileInCase("minimized"), window.Handle+" "+IsIconic(window.Handle)+" "+window.WindowState);
                    }
                    if (Has("close-to-tray")) {
                        File.Delete(FileInCase("close-to-tray"));
                        if (!window.IsHandleCreated || !IsWindowVisible(window.Handle) ||
                            IsIconic(window.Handle) || !draft.IsHandleCreated)
                            throw new InvalidOperationException("Expected a visible marker with a live draft");
                        // Framework Form.Close sends WM_CLOSE synchronously to this
                        // form's own HWND. Stop and lifetime expiry still close normally.
                        hideOnClose = true;
                        try { window.Close(); }
                        finally { hideOnClose = false; }
                        if (String.IsNullOrEmpty(draftAtClose) || !window.IsHandleCreated || IsWindowVisible(window.Handle))
                            throw new InvalidOperationException("WM_CLOSE did not preserve and hide the marker");
                        Signal("hidden");
                    }
                    if (draftAtClose != null && Has("show-request")) window.Show();
                    if (draftAtClose != null && window.IsHandleCreated &&
                        IsWindowVisible(window.Handle) && !IsIconic(window.Handle)) {
                        if (!draft.IsHandleCreated || draft.Text != draftAtClose)
                            throw new InvalidOperationException("Unsaved marker draft lost on wake");
                        draftAtClose = null;
                        Signal("draft-intact");
                    }
                };
                timer.Start();
                Application.Run(window);
            }
            return Has("stop") ? 0 : 2;
        }

        static IsolatedEntry Entry() { return new IsolatedEntry(Root, Home, new WorkspaceEntry()); }
        static void Open(string expected) {
            var host = Entry();
            string actual = host.Open(false, null);
            bool blocked = Path.GetFileName(Local) == "login case";
            Check(actual == expected && host.TrayUnavailable && !host.MeterEnabled && host.LogUnavailable == blocked,
                "open returned " + expected + " with expected log status and no tray");
        }
        static void Reject(bool occupied, string label) {
            int clients = WorkspaceEntry.Clients, nodes = WorkspaceEntry.Nodes;
            string before = File.Exists(Record) ? File.ReadAllText(Record) : null;
            bool rejected = false;
            IsolatedPeer.Occupied = occupied;
            try { Entry().Open(false, null); }
            catch (Exception ex) {
                bool expected = occupied ? ex is IOException : ex is InvalidDataException;
                if (!expected || !ex.Message.Contains("LV-I-OWNER")) throw;
                rejected = true;
            } finally { IsolatedPeer.Occupied = false; }
            string after = File.Exists(Record) ? File.ReadAllText(Record) : null;
            Check(rejected && before == after && clients == WorkspaceEntry.Clients && nodes == WorkspaceEntry.Nodes, label);
        }
        // Only the marker-scoped copy compiled by the harness calls this delegate.
        internal static Func<bool, string, string> ReadCommand = (app, line) => line;
        static void WithCommands(Func<bool, string, string> read, Action exercise) {
            var saved = ReadCommand;
            ReadCommand = read;
            try { exercise(); }
            finally { ReadCommand = saved; }
        }
        static void CheckWatcherReads(int expected, Func<int, string, string> inject, Action exercise, string label) {
            int reads = 0;
            WithCommands((app, line) => app ? line : inject(++reads, line), exercise);
            Check(reads == expected, label);
        }
        static void CheckOriginalOwnerRetry(int appId) {
            // The probe really is the marker's parent. Supply the original workspace
            // argv pair while retaining both live images, PIDs and creation times.
            using (var parent = Process.GetCurrentProcess()) {
                string launch = Id.Substring(3);
                string rootCommand = WorkspaceEntry.Quote(Marker) + " --remote-debugging-pipe";
                string ownerCommand = WorkspaceEntry.Quote(Image) + " " + WorkspaceEntry.Quote(Script) +
                    " " + WorkspaceEntry.Quote(Marker) + " " + launch;
                int roots = 0, helpers = 0;
                WithCommands(delegate(bool app, string line) {
                    if (app) { ++roots; return rootCommand; }
                    return ++helpers == 1 ? "" : ownerCommand;
                }, () => WorkspaceProcesses.VerifyOwner(Marker, Image, Script, launch, appId, parent.Id, false, false));
                Check(roots == 2 && helpers == 2, "missing original watcher command reread both rows together");
            }
        }
        static void Exercise() {
            bool login = Path.GetFileName(Local) == "login case";
            Check(WorkspaceProcesses.FindIsolated(Marker, Profile) == 0 && !File.Exists(Record), "empty isolated fixture");
            Reject(true, "occupied peer refused before any launch");
            Check(!Has("marker.ready") && !Has("watcher.pid") && !Directory.Exists(Home), "no side effects on occupied peer");
            if (login) {
                Signal("pending");
                Directory.CreateDirectory(Home);
                string output = Path.Combine(Home, "skin.log"), errors = Path.Combine(Home, "error.log");
                File.WriteAllText(output, "previous output");
                File.WriteAllText(errors, "previous errors");
                using (File.Open(errors, FileMode.Open, FileAccess.Read, FileShare.Read)) Open("pending");
                Check(File.ReadAllText(output) == "previous output" && File.ReadAllText(errors) == "previous errors",
                    "locked second log left both prior logs unchanged");
            } else {
                // Before publication, after publication and after view verification,
                // plus one fresh snapshot for the omitted pre-publication command.
                CheckWatcherReads(4, (n, line) => n == 1 ? null : line, () => Open("active"),
                    "cold attach recovered the first missing watcher command before publishing running.json");
            }
            Wait(delegate { return Has("watcher.ready"); }, 6000, "watcher did not announce itself");
            string original = File.ReadAllText(Record);
            var state = Json.Deserialize<Dictionary<string, object>>(original);
            int appId = WorkspaceProcesses.FindIsolated(Marker, Profile);
            int watcherId = (int)state["injectorPid"];
            string stamp = (string)state["injectorStartedAt"];
            string runtime = new WorkspaceEntry().Runtime;
            Check(appId > 0 && appId != watcherId && appId.ToString() == File.ReadAllText(FileInCase("marker.ready")) &&
                watcherId > 0 && watcherId.ToString() == File.ReadAllText(FileInCase("watcher.pid")), "only the marker and its watcher");
            Check((int)state["port"] == 9437 && (string)state["browserId"] == Id && (string)state["profilePath"] == Profile &&
                (string)state["nodePath"] == runtime && (string)state["injectorPath"] == Script &&
                Object.Equals(state["meter"], false) && Object.Equals(state["logStatus"], login ? "EBUSY" : "OK") &&
                File.Exists(Path.Combine(Home, "skin.log")) && File.Exists(Path.Combine(Home, "error.log")),
                "real bootstrap logs and persisted isolated state");
            Check(WorkspaceProcesses.MatchesWatcher(runtime, Script, Path.Combine(Home, "active"), Id, watcherId, stamp),
                "watcher command, path and creation time");
            using (var app = Process.GetProcessById(appId))
            using (var watcher = Process.GetProcessById(watcherId)) {
                WorkspaceProcesses.VerifyIsolated(Marker, Profile, app);
                Check(app.Handle != IntPtr.Zero && watcher.Handle != IntPtr.Zero &&
                    watcher.StartTime.ToUniversalTime().ToString("o") == stamp, "pinned synthetic process handles");
                IntPtr window = WorkspaceProcesses.WindowOf(app);
                Check(ClassName(window) == File.ReadAllText(FileInCase("shown")), "selected the actual work window");
                int owner;
                Check(window != IntPtr.Zero && GetWindowThreadProcessId(window, out owner) != 0 && owner == appId,
                    "visible marker window belongs to the verified process");
                Signal("minimize");
                Wait(delegate { return Has("minimized"); }, 5000, "marker did not handle minimize");
                app.Refresh();
                Console.WriteLine("Fixture classes " + ClassName(window) + " / " + ClassName(app.MainWindowHandle));
                Wait(delegate { return IsIconic(window); }, 5000, "marker did not minimize");
                if (!login) {
                    CheckOriginalOwnerRetry(appId);
                    CheckWatcherReads(9, (n, line) => " \t",
                        () => Reject(false, "persistent blank watcher command refused without changing state"),
                        "persistent watcher omission exhausted exactly nine snapshots");
                    CheckWatcherReads(1, (n, line) => line + " --extra",
                        () => Reject(false, "unexpected watcher argument refused without changing state"),
                        "nonblank invalid watcher command was not retried");
                    CheckWatcherReads(1, (n, line) => null,
                        () => Check(!WorkspaceProcesses.MatchesWatcher(runtime, Script, Path.Combine(Home, "active"),
                            Id, appId, app.StartTime.ToUniversalTime().ToString("o")),
                            "blank command could not disguise the marker as a watcher"),
                        "wrong live image refused without retry");
                    File.WriteAllText(Record, "{");
                    Reject(false, "malformed record refused without launching or overwriting");
                    state["browserId"] = Id + "-other";
                    File.WriteAllText(Record, Json.Serialize(state));
                    Reject(false, "foreign browser identity refused");
                    state["browserId"] = Id;
                    // Keep the real synthetic PID. Never probe an invented or unrelated PID.
                    state["injectorStartedAt"] = watcher.StartTime.ToUniversalTime().AddTicks(1).ToString("o");
                    File.WriteAllText(Record, Json.Serialize(state));
                    Reject(false, "wrong watcher creation tick refused");
                    File.Delete(Record);
                    Reject(false, "missing record refused for a live marker");
                    Check(IsIconic(window) && !app.HasExited && !watcher.HasExited, "refusals left the original window untouched");
                    File.WriteAllText(Record, original);
                }
                if (login) Open("waiting");
                else {
                    // Wake checks ownership before restoring the window and after verification.
                    CheckWatcherReads(3, (n, line) => n == 1 ? null : line, () => Open("reused"),
                        "wake recovered the first missing watcher command with one fresh snapshot");
                }
                Wait(delegate { return !IsIconic(window); }, 5000, "verified wake did not restore the window");
                if (login) {
                    File.Delete(FileInCase("pending"));
                    Open("reused");
                }
                app.Refresh();
                Check(!app.HasExited && !watcher.HasExited && WorkspaceProcesses.WindowOf(app) == window &&
                    WorkspaceProcesses.FindIsolated(Marker, Profile) == appId && File.ReadAllText(Record) == original &&
                    WorkspaceProcesses.MatchesWatcher(runtime, Script, Path.Combine(Home, "active"), Id, watcherId, stamp),
                    "same window, watcher and running.json after wake");
                Check(WorkspaceEntry.Clients == 1 && WorkspaceEntry.Nodes == (login ? 4 : 3) &&
                    File.ReadAllText(FileInCase("verified")) == (login ? "pending\npending\nactive\n" : "active\nactive\n"),
                    "one client, one bootstrap and the expected fresh verification reports");
                var inspection = Entry();
                Check(Entry().Inspect(false,false)=="owned" && inspection.Inspect(true,false)=="active" &&
                    inspection.LogStatus == (string)state["logStatus"] && inspection.LogUnavailable == login,
                    "Check verifies the mounted isolated window without launching a client");
                if (login) {
                    state["logStatus"] = "PRIVATE_PATH";
                    File.WriteAllText(Record, Json.Serialize(state));
                    Check(inspection.Inspect(true,false)=="active" && inspection.LogStatus=="UNAVAILABLE",
                        "unrecognized log status does not enter the check notice");
                    state.Remove("logStatus");
                    File.WriteAllText(Record, Json.Serialize(state));
                    Check(inspection.Inspect(true,false)=="active" && !inspection.LogUnavailable,
                        "a legacy record without logStatus does not invent a reason");
                    File.WriteAllText(Record, original);
                }
                Check(WorkspaceEntry.Clients==1 && !app.HasExited && !watcher.HasExited && File.ReadAllText(Record)==original,
                    "Check preserved ownership and the original instance");
                WorkspaceProcesses.VerifyIsolated(Marker, Profile, app);
                Check(MarkerWindow(app, window, true) && WorkspaceProcesses.WindowOf(app) == window,
                    "original work window visible before close-to-tray");
                int nodesBeforeClose = WorkspaceEntry.Nodes;
                string reportsBeforeClose = File.ReadAllText(FileInCase("verified"));
                Signal("close-to-tray");
                Wait(delegate { return Has("hidden"); }, 5000, "marker did not handle WM_CLOSE");
                Check(MarkerWindow(app, window, false) && !watcher.HasExited &&
                    WorkspaceProcesses.FindIsolated(Marker, Profile) == appId && File.ReadAllText(Record) == original,
                    "WM_CLOSE hid the original HWND without exiting or changing ownership");
                CheckWatcherReads(1, (n, line) => line + " --extra",
                    () => Reject(false, "invalid watcher refused while the original window was hidden"),
                    "hidden wake rejected an invalid watcher without retry");
                Check(MarkerWindow(app, window, false) && !Has("draft-intact") && !watcher.HasExited &&
                    WorkspaceEntry.Clients == 1 && File.ReadAllText(Record) == original,
                    "refused wake left the original marker hidden and untouched");

                // Reopening via the same link must work in a fresh launcher process.
                var start = new ProcessStartInfo(Path.Combine(Root, @"app\LeafVein.lnk")) {
                    UseShellExecute = true, WorkingDirectory = Path.GetDirectoryName(Image),
                    WindowStyle = ProcessWindowStyle.Hidden
                };
                using (var launch = Process.Start(start)) {
                    Check(launch != null && launch.WaitForExit(28000) && launch.ExitCode == 0,
                        "original shortcut reused the isolated window without creating a new client");
                }
                Wait(delegate { return MarkerWindow(app, window, true) && Has("draft-intact"); },
                    5000, "verified wake did not restore the original HWND and unsaved draft");
                app.Refresh();
                WorkspaceProcesses.VerifyIsolated(Marker, Profile, app);
                Check(MarkerWindow(app, window, true) && WorkspaceProcesses.WindowOf(app) == window &&
                    WorkspaceProcesses.FindIsolated(Marker, Profile) == appId && !watcher.HasExited &&
                    WorkspaceProcesses.MatchesWatcher(runtime, Script, Path.Combine(Home, "active"), Id, watcherId, stamp) &&
                    File.ReadAllText(Record) == original,
                    "close-to-tray wake preserved HWND, PID, draft, watcher and running.json");
                Check(WorkspaceEntry.Clients == 1 && WorkspaceEntry.Nodes == nodesBeforeClose &&
                    File.ReadAllText(FileInCase("verified")) == reportsBeforeClose + "active\n",
                    "close-to-tray wake ran one fresh verification without another client or bootstrap");
                Signal("stop");
                Check(app.WaitForExit(6000) && watcher.WaitForExit(6000) && app.ExitCode == 0 && watcher.ExitCode == 0,
                    "marker and watcher exited cooperatively");
            }
        }

        [STAThread] static int Main(string[] args) {
            try {
                if (!Regex.IsMatch(Id, @"\ALVI[0-9a-f]{32}\z") ||
                    (Local != Path.Combine(Root, "active case") && Local != Path.Combine(Root, "login case")) ||
                    File.ReadAllText(Path.Combine(Root, "fixture.id")) != Id)
                    throw new InvalidOperationException("Invalid fixture boundary");
                if (String.Equals(Image, Marker, StringComparison.OrdinalIgnoreCase)) {
                    RequireTestDesktop();
                    return RunMarker(args);
                }
                if (!String.Equals(Image, Path.Combine(Root, @"app\Probe.exe"), StringComparison.OrdinalIgnoreCase))
                    throw new InvalidOperationException("Unexpected fixture entry");
                if (args.Length == 0) {
                    RequireTestDesktop();
                    if (!Has("hidden")) throw new InvalidOperationException("Expected a hidden fixture");
                    Open("reused");
                    Check(WorkspaceEntry.Clients == 0 && WorkspaceEntry.Nodes == 1, "only verified existing window");
                    return 0;
                }
                if (args.Length != 1 || args[0] != "exercise") throw new InvalidOperationException("Unexpected action");
                using (var job = CreateJobObject(IntPtr.Zero, null))
                using (var self = Process.GetCurrentProcess()) {
                    bool joined = false;
                    try {
                        RequireTestDesktop();
                        if (job.IsInvalid || !AssignProcessToJobObject(job, self.Handle))
                            throw new Win32Exception(Marshal.GetLastWin32Error());
                        joined = true;
                        Exercise();
                    } finally {
                        if (joined) {
                            if (!Has("stop")) Signal("stop");
                            Wait(delegate { return Drained(job); }, 12000, "synthetic descendants remained");
                        }
                        Signal("drained");
                    }
                }
                return 0;
            } catch (Exception error) {
                Console.Error.WriteLine(error);
                return 1;
            }
        }
    }
}
