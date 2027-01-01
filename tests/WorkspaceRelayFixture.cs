// Offline fixture. Use a unique inert window in a private test desktop.
// The Store and renderer are doubles. The node digest, WMI ownership,
// process image, session, launch token, receipt and file paths stay real.
using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32.SafeHandles;
namespace LeafVein {
    static class DesktopHost {
        internal static int Run(string local,string[] args) {throw new NotSupportedException();}
    }
    static class WorkspaceStore {
        internal const string Client=@"Q:\WindowsApps\OpenAI.Codex_0.0.0.0_x64__2p2nqsd0c76g0\app\ChatGPT.exe";
        internal static string Resolve() { return Client; }
        internal static bool IsClientImage(string expected,string actual) {
            return expected==Client && actual==Probe.Marker;
        }
        internal static void VerifySignature(string path) {
            if (path!=Path.Combine(Probe.Root,@"runtime\node.exe")) throw new Exception("unexpected binary");
        }
        internal static string UsageCli(string client, bool consent, Action<string> check, Action denied) {
            if (client!=Client || consent) throw new InvalidOperationException("unexpected quota query");
            return null;
        }
        internal static bool AccessDenied(Exception error) {
            throw new InvalidOperationException("unexpected quota verification",error);
        }
    }
    class WorkspaceAlias : IDisposable {
        internal static WorkspaceAlias Preferred(string exe) {
            if (exe!=WorkspaceStore.Client) throw new Exception("wrong registered image");
            return Probe.Has("alias")?new WorkspaceAlias(exe):null;
        }
        public WorkspaceAlias(string path) {
            if(!Probe.Has("alias") || path!=WorkspaceStore.Client) throw new Exception("unexpected alias retry");
        }
        public string FileName { get { throw new Exception("no transient allowed"); } }
        internal static bool HasIdentity(Process app,string path) {
            if (path!=WorkspaceStore.Client || app.MainModule.FileName!=Probe.Marker) throw new Exception();
            if (Probe.Has("lateLog") || (Probe.Has("activeLog") && Probe.Active())) Probe.Block("errors.log");
            if (Probe.Has("lateStatus")) Probe.Block("status.json");
            Probe.OnStatusCheck();
            return Probe.Has("alias") && !Probe.Has("noIdentity");
        }
        public void Dispose() {}
    }
    static class WorkspaceTheme {
        internal static void Prepare(string package,string home) {throw new Exception();}
    }
    class Probe {
        internal static readonly string Root=AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
        internal static readonly string Marker=Path.Combine(Root,Path.GetFileName(Root)+".exe");
        static readonly string Stop=Path.Combine(Root,"done");
        static readonly string Folder=Path.Combine(Root,@"LeafVein\workspace-v1");
        class Record {
            public int app, watcher;
            public string launch, id, state;
            public bool relay, alias;
        }
        internal static bool Has(string key) { return File.Exists(Path.Combine(Root,key)); }
        static FileStream held;
        internal static void Block(string name) {
            if (held!=null) return;
            Directory.CreateDirectory(Folder);
            held=new FileStream(Path.Combine(Folder,name),FileMode.OpenOrCreate,FileAccess.ReadWrite,FileShare.None);
        }
        static readonly string CommandFile=Path.Combine(Folder,"request.json");
        static string requestCase;
        static int requestChecks;
        static void CheckRequestControl(WorkspaceEntry host, Record first) {
            Check(host.Control(first.app,"Check")=="active","first control before request contention");
            var before=Current();
            var original=File.ReadAllText(CommandFile);
            requestCase=File.ReadAllText(Path.Combine(Root,"request.case"));
            try {
                if (requestCase=="readonly") File.SetAttributes(CommandFile,FileAttributes.ReadOnly);
                else held=File.Open(CommandFile,FileMode.Open,FileAccess.Read,FileShare.Read);
                string result=host.Control(first.app,"Check");
                var saved=Current();
                var published=new JavaScriptSerializer().Deserialize<Request>(File.ReadAllText(CommandFile));
                Check(requestCase=="release" && requestChecks>=2 && result=="active" && saved.id!=before.id &&
                      published.id==saved.id && saved.launch==first.launch && saved.app==first.app &&
                      saved.watcher==first.watcher,"new request and receipt after a transient sharing violation");
            } catch (IOException error) {
                if (requestCase=="release") throw;
                if (requestCase=="replacement")
                    Check(requestChecks==2 && File.ReadAllText(CommandFile)=="{}" && Current().id==before.id,
                          "retry left the replacement request untouched");
                else
                    Check(error.Message.Contains("LV-W-STATUS") && File.ReadAllText(CommandFile)==original &&
                          Current().id==before.id && (requestCase=="readonly"?requestChecks==1:requestChecks>1),
                          "refused the blocked request without accepting an old receipt");
            } finally {
                if (requestCase=="readonly") File.SetAttributes(CommandFile,FileAttributes.Normal);
                if (held!=null) held.Dispose();
            }
            Check(Directory.GetFiles(Folder,"request.json.*.tmp").Length==0,"no partial request");
        }
        static string statusCase;
        static int statusChecks;
        static readonly string Status=Path.Combine(Folder,"status.json");
        static void HoldBriefly() {
            Block("status.json");
            ThreadPool.QueueUserWorkItem(_=>{Thread.Sleep(800); held.Dispose();});
        }
        internal static void OnStatusCheck() {
            // Release the reader at the first owner recheck after a failed publication.
            if (requestCase!=null && ++requestChecks==2 && (requestCase=="release" || requestCase=="replacement")) {
                held.Dispose();
                if (requestCase=="replacement") File.WriteAllText(CommandFile,"{}");
            }
            // Arm only after the first control request, during the real owner check.
            if (statusCase==null || !File.Exists(Path.Combine(Folder,"request.json"))) return;
            ++statusChecks;
            if (statusChecks==1) {
                if (statusCase=="release") HoldBriefly();
                else if (statusCase=="readonly") File.SetAttributes(Status,FileAttributes.ReadOnly);
                else held=File.Open(Status,FileMode.Open,FileAccess.Read,FileShare.Read);
            } else if (statusCase=="replacement" && statusChecks==2) {
                // The first read succeeded but the reader prevented replacement.
                held.Dispose();
                var other=Current();
                other.launch=Guid.NewGuid().ToString("N");
                File.WriteAllText(Status,new JavaScriptSerializer().Serialize(other));
            }
        }
        static void CheckStatusControl(WorkspaceEntry host,Record first) {
            statusCase=File.ReadAllText(Path.Combine(Root,"status.case"));
            string original=File.ReadAllText(Status);
            try {
                string result=host.Control(first.app,"Check");
                var saved=Current();
                Check(statusCase=="release" && statusChecks>=3 && result=="active" &&
                      saved.relay && saved.id!="" && saved.state==result && saved.launch==first.launch &&
                      saved.app==first.app && saved.watcher==first.watcher && saved.alias==first.alias,
                      "fresh verified control receipt after an 800 ms exclusive lock");
            } catch (IOException error) {
                if (statusCase=="release") throw;
                if (statusCase=="readonly")
                    Check(statusChecks==1 && error.Message.Contains("LV-W-STATUS") && File.ReadAllText(Status)==original,
                          "permanent failure reported on first attempt");
                else
                    Check(statusChecks==2 && !error.Message.Contains("LV-W-STATUS") && Current().launch!=first.launch,
                          "retry refused to overwrite a different owner");
            } finally {
                if (statusCase=="readonly") File.SetAttributes(Status,FileAttributes.Normal);
            }
            Check(Directory.GetFiles(Folder,"status.json.*.tmp").Length==0,"no partial receipt");
        }
        internal static bool Active() {
            return File.Exists(Path.Combine(Folder,"status.json")) && Current().state=="active";
        }
        static Record Current() {
            return new JavaScriptSerializer().Deserialize<Record>(File.ReadAllText(Path.Combine(Folder,"status.json")));
        }
        static void Check(bool result,string message) {
            if (!result) throw new Exception(message);
            Console.WriteLine("PASS "+message);
        }
        [System.Runtime.InteropServices.DllImport("user32.dll")]
        static extern bool IsIconic(IntPtr hwnd);
        [System.Runtime.InteropServices.DllImport("user32.dll")]
        static extern bool ShowWindowAsync(IntPtr hwnd,int command);
        static void WaitMinimized(IntPtr hwnd,bool expected) {
            var wait=Stopwatch.StartNew();
            while (IsIconic(hwnd)!=expected && wait.ElapsedMilliseconds<4500) Thread.Sleep(30);
            Check(IsWindowVisible(hwnd) && IsIconic(hwnd)==expected, expected?"marker minimized":"same work window restored");
        }

        // Only the marker inspects its synthetic draft. These private messages
        // return pass/fail without exporting window or control text.
        const int WM_CLOSE=0x0010, VerifyDraft=0x8001, EditDraft=0x8002;
        sealed class TrayForm : Form {
            readonly TextBox draft=new TextBox { Text="fixture draft", Dock=DockStyle.Top };
            readonly Button edit=new Button { Text="Append", Dock=DockStyle.Bottom };
            readonly Form tool=new Form { FormBorderStyle=FormBorderStyle.SizableToolWindow, ShowInTaskbar=false };
            int closes;
            bool toolShown;
            internal bool Stopping;
            string lastOpen;
            internal void ShowRequested(Stopwatch idle) {
                if (Stopping || IsWindowVisible(Handle)) return;
                string path=Path.Combine(Folder,"request.json");
                // The launcher atomically replaces this file. Like the real
                // watcher, keep the current window on a missing or busy read
                // and let the next existing timer tick observe the new ID.
                // A WinForms exception dialog would disable the test window.
                string text;
                try {
                    using (var file=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete))
                    using (var reader=new StreamReader(file,Encoding.UTF8)) text=reader.ReadToEnd();
                } catch (FileNotFoundException) { return; }
                catch (IOException error) {
                    if (error.HResult==unchecked((int)0x80070020)) return; // ERROR_SHARING_VIOLATION
                    throw;
                }
                var request=new JavaScriptSerializer().Deserialize<Request>(text);
                if (request.fromTray && request.action=="resume" && request.id!=lastOpen) {
                    lastOpen=request.id;
                    // The 35-second orphan timer measures inactivity. The parent
                    // still enforces 18 seconds per shortcut and 45 per probe.
                    idle.Restart();
                    ShowWindow(Handle,5);
                    File.WriteAllText(Path.Combine(Root,"shown.id"),lastOpen);
                }
            }

            internal TrayForm() {
                FormBorderStyle=FormBorderStyle.Sizable;
                edit.Click+=delegate { draft.AppendText("+"); };
                Controls.Add(draft);
                Controls.Add(edit);
                tool.VisibleChanged+=delegate { if (tool.Visible) toolShown=true; };
                FormClosed+=delegate { tool.Dispose(); };
            }

            [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hwnd,int command);
            protected override void WndProc(ref Message m) {
                // A cross-process WM_CLOSE has a different FormClosing reason
                // from Form.Close. The marker owns its hide-to-tray behavior.
                if (m.Msg==WM_CLOSE && !Stopping) {
                    ++closes;
                    ShowWindow(Handle,0);
                    m.Result=IntPtr.Zero;
                    return;
                }
                if (m.Msg!=VerifyDraft && m.Msg!=EditDraft) { base.WndProc(ref m); return; }
                // Create a second, always hidden HWND before the first close.
                IntPtr other=tool.Handle;
                if (m.Msg==EditDraft && draft.CanSelect && !draft.ReadOnly) edit.PerformClick();
                long edits=m.WParam.ToInt64();
                bool ok=edits>=0 && edits<=3 && draft.Text=="fixture draft"+new string('+',(int)edits) &&
                    closes==m.LParam.ToInt64() && !toolShown && !IsWindowVisible(other);
                m.Result=ok ? new IntPtr(1) : IntPtr.Zero;
            }
        }

        [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
        [DllImport("user32.dll")] static extern IntPtr GetThreadDesktop(uint thread);
        [DllImport("user32.dll",CharSet=CharSet.Unicode)]
        static extern bool GetUserObjectInformation(IntPtr handle,int index,StringBuilder value,int size,out int needed);
        static bool IsTestDesktop() {
            var name=new StringBuilder(256);
            int needed;
            IntPtr desktop=GetThreadDesktop(GetCurrentThreadId());
            return desktop!=IntPtr.Zero && GetUserObjectInformation(desktop,2,name,name.Capacity*2,out needed) &&
                Regex.IsMatch(name.ToString(),@"\ALeafVein-test-[0-9a-f]{32}\z",RegexOptions.CultureInvariant);
        }

        // Count even short-lived activation children of the second probe.
        // The original watcher and marker belong to the first probe.
        [StructLayout(LayoutKind.Sequential)]
        struct Accounting {
            public long UserTime, KernelTime, PeriodUserTime, PeriodKernelTime;
            public uint PageFaults, TotalProcesses, ActiveProcesses, TerminatedProcesses;
        }
        [DllImport("kernel32.dll",CharSet=CharSet.Unicode)]
        static extern SafeFileHandle CreateJobObject(IntPtr security,string name);
        [DllImport("kernel32.dll")]
        static extern bool AssignProcessToJobObject(SafeFileHandle job,IntPtr process);
        [DllImport("kernel32.dll")]
        static extern bool QueryInformationJobObject(SafeFileHandle job,int kind,out Accounting info,int length,IntPtr returned);

        [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
        [DllImport("user32.dll")] static extern bool IsWindowEnabled(IntPtr hwnd);
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd,out int pid);
        [DllImport("user32.dll",CharSet=CharSet.Unicode)]
        static extern IntPtr SendMessageTimeout(IntPtr hwnd,int msg,IntPtr wp,IntPtr lp,uint flags,uint timeout,out IntPtr result);
        static void SendMarker(Process app,IntPtr window,int message,int edits=0,int closes=0) {
            int owner;
            if (app.HasExited || GetWindowThreadProcessId(window,out owner)==0 || owner!=app.Id)
                throw new InvalidOperationException("Lost marker HWND");
            IntPtr result;
            if (SendMessageTimeout(window,message,new IntPtr(edits),new IntPtr(closes),2,2000,out result)==IntPtr.Zero)
                throw new IOException("Marker did not respond to message "+message);
            if (message!=WM_CLOSE)
                Check(result==new IntPtr(1),"draft edits "+edits+", closes "+closes+", tool remained hidden");
        }

        static void CheckTrayWindow(Process app,IntPtr window,int round,bool visible) {
            var wait=Stopwatch.StartNew();
            while (!app.HasExited && IsWindowVisible(window)!=visible && wait.ElapsedMilliseconds<4500)
                Thread.Sleep(30);
            Check(!app.HasExited && IsWindowVisible(window)==visible && !IsIconic(window) &&
                  (!visible || (IsWindowEnabled(window) && WorkspaceProcesses.WindowOf(app)==window)),
                  "round "+round+(visible?" original work window visible and enabled":" WM_CLOSE hid without minimizing"));
            SendMarker(app,window,VerifyDraft,round,round);
            if (visible) SendMarker(app,window,EditDraft,round+1,round);
        }

        class Request {
            public string launch, id, action;
            public bool fromTray;
        }
        static void CheckTrayClose(WorkspaceEntry host,Record first,IntPtr window) {
            int pid=first.app;
            using (var app=Process.GetProcessById(pid))
            using (var watcher=Process.GetProcessById(first.watcher)) {
                Check(app.Handle!=IntPtr.Zero && watcher.Handle!=IntPtr.Zero && !watcher.HasExited &&
                      host.OwnedProcess()==pid,"pinned verified marker and watcher after cold launch");
                CheckTrayWindow(app,window,0,true);
                var ids=new System.Collections.Generic.HashSet<string> { Current().id };
                for (int round=1;round<=2;++round) {
                    SendMarker(app,window,WM_CLOSE);
                    CheckTrayWindow(app,window,round,false);
                    Check(!watcher.HasExited && host.OwnedProcess()==pid,"same hidden marker and watcher");
                    var start=new ProcessStartInfo(Path.Combine(Root,"LeafVein.lnk")) {
                        UseShellExecute=true, WorkingDirectory=Root, WindowStyle=ProcessWindowStyle.Hidden
                    };
                    using (var launcher=Process.Start(start)) {
                        Check(launcher!=null && launcher.WaitForExit(18000),"shortcut finished, round "+round);
                        Check(launcher.ExitCode==0,"fresh launch through the original .lnk with no client process created, round "+round+
                            (launcher.ExitCode==0?"":" (exit "+launcher.ExitCode+"): "+
                             (File.Exists(Stop)?File.ReadAllText(Stop):"no child diagnostic")));
                    }
                    var ack=Current();
                    var request=new JavaScriptSerializer().Deserialize<Request>(File.ReadAllText(Path.Combine(Folder,"request.json")));
                    Check(ack.state=="active" && ack.launch==first.launch && ack.alias==first.alias &&
                          ack.relay==first.relay && ack.app==pid && ack.watcher==first.watcher &&
                          request.launch==ack.launch && request.id==ack.id && request.action=="resume" && request.fromTray &&
                          !String.IsNullOrEmpty(ack.id) && ids.Add(ack.id) && !watcher.HasExited && host.OwnedProcess()==pid,
                          "tray Open "+round+" fresh active receipt for original app and watcher");
                    CheckTrayWindow(app,window,round,true);
                }
            }
        }

        [STAThread] static int Main(string[] args) {
            bool trayClose=Has("trayClose");
            if (trayClose && !IsTestDesktop()) {
                Console.Error.WriteLine("TrayClose requires an isolated test desktop");
                return 1;
            }
            if (Process.GetCurrentProcess().MainModule.FileName==Marker) {
                // A top-level application, not an owned dialog. Assert the
                // selected HWND against this exact window, not just its PID.
                var tray=trayClose ? new TrayForm() : null;
                Form form=tray ?? new Form();
                form.Text="LeafVein offline fixture";
                form.ShowInTaskbar=true;
                form.Shown+=delegate {File.WriteAllText(Path.Combine(Root,"window.id"),form.Handle.ToInt64().ToString());};
                var timeout=Stopwatch.StartNew();
                var t=new System.Windows.Forms.Timer {Interval=80};
                bool exitAfterHandshake=Has("exit.case");
                t.Tick+=delegate {
                    if (tray!=null) tray.ShowRequested(timeout);
                    // A fresh fixture has no status until the verified handshake
                    // and the initial pending acknowledgement have completed.
                    if (File.Exists(Stop) || timeout.ElapsedMilliseconds>35000 ||
                        (exitAfterHandshake && File.Exists(Path.Combine(Folder,"status.json")))) {
                        if (tray!=null) tray.Stopping=true;
                        form.Close();
                    }
                };
                t.Start();
                Application.Run(form);
                return 0;
            }
            try {
                Environment.SetEnvironmentVariable("CODEX_ELECTRON_USER_DATA_PATH",null);
                if (File.Exists(WorkspaceStore.Client) || (args.Length!=1 && !(trayClose && args.Length==0))) throw new Exception("invalid fixture");
                var timer=Stopwatch.StartNew();
                var host=new WorkspaceEntry(Root,Root);
                if(Has("limited")) typeof(WorkspaceEntry).GetField("limited",System.Reflection.BindingFlags.NonPublic |
                    System.Reflection.BindingFlags.Instance).SetValue(host,true);
                if(trayClose && args.Length==0) {
                    // Count from the shortcut target. ShellExecute can itself
                    // launch a console host before this process starts.
                    using (var job=CreateJobObject(IntPtr.Zero,null))
                    using (var self=Process.GetCurrentProcess()) {
                        Check(!job.IsInvalid && AssignProcessToJobObject(job,self.Handle),"track launcher descendants");
                        int pid=host.OwnedProcess();
                        Check(pid>0 && pid==Current().app && host.Control(pid,"Open")=="active","fresh Open");
                        Accounting info;
                        Check(QueryInformationJobObject(job,1,out info,Marshal.SizeOf(typeof(Accounting)),IntPtr.Zero) &&
                              info.TotalProcesses==1,"no secondary activation process");
                    }
                    return 0;
                }
                if(args[0]=="start") {
                    Check(host.OwnedProcess()==0,"initially no instance");
                    if(Has("denyLog")) Block("errors.log");
                    if(Has("denyStatus")) Block("status.json");
                    if (Has("exit.case")) {
                        string scenario=File.ReadAllText(Path.Combine(Root,"exit.case"));
                        string code=scenario=="clean" ? "LV-W-EXIT" : scenario=="timeout" ? "LV-W-TIMEOUT" :
                            scenario=="watch" ? "LV-W-WATCH" : "LV-W-INIT";
                        int launches=0, connections=0;
                        host.Observer=delegate(string stage) {
                            if (stage=="launch") ++launches;
                            if (stage=="connect") ++connections;
                        };
                        try {host.StartPrepared(null);throw new Exception("exited workspace accepted");}
                        catch (IOException ex) {
                            Check(ex.Message.EndsWith(code,StringComparison.Ordinal),scenario+" diagnostic "+code);
                            Check(launches==1 && connections==1,"one verified launch without retry");
                            Check(WorkspaceProcesses.FindRoot(WorkspaceStore.Client)==0,"inert child exited");
                            bool exitLogFailed=Has("denyLog") || Has("lateLog");
                            Check(host.LogUnavailable==exitLogFailed,"exit logging availability");
                            if (!exitLogFailed) {
                                string route=Has("alias") ? "ALIAS " : "DIRECT ";
                                Check(File.ReadAllText(Path.Combine(Folder,"errors.log"))==route+code+"\n",
                                    "only the final diagnostic was logged");
                            }
                            if (scenario=="clean" || scenario=="timeout" || scenario=="init" ||
                                scenario=="unknown" || scenario=="nonzero" || scenario=="watch") {
                                var final=Current();
                                bool relay=!Has("writable");
                                Check(final.id=="" && final.alias==Has("alias") && final.relay==relay &&
                                    final.watcher==Int32.Parse(File.ReadAllText(Path.Combine(Root,"fixture.pid"))) &&
                                    final.state==(relay ? "pending" : scenario=="watch" ? "failed" : "exited"),
                                    "final file belongs to this launch and transport");
                            }
                        }
                        File.WriteAllText(Stop,"exit checked");
                        return 0;
                    }
                    if(Has("noIdentity") || Has("denyStatus") || Has("lateStatus") || Has("spawnFailure")) {
                        string code=Has("noIdentity")?"LV-W-IDENTITY":Has("denyStatus")?"LV-W-STORAGE":
                            Has("lateStatus")?"LV-W-STATUS":"LV-W-SPAWN";
                        try {host.StartPrepared(null);throw new Exception("false success");}
                        catch(IOException ex) {
                            Check(ex.Message.Contains(code),"original fault "+code+" retained");
                            if(Has("denyStatus")) Check(WorkspaceProcesses.FindRoot(WorkspaceStore.Client)==0,"no process started");
                            if(Has("lateStatus")) Check(WorkspaceProcesses.FindRoot(WorkspaceStore.Client)>0,"one existing process, not restarted");
                            if(Has("denyLog")) Check(host.LogUnavailable,"optional logging unavailable");
                        }
                        File.WriteAllText(Stop,"failed safely");
                        return 0;
                    }
                    if (Has("status.case") && File.ReadAllText(Path.Combine(Root,"status.case"))=="release")
                        host.Observer=stage=>{if (stage=="connect") HoldBriefly();};
                    string expected = Has("login") ? "pending" : Has("unsaved") ? "unsaved" : "active";
                    Check(host.StartPrepared(null)==expected,"first "+expected+" receipt");
                    if (Has("login")) Check(timer.ElapsedMilliseconds < 30000,"no theme wait on a verified sign-in page");
                    Console.WriteLine("METRIC start "+timer.ElapsedMilliseconds);
                    var state=Current();
                    Check(state.alias==Has("alias") && host.IdentityUnavailable!=state.alias,"expected app activation route");
                    bool logFailed=Has("denyLog") || Has("lateLog") || Has("activeLog");
                    Check(host.LogUnavailable==logFailed,"current diagnostic state");
                    bool denied=!File.Exists(Path.Combine(Root,"writable"));
                    Check(state.relay==denied && state.id=="" && state.state==(Has("login")?"onboarding":expected) &&
                      (logFailed || File.ReadAllText(Path.Combine(Folder,"errors.log")).Contains("LV-W-RELAY")==denied),
                      denied?"host saved state with Node filesystem writes refused":"normal helper saved state directly");
                } else {
                    var first=Current();
                    int pid=host.OwnedProcess();
                    Check(pid==first.app && pid>0,"second host found only the verified child");
                    var window=new IntPtr(Int64.Parse(File.ReadAllText(Path.Combine(Root,"window.id"))));
                    using (var app=Process.GetProcessById(pid))
                        Check(WorkspaceProcesses.WindowOf(app)==window,"application work handle, not an input indicator");
                    // First re-open, without first training the launcher with a visible Open.
                    if (trayClose) CheckTrayClose(host,first,window);
                    if (Has("request.case")) CheckRequestControl(host,first);
                    else if (Has("status.case")) CheckStatusControl(host,first);
                    else foreach (string action in new []{"Open","Check","Apply","Default","Restore","Check","Open"}) {
                        var before=Current();
                        string expected=action=="Restore" || (action=="Check" && before.state=="paused") ? "paused" : "active";
                        bool minimized=action=="Open" && before.state=="paused";
                        if (minimized) { ShowWindowAsync(window,6); WaitMinimized(window,true); }
                        string result=host.Control(pid,action);
                        Console.WriteLine("METRIC "+action+" "+timer.ElapsedMilliseconds);
                        if (minimized) WaitMinimized(window,false);
                        timer.Restart();
                        var ack=Current();
                        Check(result==expected && ack.relay==first.relay && ack.launch==first.launch &&
                              ack.id!="" && ack.id!=before.id && ack.state==result &&
                              ack.app==pid && ack.watcher==first.watcher &&
                              host.OwnedProcess()==pid,action+" fresh "+result+" receipt, same app and watcher");
                    }
                    File.WriteAllText(Stop,"done");
                    using (var watcher=Process.GetProcessById(first.watcher))
                        Check(watcher.WaitForExit(6000),"fixture exited");
                }
                return 0;
            } catch(Exception e) {
                // ShellExecute does not redirect the shortcut child's console to the probe.
                if (!File.Exists(Stop)) File.WriteAllText(Stop,e.ToString());
                Console.WriteLine(e);
                return 1;
            } finally { if(held!=null) held.Dispose(); }
        }
    }
}
