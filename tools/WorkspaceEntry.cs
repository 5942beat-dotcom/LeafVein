using System;
using System.Collections.Generic;
using System.Linq;
using System.Diagnostics;
using System.IO;
using System.IO.Pipes;
using System.Security.AccessControl;
using System.Security.Principal;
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
        internal string Client { get { return exe; } }
        internal string Runtime { get { return node; } }
        internal bool MeterEnabled { get { return !String.IsNullOrEmpty(usage); } }
        internal bool UsageAccessDenied { get; private set; }
        internal string RunId { get; set; }
        internal bool OpeningPending { get; set; }
        internal bool Relayed { get; private set; }
        internal Action<string> Observer { get; set; }
        void Signal(string stage) { if (Observer != null) Observer(stage); }
        string usage, firstRun;
        string startedState;
        public bool LogUnavailable { get; private set; }
        public bool IdentityUnavailable { get; private set; }
        readonly string home, folder, node, entry, exe;
        readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 1024, RecursionLimit = 3 };
        const string NodeDigest = "48D1892809AC34D21AED7B21B3FBF6D6A4273B34A6637215E02F2D8FCEFCB38E";
        static readonly Regex Token = new Regex(@"\A[0-9a-f]{32}\z");
        const string NoOwner = "已有 ChatGPT 在运行，无法确认它是本次叶脉打开的窗口。请先保存工作、等任务完成，再从原版托盘退出后重试。";
        internal const string EarlyExit = "工作区连接完成前，ChatGPT 已退出。叶脉没有再开第二个窗口。";
        const string Incomplete = "未确认原版工作区连接。请保留正在进行的任务，检查 ChatGPT 的启动提示。未改用独立窗口。";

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
            try { exe = WorkspaceStore.Resolve(); }
            catch (Exception error) { error.Data["ResolveClient"] = true; throw; }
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
            internal bool alias, relay;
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
                        alias = obj.ContainsKey("alias") && (bool)obj["alias"],
                        relay = obj.ContainsKey("relay") && (bool)obj["relay"] };
                    if (!Token.IsMatch(reply.launch) || (reply.id != "" && !Token.IsMatch(reply.id)) ||
                        reply.app <= 0 || reply.watcher <= 0 ||
                        !Regex.IsMatch(reply.state, @"\A(active|pending|paused|exited|failed|unsaved|onboarding|hidden)\z"))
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
            var output = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None);
            try {
                using (output)
                using (var writer = new StreamWriter(output,new UTF8Encoding(false))) writer.Write(value);
                Launcher.CheckPath(path);
                if (File.Exists(path)) File.Replace(temp, path, null);
                else File.Move(temp, path);
            } finally { if (File.Exists(temp)) File.Delete(temp); }
        }

        // A log is optional. Never substitute an older log for the current result.
        void RecordLog(string value) {
            if (LogUnavailable) return;
            try { WriteLocal("errors.log", value); }
            catch (IOException) { LogUnavailable=true; }
            catch (UnauthorizedAccessException) { LogUnavailable=true; }
            catch (System.Security.SecurityException) { LogUnavailable=true; }
        }

        void CheckRelayStorage(string launch) {
            string path=Path.Combine(folder,"status.json");
            string probe=path+"."+launch+".host";
            try {
                Launcher.CheckPath(path);
                Launcher.CheckPath(probe);
                if (File.Exists(path)) {
                    if ((File.GetAttributes(path) & FileAttributes.ReadOnly) != 0) throw new IOException();
                    using (File.Open(path,FileMode.Open,FileAccess.Write,FileShare.ReadWrite | FileShare.Delete)) {}
                }
                using (var file=new FileStream(probe,FileMode.CreateNew,FileAccess.Write,FileShare.None,1,FileOptions.DeleteOnClose))
                    file.WriteByte(1);
            } catch (Exception ex) {
                if (!(ex is IOException || ex is UnauthorizedAccessException || ex is System.Security.SecurityException)) throw;
                Fail("LV-W-STORAGE");
            }
        }

        // A short-lived listener only for a helper denied filesystem writes.
        // Reserve it before exposing the request ID. The helper supplies one
        // state byte, never a path, PID, command, request ID or launch target.
        sealed class Receipt : IDisposable {
            NamedPipeServerStream pipe;
            Task<int> read;
            readonly byte[] data = new byte[1];
            internal Reply LastSaved;
            internal bool Enabled { get { return pipe != null; } }

            [DllImport("kernel32.dll", SetLastError=true)]
            static extern bool GetNamedPipeClientProcessId(Microsoft.Win32.SafeHandles.SafePipeHandle handle, out int pid);

            internal void Start(string launch, string id, int watcher) {
                if (!Token.IsMatch(launch) || (id!="" && !Token.IsMatch(id)) || watcher<=0)
                    throw new IOException(NoOwner);
                var acl=new PipeSecurity();
                acl.SetAccessRuleProtection(true,false);
                acl.AddAccessRule(new PipeAccessRule(new SecurityIdentifier(WellKnownSidType.NetworkSid,null),
                    PipeAccessRights.FullControl,AccessControlType.Deny));
                using (var identity=WindowsIdentity.GetCurrent())
                    acl.AddAccessRule(new PipeAccessRule(identity.User,PipeAccessRights.ReadWrite,AccessControlType.Allow));
                pipe=new NamedPipeServerStream("LeafVein.W1."+launch+"."+(id==""?"start":id),
                    PipeDirection.InOut,1,PipeTransmissionMode.Byte,PipeOptions.Asynchronous,64,64,acl);
                read=Connect(watcher);
            }

            async Task<int> Connect(int watcher) {
                await pipe.WaitForConnectionAsync().ConfigureAwait(false);
                int peer;
                if (!GetNamedPipeClientProcessId(pipe.SafePipeHandle,out peer) || peer!=watcher)
                    throw new IOException(NoOwner);
                return await pipe.ReadAsync(data,0,1).ConfigureAwait(false);
            }

            string terminal;
            internal string Poll() {
                if (terminal!=null) return terminal;
                if (!read.IsCompleted) return null;
                if (read.GetAwaiter().GetResult()!=1) throw new IOException(Incomplete);
                string state;
                switch ((char)data[0]) {
                    case 'P': state="pending"; break;
                    case 'A': state="active"; break;
                    case 'U': state="unsaved"; break;
                    case 'L': state="onboarding"; break;
                    case 'H': state="hidden"; break;
                    case 'S': state="paused"; break;
                    case 'E': return terminal="exited";
                    case 'F': return terminal="failed";
                    default: throw new IOException(Incomplete);
                }
                read=pipe.ReadAsync(data,0,1);
                return state;
            }

            // The verified watcher can exit with pending transitions still in
            // the pipe. Drain only this connection, with one shared deadline.
            internal bool ReadExit() {
                var timer=Stopwatch.StartNew();
                while (terminal==null) {
                    int remaining=1500-(int)timer.ElapsedMilliseconds;
                    if (remaining<=0 || (!read.IsCompleted && Task.WaitAny(new Task[] {read},remaining)<0))
                        return false;
                    Poll();
                }
                return terminal=="exited";
            }
            public void Dispose() { if (pipe!=null) pipe.Dispose(); }
        }

        static bool SameReceipt(Reply actual, Reply expected) {
            return actual!=null && actual.launch==expected.launch && actual.app==expected.app &&
                actual.watcher==expected.watcher && actual.alias==expected.alias && actual.relay==expected.relay &&
                actual.id==expected.id && actual.state==expected.state;
        }

        // A reader may briefly prevent atomic replacement. Never retry access
        // denial, invalid data, a path refusal, or a change of ownership.
        static void WaitForReader(Exception error, Stopwatch timer, int delay, Process app, string message) {
            var io=error.GetBaseException() as IOException;
            int remaining=2032-(int)timer.ElapsedMilliseconds;
            if (io==null || (io.HResult!=unchecked((int)0x80070020) && io.HResult!=unchecked((int)0x80070021)) ||
                delay>1024 || remaining<=0)
                throw new IOException(message+"诊断码 LV-W-STATUS",error);
            if (app.WaitForExit(Math.Min(delay,remaining))) throw new IOException(NoOwner);
        }

        Reply Receive(Receipt channel, Reply owner, string id, Process app) {
            if (!channel.Enabled) return ReadReply();
            var state=channel.Poll();
            if (state==null) return null;
            var reply=new Reply { launch=owner.launch, id=id, state=state, app=owner.app,
                                  watcher=owner.watcher, alias=owner.alias, relay=true };
            // Closing bytes are diagnostic only. Never persist them as a live
            // acknowledgement or use them to authorize a control request.
            if (state=="exited" || state=="failed") {
                if (id!="") throw new IOException(Incomplete);
                return reply;
            }
            // Only the first startup receipt can supersede a previous launch.
            // A control starts from the verified file, then follows its own writes.
            var previous=channel.LastSaved ?? (id=="" ? null : owner);
            var value=json.Serialize(new {
                owner.launch, id, state, owner.app, owner.watcher, owner.alias, relay=true
            });
            var timer=Stopwatch.StartNew();
            for (int delay=16; ; delay*=2) {
                Verify(owner,app);
                try {
                    if (previous!=null && !SameReceipt(ReadReply(),previous)) break;
                    WriteLocal("status.json",value);
                    channel.LastSaved=reply;
                    return reply;
                } catch (Exception ex) {
                    if (!(ex is IOException || ex is UnauthorizedAccessException || ex is System.Security.SecurityException)) throw;
                    WaitForReader(ex,timer,delay,app,"无法保存原版工作区确认，请保留当前窗口。");
                }
            }
            throw new IOException(NoOwner);
        }

        void Verify(Reply reply, Process app) {
            if (reply == null || app.Id != reply.app || app.HasExited ||
                reply.state == "exited" || reply.state == "failed") throw new IOException(NoOwner);
            WorkspaceProcesses.VerifyOwner(exe,node,entry,reply.launch,reply.app,reply.watcher,reply.alias,limited);
            IdentityUnavailable=!WorkspaceAlias.HasIdentity(app,exe);
            if (IdentityUnavailable && reply.alias)
                throw new IOException("商店入口未获得应用身份，已停止连接。请保留当前窗口。诊断码 LV-W-IDENTITY");
            if (app.HasExited) throw new IOException(NoOwner);
        }

        internal static string Quote(string text) {
            if (String.IsNullOrWhiteSpace(text) || text.IndexOf('"') >= 0 || text.EndsWith("\\"))
                throw new IOException("启动路径无效。");
            return "\"" + text + "\"";
        }

        internal static void CleanEnvironment(ProcessStartInfo info) {
            foreach (var key in info.EnvironmentVariables.Keys.Cast<string>().ToArray()) {
                if (Regex.IsMatch(key, @"\A(?:LEAFVEIN_|DREAMSKIN_|CODEX_DREAM_SKIN_|ELECTRON_|(?:CODEX_APP_TOOLS_PIPE_PATH|NODE_OPTIONS|NODE_PATH|NODE_USE_ENV_PROXY|PSModulePath)\z)",
                    RegexOptions.IgnoreCase | RegexOptions.CultureInvariant))
                    info.EnvironmentVariables.Remove(key);
            }
        }

        internal ProcessStartInfo NodeInfo(string args) {
            var info = new ProcessStartInfo(node,args) {
                UseShellExecute=false, CreateNoWindow=true, WorkingDirectory=Path.GetDirectoryName(entry),
                RedirectStandardOutput=true, RedirectStandardError=true, RedirectStandardInput=true
            };
            CleanEnvironment(info);
            if (RunId != null && Token.IsMatch(RunId)) {
                info.EnvironmentVariables["LEAFVEIN_RUN_ID"] = RunId;
                if (OpeningPending) info.EnvironmentVariables["LEAFVEIN_OPENING_PENDING"] = "1";
            }
            info.EnvironmentVariables["LOCALAPPDATA"] = Path.GetDirectoryName(home);
            return info;
        }

        internal void CheckTheme() {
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
            return ReportedReason(errors) ?? "LV-W-INIT";
        }

        // Only a completed, empty stream permits a receipt-based diagnosis.
        // Explicit INIT, unknown text and a read timeout stay distinct from EOF.
        static string ReportedReason(Task<string> errors) {
            if (!errors.Wait(1500)) return "LV-W-INIT";
            if (errors.Result.Length==0) return null;
            string code = errors.Result.Trim();
            return Regex.IsMatch(code, @"\ALV-W-(INIT|OWNER|EXIT|HANDSHAKE|TIMEOUT|STATUS|STORAGE( (EPERM|EACCES|EEXIST|EROFS|ENOSPC|EIO|EBUSY))?|WATCH|SPAWN( (EPERM|EACCES|ENOENT)( uv=-[0-9]{1,4})?)?)\z")
                ? code : "LV-W-INIT";
        }

        // A retry is allowed only for a positively identified pre-spawn refusal.
        // No retry on an existing PID, a hand-off, slow login, or pipe failure.
        internal static bool Retryable(bool alias, int exitCode, string reason, bool sawChild, bool sawStatus) {
            return !alias && !sawChild && !sawStatus && exitCode == 0x4c56 &&
                Regex.IsMatch(reason, @"\ALV-W-SPAWN (EPERM|EACCES)( uv=-[0-9]{1,4})?\z");
        }

        static void Fail(string stage) {
            if (stage=="LV-W-EXIT") throw new IOException(EarlyExit+"诊断码 "+stage);
            if (stage.StartsWith("LV-W-STORAGE"))
                throw new IOException("工作区助手无法写入状态目录，尚未启动 ChatGPT。请检查磁盘空间和设备策略。诊断码 " + stage);
            if (stage.StartsWith("LV-W-STATUS"))
                throw new IOException("已启动 ChatGPT，但无法保存工作区状态。请保留当前窗口，勿重复启动。诊断码 " + stage);
            if (stage.StartsWith("LV-W-SPAWN"))
                throw new IOException("Windows 未能启动已验证的 ChatGPT 入口。请先从开始菜单使用原版，勿修改 WindowsApps 权限。诊断码 " + stage);
            throw new IOException(Incomplete + "\n诊断码 " + stage);
        }

        WorkspaceAlias OpenStoreAlias(string log) {
            try {
                return new WorkspaceAlias(exe);
            } catch (InvalidOperationException) {
                RecordLog(log+"LV-W-ALIAS VERIFY\n");
                throw;
            } catch (IOException) {
                RecordLog(log+"LV-W-ALIAS UNAVAILABLE\n");
                throw;
            }
        }

        bool ConfirmedExit(Receipt channel, Reply expected) {
            try {
                // A relay never consults a previous on-disk acknowledgement.
                if (channel.Enabled) return channel.ReadExit();
                var final=ReadReply();
                return final!=null && !final.relay && final.state=="exited" && final.id=="" &&
                    final.launch==expected.launch && final.watcher==expected.watcher &&
                    final.app==expected.app && final.alias==expected.alias;
            } catch (IOException) { return false; }
              catch (UnauthorizedAccessException) { return false; }
              catch (System.Security.SecurityException) { return false; }
        }

        Reply WaitForStartup(Receipt channel, Reply expected, Process app, Process watcher) {
            var timer=Stopwatch.StartNew();
            Reply latest=null;
            while (timer.ElapsedMilliseconds<46000) {
                if (watcher.WaitForExit(160)) return null;
                // The child can disappear before the watcher publishes its
                // final receipt. No live acknowledgement is usable afterwards.
                if (app.HasExited) return null;
                try {
                    var s=Receive(channel,expected,"",app);
                    // A relayed transition arrives once. Keep a confirmed
                    // pending state until the same startup deadline.
                    if (channel.Enabled) {
                        if (s!=null) latest=s;
                        else s=latest;
                    }
                    if (s==null || s.launch!=expected.launch || s.watcher!=expected.watcher || s.id!="") continue;
                    if (s.alias!=expected.alias || s.app!=expected.app || s.relay!=channel.Enabled)
                        throw new IOException(Incomplete);
                    if (s.state=="failed" || s.state=="exited") return null;
                    // A positively identified sign-in page need not wait for the
                    // theme deadline. A renderer still loading is not a login.
                    if (s.state!="active" && s.state!="unsaved" && s.state!="onboarding" &&
                        (s.state!="pending" || timer.ElapsedMilliseconds<45000)) continue;
                    Verify(s,app);
                    return s;
                } catch (Exception error) {
                    // A process may have ended during the live owner check.
                    // Only the failure path below may examine its final receipt.
                    if (!(error is IOException || error is InvalidOperationException ||
                          error is System.ComponentModel.Win32Exception) ||
                        (!watcher.HasExited && !app.HasExited)) throw;
                    return null;
                }
            }
            throw new IOException(Incomplete);
        }

        bool StartOnce(WorkspaceAlias preferred, ref string log) {
            bool alias=preferred!=null;
            if (!String.Equals(WorkspaceStore.Resolve(),exe,StringComparison.OrdinalIgnoreCase))
                throw new IOException("商店应用版本已经变化，请重新打开叶脉。");
            Signal("launch");
            var route = alias ? "ALIAS " : "DIRECT ";
            var launch = Guid.NewGuid().ToString("N");
            string args = Quote(entry)+" "+Quote(exe)+" "+launch+(alias?" --store-alias":"")+(limited?" --limited":"");
            var info = NodeInfo(args);
            if (!limited && !String.IsNullOrEmpty(usage)) info.EnvironmentVariables["LEAFVEIN_USAGE_CLI"] = usage;
            if (!String.IsNullOrEmpty(firstRun)) info.EnvironmentVariables["LEAFVEIN_FIRST_RUN"] = firstRun;
            // Caller holds the verified AppExecLink throughout this exchange.
            {
                if (WorkspaceProcesses.FindRoot(exe) != 0) throw new IOException(NoOwner);
                RecordLog(log+route+"LV-W-INIT\n");
                using (var channel=new Receipt())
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
                    if (hello.Result=="RELAY") {
                        CheckRelayStorage(launch);
                        channel.Start(launch,"",watcher.Id);
                        if (WorkspaceProcesses.FindRoot(exe)!=0) throw new IOException(NoOwner);
                        watcher.StandardInput.BaseStream.WriteByte(0x52);
                        watcher.StandardInput.BaseStream.Flush();
                        hello=watcher.StandardOutput.ReadLineAsync();
                        if (!hello.Wait(12000)) {
                            watcher.StandardInput.Close();
                            throw new IOException(Incomplete);
                        }
                    }
                    if (hello.Result == null) {
                        if (!watcher.WaitForExit(1500)) throw new IOException(Incomplete);
                        var reason=Reason(errors);
                        log += route + reason + "\n";
                        RecordLog(log);
                        var status=ReadReply();
                        if (Retryable(alias,watcher.ExitCode,reason,false,status!=null && status.launch==launch))
                            return false;
                        Fail(reason);
                    }
                    int pid;
                    if (!Int32.TryParse(hello.Result, out pid) || pid <= 0 || watcher.HasExited)
                        throw new IOException(Incomplete);
                    RecordLog(log+route+"LV-W-OWNER\n");
                    using (var app = Process.GetProcessById(pid)) {
                        var expected = new Reply { launch=launch,id="",state="pending",app=pid,watcher=watcher.Id,alias=alias };
                        Verify(expected,app);
                        Signal("connect");
                        // Release the handshake only after verifying this exact child.
                        watcher.StandardInput.BaseStream.WriteByte(0x59);
                        watcher.StandardInput.Close();
                        RecordLog(log+route+"LV-W-HANDSHAKE\n");
                        var s=WaitForStartup(channel,expected,app,watcher);
                        if (s==null || watcher.HasExited || app.HasExited) {
                            // Let this helper finish its closing receipt (the file
                            // writer can retry for ~2 s), not the full login wait.
                            if (!watcher.WaitForExit(3000)) throw new IOException(Incomplete);
                            var reason=ReportedReason(errors);
                            if (reason==null)
                                reason=watcher.ExitCode==0 && app.HasExited && ConfirmedExit(channel,expected)
                                    ? "LV-W-EXIT" : "LV-W-INIT";
                            RecordLog(log+route+reason+"\n");
                            Fail(reason);
                        }
                        WorkspaceProcesses.RememberWorkWindow(app);
                        Relayed=channel.Enabled;
                        if (channel.Enabled) log+="LV-W-RELAY\n";
                        RecordLog(log+(alias ? "LV-W-ALIAS " + s.state.ToUpperInvariant()+"\n" : ""));
                        startedState=s.state=="onboarding" ? "pending" : s.state;
                        return true;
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
                string receipt=null;
                if (action=="Open")
                    WorkspaceProcesses.WakeWorkWindow(app,()=>receipt=SendControl(s,app,action,true));
                return receipt ?? SendControl(s,app,action,false);
            }
        }

        void PublishRequest(Reply owner, Process app, string value) {
            const string name="request.json";
            string path=Path.Combine(folder,name);
            Launcher.CheckPath(path);
            var stamp=File.GetLastWriteTimeUtc(path);
            var timer=Stopwatch.StartNew();
            for (int delay=16; ; delay*=2) {
                try {
                    WriteLocal(name,value);
                    return;
                } catch (Exception ex) {
                    if (!(ex is IOException || ex is UnauthorizedAccessException || ex is System.Security.SecurityException)) throw;
                    WaitForReader(ex,timer,delay,app,"无法发送工作区请求，请保留当前窗口。");
                }
                // Keep the original pipe and ID. A newer command or a changed
                // receipt must not be overwritten by this delayed request.
                Verify(owner,app);
                Launcher.CheckPath(path);
                if (File.GetLastWriteTimeUtc(path)!=stamp || !SameReceipt(ReadReply(),owner))
                    throw new IOException(NoOwner);
            }
        }

        string SendControl(Reply s, Process app, string action, bool fromTray) {
            using (var channel=new Receipt()) {
                string id=Guid.NewGuid().ToString("N");
                string command=action=="Restore"?"pause":action=="Check"?"check":"resume";
                if (s.relay) channel.Start(s.launch,id,s.watcher);
                PublishRequest(s,app,json.Serialize(new {launch=s.launch,id=id,action=command,fromTray=fromTray}));
                var wait=Stopwatch.StartNew();
                bool received=false;
                while (!app.WaitForExit(160) && wait.ElapsedMilliseconds<11500) {
                    var ack=Receive(channel,s,id,app);
                    if (channel.Enabled && ack==null) continue;
                    if (ack==null || ack.launch!=s.launch || ack.app!=s.app || ack.watcher!=s.watcher || ack.alias!=s.alias)
                        throw new IOException(NoOwner);
                    if (ack.id!=id) continue;
                    received=true;
                    if (ack.state=="hidden" && fromTray) {
                        Verify(ack,app);
                        throw new WorkspaceProcesses.WindowUnavailable();
                    }
                    if (ack.state=="pending" || ack.state=="onboarding") {
                        if (action!="Open") continue;
                        Verify(ack,app);
                        return "pending";
                    }
                    if (ack.state=="paused" && action=="Check") {
                        Verify(ack,app);
                        return "paused";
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
            var version = FileVersionInfo.GetVersionInfo(typeof(WorkspaceEntry).Assembly.Location).ProductVersion;
            ((TextBlock)form.FindName("Section")).Text="兼容启动  ·  "+version;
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
            FirstRun.Attach(form, "Limited");
            secondary.Visibility=Visibility.Visible;
            secondary.IsCancel=true;
            secondary.Content="取消";
            return form;
        }

        void MarkUsageDenied() { UsageAccessDenied = true; }

        // Both desktop modes use the same consent gate and validated physical path.
        internal string UsageClient(bool consent) {
            UsageAccessDenied = false;
            return WorkspaceStore.UsageCli(exe, consent, Launcher.CheckPath, MarkUsageDenied);
        }

        static Task<string> VerifyUsageAsync(string client, string cli, bool limited, Action denied) {
            if (String.IsNullOrEmpty(cli)) return Task.FromResult<string>(null);
            string allowed=Path.Combine(Path.GetDirectoryName(client),@"resources\codex.exe");
            if (limited || !String.Equals(cli,allowed,StringComparison.OrdinalIgnoreCase))
                throw new IOException("额度查询组件不属于当前安装。");
            // Recheck before hand-off. If the optional component changed or
            // became unreadable, start with no reader. Core checks still fail closed.
            return Task.Run(() => {
                try { WorkspaceStore.VerifySignature(allowed); }
                catch (InvalidOperationException error) {
                    if (WorkspaceStore.AccessDenied(error)) denied();
                    return null;
                }
                return allowed;
            });
        }

        void PrepareLaunch(string cli) {
            // The theme checker has no CLI access. Overlap the native signature
            // recheck with that process, joining even if the theme is refused.
            var verification = VerifyUsageAsync(exe,cli,limited,MarkUsageDenied);
            try {
                Directory.CreateDirectory(folder);
                Launcher.CheckPath(folder);
                CheckTheme();
            } finally {
                usage = verification.GetAwaiter().GetResult();
            }
        }

        public string StartPrepared(string cli, string preferences = null) {
            firstRun = preferences;
            PrepareLaunch(cli);
            string log="";
            Relayed=false;
            LogUnavailable=false;
            using (var preferred=WorkspaceAlias.Preferred(exe)) {
                if (!StartOnce(preferred,ref log))
                    using (var retry=OpenStoreAlias(log)) StartOnce(retry,ref log);
            }
            return startedState;
        }

        internal void Open(string package) {
            limited=true;
            int pid=OwnedProcess();
            string state;
            if (pid!=0) state=Control(pid,"Open");
            else {
                var welcome = Welcome();
                if (welcome.ShowDialog()!=true) return;
                WorkspaceTheme.Prepare(package,home);
                state=StartPrepared(null, ((FirstRun)welcome.FindName("FirstRun")).Selection);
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
