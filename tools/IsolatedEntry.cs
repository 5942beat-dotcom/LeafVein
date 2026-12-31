using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using LeafCore;

namespace LeafVein {
    // An instance is reusable only while image, profile, PID+creation time, port
    // owner, browser identity and original watcher still describe the same app.
    internal sealed class IsolatedEntry {
        readonly string package,home,profile,theme,record,script;
        readonly WorkspaceEntry workspace;
        readonly JavaScriptSerializer json=new JavaScriptSerializer{MaxJsonLength=524288,RecursionLimit=20};
        internal string LogStatus { get; private set; }
        internal bool LogUnavailable { get { return LogStatus!=null && LogStatus!="OK"; } }
        internal bool MeterEnabled { get; private set; }
        internal bool TrayUnavailable { get; private set; }
        const string OwnerError="无法核实独立窗口归属。请保留原窗口，未另开实例。诊断码 LV-I-OWNER";
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr handle,out int owner);

        internal IsolatedEntry(string package,string home,WorkspaceEntry workspace) {
            this.package=package;
            this.home=home;
            this.workspace=workspace;
            profile=Path.Combine(home,"profile");
            theme=Path.Combine(home,"active");
            script=Path.Combine(package,@"engine\scripts\injector.mjs");
            record=Path.Combine(home,"running.json");
            foreach (var path in new[]{profile,theme,record,script}) Launcher.CheckPath(path);
        }
        static string Q(string value) {return WorkspaceEntry.Quote(value);}
        // Old records may omit this field. Never display arbitrary text from running.json.
        static string LogCode(object value) {
            string code=value as string;
            switch(code) {
                case "OK": case "EPERM": case "EACCES": case "EROFS":
                case "EBUSY": case "ENOSPC": case "EIO": return code;
                default: return "UNAVAILABLE";
            }
        }
        void ReadLogStatus(Dictionary<string,object> state) {
            object status;
            LogStatus=state.TryGetValue("logStatus",out status)?LogCode(status):null;
        }
        static string Key(Process owner) {return owner.Id+"-"+owner.StartTime.ToFileTimeUtc();}
        internal static string Arguments(string folder) {
            return "--remote-debugging-address=127.0.0.1 --remote-debugging-port=9437 "+Q("--user-data-dir="+folder);
        }
        Process StartClient() {
            if (!String.Equals(WorkspaceStore.Resolve(),workspace.Client,StringComparison.OrdinalIgnoreCase))
                throw new IOException("商店版本已变化，请重新打开叶脉。");
            var info=new ProcessStartInfo(workspace.Client,Arguments(profile)) {UseShellExecute=false};
            WorkspaceEntry.CleanEnvironment(info);
            return Process.Start(info);
        }
        static InvalidDataException OwnerFailure(){return new InvalidDataException(OwnerError);}
        void VerifyOwner(Process app) {
            if (app.HasExited) throw OwnerFailure();
            WorkspaceProcesses.VerifyIsolated(workspace.Client,profile,app);
        }
        string Identity(Process app,bool hidden) {
            VerifyOwner(app);
            string id=IsolatedPeer.Identify(app.Id,hidden);
            if (id==null || !WorkspaceProcesses.ValidBrowserId(id) || app.HasExited) throw OwnerFailure();
            return id;
        }

        Dictionary<string,object> Read() {
            Launcher.CheckPath(record);
            if (!File.Exists(record)) return null;
            try {
                using (var fs=File.OpenRead(record))
                using (var reader=new StreamReader(fs,Encoding.UTF8)) {
                    if (fs.Length>8192) throw OwnerFailure();
                    var s=json.Deserialize<Dictionary<string,object>>(reader.ReadToEnd());
                    if (s==null || (int)s["port"]!=9437 || !(s["injectorPid"] is int) ||
                        !String.Equals((string)s["profilePath"],profile,StringComparison.OrdinalIgnoreCase) ||
                        !WorkspaceProcesses.ValidBrowserId((string)s["browserId"]) || !(s["injectorStartedAt"] is string))
                        throw OwnerFailure();
                    return s;
                }
            } catch(Exception) {throw OwnerFailure();}
        }
        bool Matches(Dictionary<string,object> state, string browser) {
            try {
                return state!=null && (string)state["browserId"]==browser &&
                    String.Equals((string)state["injectorPath"],script,StringComparison.OrdinalIgnoreCase) &&
                    String.Equals((string)state["nodePath"],workspace.Runtime,StringComparison.OrdinalIgnoreCase) &&
                    WorkspaceProcesses.MatchesWatcher(workspace.Runtime,script,theme,browser,
                        (int)state["injectorPid"],(string)state["injectorStartedAt"]);
            } catch(Exception) {return false;}
        }
        static bool Alive(Dictionary<string,object> state) {
            if (state==null) return false;
            try {
                using(var proc=Process.GetProcessById((int)state["injectorPid"]))
                    return !proc.HasExited && proc.StartTime.ToUniversalTime().ToString("o")== (string)state["injectorStartedAt"];
            } catch(ArgumentException) {return false;}
        }
        string Wake(Process app,string prior) {
            // Both callers already checked the browser ID and watcher record.
            // When hidden, use the same verification pass to resume the page.
            string receipt=null;
            WorkspaceProcesses.WakeWorkWindow(app,()=>receipt=VerifyView(app,prior,false,true));
            if (receipt==null && Identity(app,false)!=prior) throw OwnerFailure();
            return receipt;
        }

        internal void Tray(string action,string owner) {
            int pid=WorkspaceProcesses.FindIsolated(workspace.Client,profile);
            if (pid==0) throw OwnerFailure();
            using (var app=Process.GetProcessById(pid)) {
                if (Key(app)!=owner) throw OwnerFailure();
                var state=Read();
                string id=Identity(app,true);
                if (!Matches(state,id)) throw OwnerFailure();
                if (action=="Wake") {
                    MeterEnabled=Object.Equals(state["meter"],true);
                    Wake(app,id);
                    return;
                }
                if (action!="Restore") throw OwnerFailure();
                if (!app.WaitForExit(750)) {
                    bool force=DesktopHost.Confirm("退出独立窗口？",
                        "请先保存工作，从 ChatGPT 原生托盘正常退出。仅在无法退出时强制结束独立窗口，未保存的内容可能丢失。",
                        "强制结束","保留窗口");
                    if (!force && !app.HasExited) return;
                    if (!app.HasExited) {
                        if(Key(app)!=owner || Identity(app,true)!=id || !Matches(Read(),id)) throw OwnerFailure();
                        app.Kill();
                        if (!app.WaitForExit(11000)) throw OwnerFailure();
                    }
                }
                var timer=Stopwatch.StartNew();
                while ((!IsolatedPeer.Free() || Alive(state)) && timer.ElapsedMilliseconds<7500) Thread.Sleep(120);
                if (!IsolatedPeer.Free() || Alive(state) || WorkspaceProcesses.FindIsolated(workspace.Client,profile)!=0)
                    throw new IOException("独立窗口或主题助手仍在退出，请稍后运行 Restore.cmd 检查。");
                // Do not remove a replacement instance's record.
                var final=Read();
                if(final!=null && Object.Equals(final["browserId"],id) &&
                    Object.Equals(final["injectorStartedAt"],state["injectorStartedAt"])) File.Delete(record);
            }
        }

        Dictionary<string,object> RunNode(ProcessStartInfo info,int timeout,out int exitCode) {
            using (var process=Process.Start(info)) {
                process.StandardInput.Close();
                var stdout=process.StandardOutput.ReadToEndAsync();
                var error=process.StandardError.ReadToEndAsync();
                if(!process.WaitForExit(timeout) || !stdout.Wait(1500) || !error.Wait(1500))
                    throw new IOException("等待独立助手超时。请检查当前窗口。诊断码 LV-I-BOOT");
                exitCode=process.ExitCode;
                try {return json.Deserialize<Dictionary<string,object>>(stdout.Result);}
                catch (Exception) {throw new IOException("独立助手没有返回可用状态。诊断码 LV-I-BOOT");}
            }
        }

        void CheckRecord() {
            string probe=record+"."+Guid.NewGuid().ToString("N")+".tmp";
            Launcher.CheckPath(probe);
            try {
                if (File.Exists(record)) {
                    if ((File.GetAttributes(record)&FileAttributes.ReadOnly)!=0) throw new IOException();
                    using (File.Open(record,FileMode.Open,FileAccess.Write,FileShare.ReadWrite | FileShare.Delete)) {}
                }
                using(var fs=new FileStream(probe,FileMode.CreateNew,FileAccess.Write,FileShare.None,1,FileOptions.DeleteOnClose))
                    fs.WriteByte(0);
            } catch(Exception) {throw new IOException("无法保存独立窗口的状态。未请求启动新实例。诊断码 LV-I-BOOT");}
        }
        Dictionary<string,object> Attach(Process app,string id,string cli,string ticket,bool cold) {
            if (Identity(app,false)!=id) throw OwnerFailure();
            var bootstrap=Path.Combine(package,@"engine\scripts\watch-bootstrap.cjs");
            Launcher.CheckPath(bootstrap);
            var info=workspace.NodeInfo(Q(bootstrap)+" "+id+(cold?" --cold-opening":""));
            info.EnvironmentVariables["LEAFVEIN_LOG_DIR"]=home;
            if (!String.IsNullOrEmpty(cli)) info.EnvironmentVariables["LEAFVEIN_USAGE_CLI"]=cli;
            if (cold && !String.IsNullOrEmpty(ticket)) info.EnvironmentVariables["LEAFVEIN_FIRST_RUN"]=ticket;
            int code;
            var started=RunNode(info,12000,out code);
            if (code!=0 || started==null || !started.ContainsKey("pid") || !(started["pid"] is int))
                throw new IOException("独立窗口已启动，未能创建主题助手。诊断码 LV-I-BOOT");
            int helper=(int)started["pid"];
            LogStatus=LogCode(started["logs"]);
            MeterEnabled=!String.IsNullOrEmpty(cli);
            string created;
            using(var proc=Process.GetProcessById(helper)) {
                if (proc.HasExited) throw OwnerFailure();
                created=proc.StartTime.ToUniversalTime().ToString("o");
            }
            var state=new Dictionary<string,object>{
                {"port",9437},{"browserId",id},{"profilePath",profile},{"injectorPid",helper},
                {"nodePath",workspace.Runtime},{"injectorStartedAt",created},{"injectorPath",script},
                {"meter",MeterEnabled},{"logStatus",LogStatus}};
            if (!Matches(state,id) || Identity(app,false)!=id) throw OwnerFailure();
            try {
                var file=new WorkspaceTheme.ThemeFile(record);
                file.Data=Encoding.UTF8.GetBytes(json.Serialize(state));
                WorkspaceTheme.PublishAll(new[]{file});
                if (!Matches(Read(),id)) throw OwnerFailure();
            } catch(Exception) {
                throw new IOException("独立窗口已打开，无法保存主题助手记录。请从 ChatGPT 原生托盘退出后重试。诊断码 LV-I-BOOT");
            }
            return state;
        }

        internal static string RenderResult(Dictionary<string,object> report,int code) {
            try {
                if (report==null || !Object.Equals(report["mode"],"verify") || !Object.Equals(report["port"],9437)) return null;
                var targets=(IList)report["targets"];
                if (code==2 && targets.Count==0 && Object.Equals(report["pending"],"onboarding")) return "pending";
                if (code!=0 || targets.Count==0) return null;
                bool unsaved=false;
                foreach (Dictionary<string,object> item in targets) {
                    var r=(Dictionary<string,object>)item["result"];
                    var d=(Dictionary<string,object>)r["readiness"];
                    if (!Object.Equals(r["pass"],true) || !Object.Equals(r["installed"],true) ||
                        String.IsNullOrEmpty(r["version"] as string) || !Object.Equals(r["version"],r["expectedVersion"]) ||
                        !System.Text.RegularExpressions.Regex.IsMatch((string)r["revision"],@"\A[0-9a-f]{20}\z") ||
                        !Object.Equals(r["revision"],r["expectedRevision"]) || !Object.Equals(r["themeId"],"leafvein") ||
                        !Object.Equals(r["stylePresent"],true) || !Object.Equals(r["mediaType"],"image") ||
                        !Object.Equals(d["windowPass"],true) || !Object.Equals(d["structurePass"],true) ||
                        !Object.Equals(d["viewportPass"],true) ||
                        !(Object.Equals(d["documentPass"],true) || Object.Equals(d["visibilityDeferred"],true))) return null;
                    if (r.ContainsKey("setupFailed")) unsaved |= (bool)r["setupFailed"];
                }
                return unsaved ? "unsaved" : "active";
            } catch(Exception) {}
            return null;
        }

        string VerifyView(Process app,string id,bool cold,bool fromTray=false) {
            int wait=cold?42000:12000;
            int code;
            var info=workspace.NodeInfo(Q(script)+" --verify --verify-meter "+(MeterEnabled?"on":"off")+
                " --port 9437 --browser-id "+id+" --theme-dir "+Q(theme)+" --timeout-ms "+wait+
                (fromTray ? " --from-tray" : ""));
            if (Identity(app,false)!=id) throw OwnerFailure();
            var report=RunNode(info,wait+10000,out code);
            var state=RenderResult(report,code);
            if (Identity(app,false)!=id || !Matches(Read(),id)) throw OwnerFailure();
            object pending;
            if (fromTray && code==2 && report!=null && report.TryGetValue("pending",out pending) &&
                Object.Equals(pending,"hidden")) throw new WorkspaceProcesses.WindowUnavailable();
            if (state==null) throw new IOException("独立窗口已打开，尚未确认主题。请查看当前窗口或用 Check.cmd 检查。诊断码 LV-I-BOOT");
            return state;
        }

        void StartTray(Process app) {
            VerifyOwner(app);
            try {
                string tray=Path.Combine(package,@"engine\LeafVein.Tray.exe");
                Launcher.CheckPath(tray);
                var info=new ProcessStartInfo(tray,Key(app)){UseShellExecute=false,CreateNoWindow=true};
                WorkspaceEntry.CleanEnvironment(info);
                using (var child=Process.Start(info)) TrayUnavailable=child.WaitForExit(300) && child.ExitCode!=0;
                int pid;
                IntPtr handle=WorkspaceProcesses.WindowOf(app);
                if(handle!=IntPtr.Zero && GetWindowThreadProcessId(handle,out pid)!=0 && pid==app.Id)
                    WindowIdentity.Apply(app,handle,"OpenAI.Codex_2p2nqsd0c76g0!App");
            } catch(Exception) {TrayUnavailable=true;}
        }

        internal Action<string> Observer {get;set;}
        void Signal(string stage) { if (Observer!=null) Observer(stage); }

        // This never launches a client or brings a background window forward.
        // Status is not inferred from the presence of a PID or a listening port.
        internal string Inspect(bool verify,bool restore) {
            int pid=WorkspaceProcesses.FindIsolated(workspace.Client,profile);
            var prior=Read();
            if (pid==0) {
                if (Alive(prior) || !IsolatedPeer.Free()) throw OwnerFailure();
                return "absent";
            }
            using (var app=Process.GetProcessById(pid)) {
                string id=Identity(app,true);
                if (!Matches(prior,id)) throw OwnerFailure();
                if (restore) {
                    Tray("Restore",Key(app));
                    return app.HasExited ? "exited" : "retained";
                }
                if (!verify) return "owned";
                MeterEnabled=Object.Equals(prior["meter"],true);
                ReadLogStatus(prior);
                return VerifyView(app,id,false);
            }
        }

        internal string Open(bool consent,string ticket,bool prepared=false) {
            int pid=WorkspaceProcesses.FindIsolated(workspace.Client,profile);
            bool cold=SessionRules.Open(pid==0?OwnerState.Absent:OwnerState.Ours,true)==OpenAction.Start;
            var prior=Read();
            if (cold && (!IsolatedPeer.Free() || Alive(prior)))
                throw new IOException("独立窗口端口或原主题助手仍被占用，未启动新实例。诊断码 LV-I-OWNER");
            if (!cold && prior==null) throw OwnerFailure();
            if (cold) {
                Directory.CreateDirectory(home);
                CheckRecord();
                Signal("theme");
                if (!prepared) WorkspaceTheme.Prepare(package,home);
                workspace.CheckTheme();
                WorkspaceProcesses.RequireNone(workspace.Client);
                if(!IsolatedPeer.Free()) throw OwnerFailure();
            }
            if (cold) Signal("launch");
            using (var app=cold ? StartClient() : Process.GetProcessById(pid)) {
                string id=null;
                string receipt=null;
                if (cold) {
                    Signal("connect");
                    var timer=Stopwatch.StartNew();
                    while(timer.ElapsedMilliseconds<42000) {
                        if (app.WaitForExit(100)) throw new IOException("独立窗口在连接前退出，未重复启动。诊断码 LV-I-BOOT");
                        if(IsolatedPeer.Free()) continue;
                        if(WorkspaceProcesses.FindIsolated(workspace.Client,profile)!=app.Id) throw OwnerFailure();
                        id=IsolatedPeer.Identify(app.Id,false);
                        if(id!=null) break;
                    }
                    if (id==null || !WorkspaceProcesses.ValidBrowserId(id)) throw new IOException("等待独立窗口超时，请保留当前窗口。诊断码 LV-I-BOOT");
                    Attach(app,id,DesktopHost.Usage(workspace.Client,consent),ticket,true);
                } else {
                    id=Identity(app,WorkspaceProcesses.WindowOf(app)==IntPtr.Zero);
                    if (!Matches(prior,id)) throw OwnerFailure();
                    MeterEnabled=Object.Equals(prior["meter"],true);
                    receipt=Wake(app,id);
                    ReadLogStatus(prior);
                }
                StartTray(app);
                string state=receipt ?? VerifyView(app,id,cold);
                if (cold) WorkspaceProcesses.RememberWorkWindow(app);
                return cold ? state : state=="active" ? "reused" : "waiting";
            }
        }
    }
}
