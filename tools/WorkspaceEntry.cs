using System;
using System.Collections.Generic;
using System.Linq;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Controls;

namespace LeafVein {
    // Shared by the packaged PowerShell desktop and the native compatibility
    // prompt. The two paths use the same process and alias verification.
    public sealed class WorkspaceEntry {
        bool limited;
        string usage;
        string startedState;
        readonly string home, folder, node, entry, exe;
        readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 1024, RecursionLimit = 3 };
        const string NodeDigest = "48D1892809AC34D21AED7B21B3FBF6D6A4273B34A6637215E02F2D8FCEFCB38E";
        static readonly Regex Token = new Regex(@"\A[0-9a-f]{32}\z");
        const string NoOwner = "已有 ChatGPT 在运行，无法确认它是本次叶脉打开的窗口。请先保存工作、等任务完成，再从原版托盘退出后重试。";
        const string Incomplete = "未确认原版工作区连接。请保留正在进行的任务，检查 ChatGPT 的启动提示。未改用独立窗口。";

        [DllImport("user32.dll")] static extern bool IsIconic(IntPtr window);
        [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr window, int cmd);
        [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr window);

        internal WorkspaceEntry(string package, string local) {
            if (!String.IsNullOrEmpty(Environment.GetEnvironmentVariable("CODEX_ELECTRON_USER_DATA_PATH")))
                throw new IOException("检测到自定义资料目录，已取消操作。");
            home = Path.Combine(local, "LeafVein");
            folder = Path.Combine(home, "workspace-v1");
            node = Path.Combine(package, @"runtime\node.exe");
            entry = Path.Combine(package, @"engine\scripts\workspace-entry.mjs");
            foreach (var path in new[] {home, folder, entry, node}) Launcher.CheckPath(path);
            if (!File.Exists(entry)) throw new IOException("缺少工作区启动组件。请重新下载完整安装包。");
            using (var input = File.OpenRead(node))
            using (var sha = SHA256.Create()) {
                if (BitConverter.ToString(sha.ComputeHash(input)).Replace("-", "") != NodeDigest)
                    throw new IOException("随包运行环境校验失败。");
            }
            WorkspaceStore.VerifySignature(node);
            exe = WorkspaceStore.Resolve();
        }

        // The desktop already resolved the signed client and obtained consent.
        // Bind the compiled path to the same installation, profile and binaries.
        public static WorkspaceEntry ForPackage(string client, string runtime, string cache) {
            var package = Path.GetDirectoryName(typeof(WorkspaceEntry).Assembly.Location);
            var local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            var context = new WorkspaceEntry(package,local);
            if (!String.Equals(client,context.exe,StringComparison.OrdinalIgnoreCase) ||
                !String.Equals(runtime,context.node,StringComparison.OrdinalIgnoreCase) ||
                !String.Equals(cache,context.home,StringComparison.OrdinalIgnoreCase))
                throw new IOException("启动组件与当前安装目录不一致。");
            return context;
        }

        public int OwnedProcess() {
            int pid=WorkspaceProcesses.FindRoot(exe);
            if (pid!=0) {
                using (var app=Process.GetProcessById(pid)) Verify(ReadReply(),app);
            }
            return pid;
        }

        sealed class Reply {
            internal string launch, id, state;
            internal int app, watcher;
            internal bool alias;
        }
        Reply ReadReply() {
            var path = Path.Combine(folder, "status.json");
            Launcher.CheckPath(path);
            if (!File.Exists(path)) return null;
            try {
                using (var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
                using (var reader = new StreamReader(stream, Encoding.UTF8)) {
                    if (stream.Length > 1024) throw new InvalidDataException();
                    var obj = json.Deserialize<Dictionary<string,object>>(reader.ReadToEnd());
                    var reply = new Reply { launch = (string)obj["launch"], id = (string)obj["id"],
                        app = (int)obj["app"], watcher = (int)obj["watcher"], state = (string)obj["state"],
                        alias = obj.ContainsKey("alias") && (bool)obj["alias"] };
                    if (!Token.IsMatch(reply.launch) || (reply.id != "" && !Token.IsMatch(reply.id)) ||
                        reply.app <= 0 || reply.watcher <= 0 ||
                        !Regex.IsMatch(reply.state, @"\A(active|pending|paused|exited|failed)\z"))
                        throw new InvalidDataException();
                    return reply;
                }
            } catch (Exception error) {
                throw new IOException("工作区状态文件异常，未接管任何窗口。",error);
            }
        }

        void WriteLocal(string name, string value) {
            string path = Path.Combine(folder, name);
            string temp = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
            Launcher.CheckPath(path);
            Launcher.CheckPath(temp);
            using (var output = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None))
            using (var writer = new StreamWriter(output,new UTF8Encoding(false))) writer.Write(value);
            try {
                Launcher.CheckPath(path);
                if (File.Exists(path)) File.Replace(temp, path, null);
                else File.Move(temp, path);
            } finally { if (File.Exists(temp)) File.Delete(temp); }
        }

        void Verify(Reply reply, Process app) {
            if (reply == null || app.Id != reply.app || app.HasExited ||
                reply.state == "exited" || reply.state == "failed") throw new IOException(NoOwner);
            WorkspaceProcesses.VerifyOwner(exe,node,entry,reply.launch,reply.app,reply.watcher,reply.alias,limited);
            if (reply.alias) WorkspaceAlias.VerifyPackage(app,exe);
            if (app.HasExited) throw new IOException(NoOwner);
        }

        static string Quote(string text) {
            if (String.IsNullOrWhiteSpace(text) || text.IndexOf('"') >= 0 || text.EndsWith("\\"))
                throw new IOException("启动路径无效。");
            return "\"" + text + "\"";
        }

        static void CleanEnvironment(ProcessStartInfo info) {
            foreach (var key in info.EnvironmentVariables.Keys.Cast<string>().ToArray()) {
                if (Regex.IsMatch(key, @"\A(?:LEAFVEIN_|DREAMSKIN_|CODEX_DREAM_SKIN_|ELECTRON_|(?:CODEX_APP_TOOLS_PIPE_PATH|NODE_OPTIONS|NODE_PATH|NODE_USE_ENV_PROXY|PSModulePath)\z)",
                    RegexOptions.IgnoreCase | RegexOptions.CultureInvariant))
                    info.EnvironmentVariables.Remove(key);
            }
        }

        ProcessStartInfo NodeInfo(string args) {
            var info = new ProcessStartInfo(node,args) {
                UseShellExecute=false, CreateNoWindow=true, WorkingDirectory=Path.GetDirectoryName(entry),
                RedirectStandardOutput=true, RedirectStandardError=true, RedirectStandardInput=true
            };
            CleanEnvironment(info);
            info.EnvironmentVariables["LOCALAPPDATA"] = Path.GetDirectoryName(home);
            return info;
        }

        void CheckTheme() {
            var script = Path.Combine(Path.GetDirectoryName(entry), "injector.mjs");
            var info = NodeInfo(Quote(script)+" --check-payload --theme-dir "+Quote(Path.Combine(home,"active")));
            using (var check = Process.Start(info)) {
                var output = check.StandardOutput.ReadToEndAsync();
                var error = check.StandardError.ReadToEndAsync();
                check.StandardInput.Close();
                if (!check.WaitForExit(15000) || check.ExitCode!=0 || !output.Wait(1000) || !error.Wait(1000) ||
                    !ValidTheme(output.Result))
                    throw new IOException("主题资源验证失败，未启动 ChatGPT。");
            }
        }

        bool ValidTheme(string output) {
            try {
                var result = json.Deserialize<Dictionary<string,object>>(output);
                object pass, id, css;
                return result != null && result.TryGetValue("pass",out pass) && Object.Equals(pass,true) &&
                    result.TryGetValue("themeId",out id) && Object.Equals(id,"leafvein") &&
                    result.TryGetValue("safeCssStatus",out css) && Object.Equals(css,"validated");
            } catch (ArgumentException) { return false; }
              catch (InvalidOperationException) { return false; }
        }

        static string Reason(Task<string> errors) {
            if (!errors.Wait(1500)) return "LV-W-INIT";
            string code = errors.Result.Trim();
            return Regex.IsMatch(code, @"\ALV-W-(INIT|OWNER|EXIT|HANDSHAKE|TIMEOUT|STATUS|WATCH|SPAWN( (EPERM|EACCES|ENOENT)( uv=-[0-9]{1,4})?)?)\z")
                ? code : "LV-W-INIT";
        }

        // A retry is allowed only for a positively identified pre-spawn refusal.
        // No retry on an existing PID, a hand-off, slow login, or pipe failure.
        internal static bool Retryable(bool alias, int exitCode, string reason, bool sawChild, bool sawStatus) {
            return !alias && !sawChild && !sawStatus && exitCode == 0x4c56 &&
                Regex.IsMatch(reason, @"\ALV-W-SPAWN (EPERM|EACCES)( uv=-[0-9]{1,4})?\z");
        }

        static void Fail(string stage) {
            if (stage.StartsWith("LV-W-SPAWN"))
                throw new IOException("Windows 未能启动已验证的 ChatGPT 入口。请先从开始菜单使用原版，勿修改 WindowsApps 权限。诊断码 " + stage);
            throw new IOException(Incomplete + "\n诊断码 " + stage);
        }

        WorkspaceAlias OpenStoreAlias(string log) {
            try {
                return new WorkspaceAlias(exe);
            } catch (InvalidOperationException) {
                WriteLocal("errors.log", log+"LV-W-ALIAS VERIFY\n");
                throw;
            } catch (IOException) {
                WriteLocal("errors.log", log+"LV-W-ALIAS UNAVAILABLE\n");
                throw;
            }
        }

        bool StartOnce(bool alias, ref string log) {
            if (!String.Equals(WorkspaceStore.Resolve(),exe,StringComparison.OrdinalIgnoreCase))
                throw new IOException("商店应用版本已经变化，请重新打开叶脉。");
            var route = alias ? "ALIAS " : "DIRECT ";
            var launch = Guid.NewGuid().ToString("N");
            string args = Quote(entry)+" "+Quote(exe)+" "+launch+(alias?" --store-alias":"")+(limited?" --limited":"");
            var info = NodeInfo(args);
            if (!limited && !String.IsNullOrEmpty(usage)) info.EnvironmentVariables["LEAFVEIN_USAGE_CLI"] = usage;
            using (var lease = alias ? OpenStoreAlias(log) : null) {
                if (WorkspaceProcesses.FindRoot(exe) != 0) throw new IOException(NoOwner);
                WriteLocal("errors.log", log+route+"LV-W-INIT\n");
                using (var watcher=Process.Start(info)) {
                    var errors=watcher.StandardError.ReadToEndAsync();
                    var hello=watcher.StandardOutput.ReadLineAsync();
                    if (!hello.Wait(12000) || hello.Result!="READY") {
                        watcher.StandardInput.Close();
                        throw new IOException("启动助手未就绪，未请求打开窗口。诊断码 LV-W-INIT");
                    }
                    if (WorkspaceProcesses.FindRoot(exe)!=0) throw new IOException(NoOwner);
                    watcher.StandardInput.BaseStream.WriteByte(0x47);
                    watcher.StandardInput.BaseStream.Flush();
                    hello=watcher.StandardOutput.ReadLineAsync();
                    if (!hello.Wait(12000)) {
                        watcher.StandardInput.Close();
                        throw new IOException("等待客户端响应超时。未请求第二个窗口。诊断码 LV-W-TIMEOUT");
                    }
                    if (hello.Result == null) {
                        if (!watcher.WaitForExit(1500)) throw new IOException(Incomplete);
                        var reason=Reason(errors);
                        log += route + reason + "\n";
                        WriteLocal("errors.log",log);
                        var status=ReadReply();
                        if (Retryable(alias,watcher.ExitCode,reason,false,status!=null && status.launch==launch))
                            return false;
                        Fail(reason);
                    }
                    int pid;
                    if (!Int32.TryParse(hello.Result, out pid) || pid <= 0 || watcher.HasExited)
                        throw new IOException(Incomplete);
                    WriteLocal("errors.log",log+route+"LV-W-OWNER\n");
                    using (var app = Process.GetProcessById(pid)) {
                        var expected = new Reply { launch=launch,id="",state="pending",app=pid,watcher=watcher.Id,alias=alias };
                        Verify(expected,app);
                        // Release the handshake only after verifying this exact child.
                        watcher.StandardInput.BaseStream.WriteByte(0x59);
                        watcher.StandardInput.Close();
                        WriteLocal("errors.log",log+route+"LV-W-HANDSHAKE\n");
                        var timer = Stopwatch.StartNew();
                        while (timer.ElapsedMilliseconds < 46000) {
                            if (watcher.WaitForExit(160)) {
                                var reason=Reason(errors);
                                WriteLocal("errors.log",log+route+reason+"\n");
                                Fail(reason);
                            }
                            var s=ReadReply();
                            if (s==null || s.launch!=launch || s.watcher!=watcher.Id || s.id!="") continue;
                            if (s.alias!=alias || s.app!=pid || s.state=="failed" || s.state=="exited")
                                throw new IOException(Incomplete);
                            if (s.state!="active" && (s.state!="pending" || timer.ElapsedMilliseconds<45000)) continue;
                            Verify(s,app);
                            if (watcher.HasExited) throw new IOException(Incomplete);
                            WriteLocal("errors.log",log+(alias ? "LV-W-ALIAS " + s.state.ToUpperInvariant()+"\n" : ""));
                            startedState=s.state;
                            return true;
                        }
                        throw new IOException(Incomplete);
                    }
                }
            }
        }

        public string Control(int pid, string action) {
            if (action!="Open" && action!="Apply" && action!="Default" && action!="Restore" && action!="Check")
                throw new IOException("无效的工作区请求。");
            if (pid <= 0) throw new IOException(NoOwner);
            var s=ReadReply();
            using (var app=Process.GetProcessById(pid)) {
                Verify(s,app);
                if (action=="Open") {
                    if (app.MainWindowHandle==IntPtr.Zero) {
                        // An argument-free activation can ask the single instance to
                        // show its window. Never attach to the forwarding process.
                        using (var lease = s.alias ? new WorkspaceAlias(exe) : null) {
                            Verify(s,app);
                            var info=new ProcessStartInfo(s.alias?lease.FileName:exe) {UseShellExecute=false};
                            CleanEnvironment(info);
                            using (var transient=Process.Start(info)) {
                                if (!transient.WaitForExit(6500)) throw new IOException("请从 ChatGPT 原生托盘打开原窗口。");
                            }
                        }
                        var timer=Stopwatch.StartNew();
                        do { app.Refresh(); if (app.MainWindowHandle!=IntPtr.Zero) break; }
                        while (!app.WaitForExit(120) && timer.ElapsedMilliseconds < 6500);
                    }
                    Verify(s,app);
                    IntPtr handle=app.MainWindowHandle;
                    if (handle==IntPtr.Zero) throw new IOException("请从 ChatGPT 原生托盘打开原窗口。");
                    if (IsIconic(handle)) ShowWindowAsync(handle,9);
                    SetForegroundWindow(handle);
                }

                string id=Guid.NewGuid().ToString("N");
                string command=action=="Restore"?"pause":action=="Check"?"check":"resume";
                WriteLocal("request.json",json.Serialize(new {launch=s.launch,id=id,action=command}));
                var wait=Stopwatch.StartNew();
                bool received=false;
                while (!app.WaitForExit(160) && wait.ElapsedMilliseconds<11500) {
                    var ack=ReadReply();
                    if (ack==null || ack.launch!=s.launch || ack.app!=s.app || ack.watcher!=s.watcher || ack.alias!=s.alias)
                        throw new IOException(NoOwner);
                    if (ack.id!=id) continue;
                    received=true;
                    if (ack.state=="pending") {
                        if (action!="Open" && action!="Apply" && action!="Default") continue;
                        Verify(ack,app);
                        return "pending";
                    }
                    if (ack.state=="paused" && action!="Restore")
                        throw new IOException("叶脉主题已暂停，再次打开叶脉可恢复。");
                    if (ack.state!=(action=="Restore"?"paused":"active")) throw new IOException(Incomplete);
                    Verify(ack,app);
                    return ack.state;
                }
                if (app.HasExited) throw new IOException("原版工作区已退出。未启动第二个实例。");
                if (!received) throw new IOException("原窗口未确认本次请求。请保留当前窗口，稍后重试。诊断码 LV-W-STATUS");
                throw new IOException("原窗口尚未确认主题，请完成登录并进入工作区。未启动第二个实例。");
            }
        }

        internal static Window Welcome() {
            var form=Launcher.Notice("使用兼容方式打开原版工作区？",
                "Windows 已限制启动脚本。叶脉可以直接为商店版 ChatGPT 加载主题，沿用原账号和工作区。若直接启动被拒绝，会尝试一次已启用的应用执行别名。\n\n"+
                "本次不查询额度、不创建快捷方式，不更改脚本策略。请先核对下载来源和校验值。",false);
            ((TextBlock)form.FindName("Section")).Text="叶脉  0.4.3  ·  兼容启动";
#if TRILINGUAL
            ((TextBlock)form.FindName("Footnote")).Text="三语版  ·  默认日配";
#elif JAPANESE
            ((TextBlock)form.FindName("Footnote")).Text="日配版";
#else
            ((TextBlock)form.FindName("Footnote")).Text="纯音效版";
#endif
            var primary=(Button)form.FindName("Primary");
            var secondary=(Button)form.FindName("Secondary");
            primary.IsCancel=false;
            primary.Content="确定并打开";
            primary.Click+=(s,e)=>form.DialogResult=true;
            secondary.Visibility=Visibility.Visible;
            secondary.IsCancel=true;
            secondary.Content="取消";
            return form;
        }

        static string VerifiedUsage(string client, string cli, bool limited) {
            if (String.IsNullOrEmpty(cli)) return null;
            string allowed=Path.Combine(Path.GetDirectoryName(client),@"resources\codex.exe");
            if (limited || !String.Equals(cli,allowed,StringComparison.OrdinalIgnoreCase))
                throw new IOException("额度查询组件不属于当前安装。");
            // Recheck before hand-off. If the optional component changed or
            // became unreadable, start with no reader. Core checks still fail closed.
            try { WorkspaceStore.VerifySignature(allowed); }
            catch (InvalidOperationException) { return null; }
            return allowed;
        }

        public string StartPrepared(string cli) {
            usage=VerifiedUsage(exe,cli,limited);
            Directory.CreateDirectory(folder);
            Launcher.CheckPath(folder);
            CheckTheme();
            string log="";
            if (!StartOnce(false,ref log)) StartOnce(true,ref log);
            return startedState;
        }

        internal void Open(string package) {
            limited=true;
            int pid=OwnedProcess();
            string state;
            if (pid!=0) state=Control(pid,"Open");
            else {
                if (Welcome().ShowDialog()!=true) return;
                WorkspaceTheme.Prepare(package,home);
                state=StartPrepared(null);
            }
            if (state=="pending")
                Launcher.Notice("已连接 ChatGPT","还未确认主题，请完成登录并打开工作区。",false).ShowDialog();
        }

        static bool Enter(Mutex gate) {
            try { return gate.WaitOne(0); }
            catch (AbandonedMutexException) { return true; }
        }

        internal static void OpenLimited(string package,string local) {
            using (var session=new Mutex(false,@"Local\LeafVein-Lifecycle-v1")) {
                if (!Enter(session)) throw new IOException("叶脉正在处理另一个操作，请稍后重试。");
                try { new WorkspaceEntry(package,local).Open(package); }
                finally { session.ReleaseMutex(); }
            }
        }
    }
}
