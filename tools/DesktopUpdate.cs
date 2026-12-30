using System;
using System.Diagnostics;
using System.IO;
using System.Management;
using System.Reflection;
using System.Text;
using System.Threading;
using LeafCore;

namespace LeafVein {
    // The host is the only component allowed to inspect Windows ownership,
    // start a verified program, prompt the user or contact the release service.
    // Normal startup never fetches a manifest or contacts the network.
    internal sealed class DesktopUpdate {
        static readonly Assembly Self=typeof(DesktopUpdate).Assembly;
        const string Gate=@"Local\LeafVein.Update.Switch";
        readonly string local,home;
        UpdateStore store;
        UpdateEngine engine;
        UpdatePlan plan;
        string trial;
        bool completed;
        internal bool Linked {get{return plan!=null;}}
        internal DesktopUpdate(string local) {
            this.local=local;
            home=Path.Combine(local,"LeafVein");
        }

        internal static string PublicKey() {
            using (var stream=Self.GetManifestResourceStream("LeafVein.UpdateKey")) {
                if (stream==null) return null;
                if (stream.Length<128 || stream.Length>16384) throw new InvalidDataException();
                using (var reader=new StreamReader(stream,Encoding.ASCII,false)) return reader.ReadToEnd();
            }
        }
        static void Note(string heading,string detail) {
            var window=Launcher.Notice(heading,detail,false);
            ((System.Windows.Controls.TextBlock)window.FindName("Section")).Text="版本更新";
            window.ShowDialog();
        }
        void Failure() {
            string helper="";
            try {
                if (plan!=null && File.Exists(store.Helper(plan.Id)))
                    helper="\n\n恢复工具\n"+store.Helper(plan.Id);
            } catch (Exception) {}
            Note("未能完成更新","请先保留原目录与正在使用的窗口，检查发行文件、磁盘空间和文件占用。"+
                "如已开始切换，可在正常退出 ChatGPT 后打开恢复工具。诊断码 LV-UPDATE"+helper);
        }
        static bool Under(string file,string root) {
            return !String.IsNullOrEmpty(root) && file.StartsWith(root.TrimEnd('\\')+"\\",StringComparison.OrdinalIgnoreCase);
        }

        bool Idle(bool isolated) {
            try {
                string client=WorkspaceStore.Resolve();
                WorkspaceProcesses.RequireNone(client);
                var mode=new DesktopPreferences(home).Mode;
                if (isolated || mode=="Isolated") if (!IsolatedPeer.Free()) return false;
                int session;
                using (var current=Process.GetCurrentProcess()) session=current.SessionId;
                // Helpers only count if running out of a participating package.
                // Do not read their command lines, environment or profile.
                string filter="SELECT ExecutablePath FROM Win32_Process WHERE SessionId="+session+
                    " AND (Name='node.exe' OR Name='LeafVein.Tray.exe' OR Name='LeafVein.Audio.exe')";
                using (var query=new ManagementObjectSearcher(filter))
                using (var rows=query.Get()) {
                    foreach(ManagementObject row in rows) using(row) {
                        var path=row["ExecutablePath"] as string;
                        if (String.IsNullOrEmpty(path) || Under(path,plan.Previous.Folder) || Under(path,plan.Candidate.Folder))
                            return false;
                    }
                }
                return true;
            } catch(Exception) {return false;}
        }
        static Process Start(string image,string arguments) {
            var start=new ProcessStartInfo(UpdateStore.Canonical(image),arguments) {
                WorkingDirectory=Path.GetDirectoryName(image),UseShellExecute=false,CreateNoWindow=true
            };
            WorkspaceEntry.CleanEnvironment(start);
            var child=Process.Start(start);
            if (child==null) throw new IOException();
            return child;
        }

        internal static string ToolArgument(string[] args) {
            string cmd=Launcher.Command(args);
            if (cmd=="Open") return "";
            if (args.Length==1 && (cmd=="Settings" || cmd=="Check" || cmd=="Pause" || cmd=="Apply" ||
                cmd=="Default" || cmd=="Shortcuts" || cmd=="Migration")) return args[0];
            throw new InvalidDataException();
        }
        bool OnImage(UpdateImage image) {
            return DesktopHost.Version==image.Version &&
                (UpdateStore.Same(image.Entry,Self.Location) || (image.Folder!=null &&
                UpdateStore.Same(Path.Combine(image.Folder,"LeafVein.exe"),Self.Location)));
        }
        void Agent() {
            string recovery=store.Helper(plan.Id);
            if (!store.IsCurrent(plan) || UpdateTree.HashFile(recovery,false)!=plan.HelperHash)
                throw new InvalidDataException();
            using (var self=Process.GetCurrentProcess())
            using (Start(recovery,"--activate "+self.Id+"-"+self.StartTime.ToFileTimeUtc())) {}
        }
        bool InRecovery() {
            if (!UpdateStore.Same(Path.GetFileName(Self.Location),UpdateStore.HelperName)) return false;
            string parent=Path.GetFileName(Path.GetDirectoryName(Self.Location));
            if (!UpdateStore.ValidId(parent) || !UpdateStore.Same(store.Helper(parent),Self.Location)) return false;
            plan=store.Read(parent);
            if (!store.IsCurrent(plan) || UpdateTree.HashFile(Self.Location,false)!=plan.HelperHash)
                throw new InvalidDataException();
            return true;
        }

        // Deciding where the entry goes has no UI or process side effects.
        // A warm activation must reuse the verified owner. The recovery tool
        // is the only path that can actually replace a version.
        internal string Destination(string[] args) {
            plan=store.Find(Self.Location);
            if (args.Length==3 && args[0]=="--update-trial") {
                if (plan==null || plan.Id!=args[1] || plan.Trial!=args[2] ||
                    plan.Phase!="trial" || !OnImage(plan.Candidate)) throw new InvalidDataException();
                engine.Verify(plan);
                trial=plan.Trial;
                return "trial";
            }
            if (plan==null) return "here";
            bool opening=ToolArgument(args).Length==0;
            switch(plan.Phase) {
                case "ready":
                    if (opening && engine.Idle(plan)) return "activate";
                    break;
                case "failed": case "undo": case "revert": case "revert-login": case "revert-trial": case "moving":
                    return opening && engine.Idle(plan) ? "activate" : "busy";
                case "trial": return "confirming";
                case "login": case "confirmed": case "restored": break;
                default: throw new InvalidDataException();
            }
            bool next=plan.Phase=="confirmed" || plan.Phase=="login";
            if (!OnImage(next?plan.Candidate:plan.Previous)) return next?"candidate":"previous";
            if (plan.Phase=="login" && opening) trial=plan.Trial;
            return "here";
        }

        internal bool Route(ref string[] args,out int code) {
            code=1;
            try {
                bool checking=args.Length==1 && args[0]=="--updates";
                string key=PublicKey();
                if (key==null) {
                    if (!checking) return false;
                    Note("检查更新","当前构建未配置发行验证公钥。请使用已核实的本地安装包，或等待正式发行。");
                    code=0;
                    return true;
                }
                store=new UpdateStore(home);
                engine=new UpdateEngine(store,key,Idle,root=>new DriveInfo(root).AvailableFreeSpace,null);
                if (InRecovery()) {code=Recover(args);return true;}
                if (checking) {
                    code=Launcher.RunWithGate(@"Local\LeafVein.Update.Dialog",
                        (title,reason)=>Note("检查更新","请先查看已打开的更新窗口。"),Check);
                    return true;
                }
                string destination=Destination(args);
                switch(destination) {
                    case "here": return false;
                    case "trial": args=new string[0];return false;
                    case "activate": Agent();code=0;return true;
                    case "busy":
                        Note("等待正常退出","请先从 ChatGPT 托盘正常退出，稍后再从原入口打开。未强制结束程序。");
                        return true;
                    case "confirming":
                        Note("正在确认新版本","请先查看正在打开的工作区。若上次启动意外中断，请在正常退出后打开恢复工具。\n\n"+store.Helper(plan.Id));
                        return true;
                    case "candidate":
                    case "previous":
                        using(Start(engine.VerifiedEntry(plan,destination=="candidate"),ToolArgument(args))) {}
                        code=0;return true;
                    default: throw new InvalidDataException();
                }
            } catch (Exception) { Failure();return true; }
        }

        internal void Opened(string package,string token,string mode,string state) {
            if (engine==null) return;
            if (trial!=null && !completed && state!="settings") {
                // A cancelled preparation or wizard has already verified the
                // candidate. Await the next explicit open, without confirming
                // a working session or having the agent launch the old app.
                engine.Report(plan,trial,package,state=="cancelled"?"waiting":state);
                completed=true;
            }
            if (state!="pending" && state!="active" && state!="unsaved") return;
            // This is optional local update routing. Never fail workspace
            // startup if the update journal cannot be written.
            try {
                var owner=new UpdateRun {Run=token,Entry=Self.Location,Folder=package,
                    Version=DesktopHost.Version,Format=DesktopHost.Format,Isolated=mode=="Isolated"};
                if (owner.Format=="zip") {
                    UpdateRun source=store.Original(package);
                    if (source!=null && source.Version==owner.Version) {
                        owner.Entry=source.Entry;
                        owner.Format="exe";
                    }
                }
                store.Remember(owner);
            } catch(Exception) {}
        }
        internal void Finished(int exitCode) {
            if (trial==null || completed || exitCode==0 || plan.Phase!="trial") return;
            try {engine.Report(plan,trial,null,"failed");} catch(Exception) {}
        }

        static byte[] Download(string asset,long limit,CancellationToken cancel) {
            using (var output=new MemoryStream()) {
                UpdateTransfer.Download("latest",asset,output,limit,cancel,null);
                return output.ToArray();
            }
        }
        sealed class CheckProblem : Exception {
            internal CheckProblem(string advice) : base(advice) {}
        }
        // Use only the request stage to classify failures. Never show a
        // redirected URL, a server response or a local path in the dialog.
        internal static UpgradeManifest ReadOffer(UpdateEngine source, string format,
                Func<string,long,byte[]> read, out byte[] data, out byte[] signature) {
            data=null;
            try {
                data=read("LeafVein.updates",65536);
                signature=read("LeafVein.updates.sig",2048);
            } catch (UpdateTransfer.MissingAsset) {
                if (data==null) throw new CheckProblem("GitHub 最新发行版尚未提供应用内更新清单。可以继续使用当前版本，稍后再检查。");
                throw new CheckProblem("GitHub 发行页缺少更新清单的签名。已停止更新，请稍后再检查。");
            } catch (IOException) {
                throw new CheckProblem("未能从 GitHub 读取更新信息。请检查网络连接，稍后重试。");
            }
            try {
                return source.Inspect(data,signature,format);
            } catch (System.Security.Cryptography.CryptographicException) {
                throw new CheckProblem("更新签名验证失败。已停止更新，请勿手动安装来源不明的文件。");
            } catch (InvalidDataException) {
                throw new CheckProblem("更新清单无效或无匹配的安装包。已停止更新，请稍后再检查。");
            }
        }
        int Check() {
            try {
                UpdateTransfer.ConfigureTransport();
                string dir=Path.GetDirectoryName(Self.Location);
                UpdateRun owner;
                try { owner=store.Owner(Environment.GetEnvironmentVariable("LEAFVEIN_RUN_ID"),dir); }
                catch (InvalidDataException) {
                    throw new CheckProblem("无法确认当前窗口的启动入口。请在方便时从托盘正常退出 ChatGPT，再从叶脉原入口打开后检查。");
                }
                plan=store.Find(owner.Entry);
                if (plan!=null) {
                    if (plan.Phase=="ready") {
                        string response=UpdatePrompt.Options("更新已准备好",
                            "下次正常退出后打开原入口，将启用 "+plan.Candidate.Version+"。\n\n恢复工具\n"+store.Helper(plan.Id),
                            "立即重启…","取消这次更新");
                        if (response=="primary" && UpdatePrompt.ConfirmRestart(null)) return Restart();
                        if (response=="alternate" && DesktopHost.Confirm("取消待启用的更新？",
                            "现有程序和个人设置将保留。","取消更新","继续保留")) {
                            engine.Cancel(plan);
                            Note("已取消更新","下次打开将继续使用 "+plan.Previous.Version+"。");
                        }
                        return 0;
                    }
                    if (plan.Phase=="confirmed") {
                        string response=UpdatePrompt.Options("更新与恢复",
                            "当前版本  "+owner.Version+"\n上一个版本  "+plan.Previous.Version+
                            "\n\n仅还原程序，保留你后来修改的设置。","检查新版本","回退…");
                        if (response=="cancel") return 0;
                        if (response=="alternate") return AskRollback();
                    } else if (plan.Phase!="restored") {
                        Note("上次更新仍待确认","请先完成登录，再从原入口打开一次以确认主题。若需要还原，请在正常退出后打开恢复工具。\n\n"+store.Helper(plan.Id));
                        return 0;
                    }
                }
                byte[] data=null,signature=null;
                UpgradeManifest offer=null;
                if (!UpdatePrompt.Progress("正在检查更新",(token,progress)=>{
                    offer=ReadOffer(engine,owner.Format,(name,limit)=>Download(name,limit,token),
                        out data,out signature);
                },0)) return 0;
                if (!offer.IsNewerThan(owner.Version)) {
                    Note("检查更新","当前版本 "+owner.Version+"，暂无适用的新版本。");
                    return 0;
                }
                string choice=UpdatePrompt.Offer(owner.Version,offer.Version,DesktopHost.Edition,
                    owner.Format,offer.Changes,offer.Size);
                if (choice=="cancel") return 0;
                bool finished=UpdatePrompt.Progress("正在准备更新",(token,progress)=>{
                    plan=engine.Stage(owner,data,signature,(asset,output)=>
                        UpdateTransfer.Download("v"+asset.Version,asset.FileName,output,asset.Size,token,progress),token);
                },offer.Size);
                if (plan==null || plan.Phase!="ready") return 0;
                // Cancellation may reach the dialog just after registration.
                // Recheck the same pending request before removing its files.
                if (!finished) {engine.Cancel(plan);return 0;}
                if (choice=="restart") return Restart();
                Note("更新已准备好","当前工作不会中断。正常退出 ChatGPT 后从原入口打开，即可使用 "+offer.Version+"。\n\n恢复工具\n"+store.Helper(plan.Id));
                return 0;
            } catch(CheckProblem issue) {
                Note("检查更新","当前版本 "+DesktopHost.Version+"\n\n"+issue.Message);
                return 0;
            } catch(Exception) {Failure();return 1;}
        }
        void RollbackUnavailable() {
            Note("已保留 "+plan.Candidate.Version,
                "暂时无法恢复 "+plan.Previous.Version+"。请检查旧版程序是否完整、是否仍在原位置，以及是否被其他程序占用。个人设置保持不变。");
        }
        int AskRollback() {
            if (!DesktopHost.Confirm("回退到 "+plan.Previous.Version+"？",
                "只恢复上一个程序版本，保留个人偏好。仍有任务时请先完成工作，再从 ChatGPT 托盘正常退出。","确认回退","保留当前版本")) return 0;
            if (!engine.RequestRollback(plan)) {RollbackUnavailable();return 0;}
            if (engine.Idle(plan)) Agent();
            else Note("已安排回退","正常退出后从原入口打开，将尝试恢复上个版本。");
            return 0;
        }
        int Restart() {
            if (UpdatePrompt.Progress("等待 ChatGPT 正常退出",(cancel,report)=>{
                for(int i=0;i<30;i++){
                    cancel.ThrowIfCancellationRequested();
                    if (engine.Idle(plan)) return;
                    if (cancel.WaitHandle.WaitOne(1000)) cancel.ThrowIfCancellationRequested();
                }
            },0) && engine.Idle(plan)) Agent();
            else Note("保留待更新版本","未确认程序和助手均已退出，或已取消立即重启。下次正常启动时再检查。");
            return 0;
        }
        static bool ParentExited(string value) {
            string[] fields=value.Split('-');
            int pid;
            long stamp;
            if (fields.Length!=2 || !int.TryParse(fields[0],out pid) || pid<=0 ||
                !long.TryParse(fields[1],out stamp) || stamp<=0) return false;
            try {
                using (var process=Process.GetProcessById(pid))
                    return process.StartTime.ToFileTimeUtc()!=stamp || process.WaitForExit(12000);
            } catch (ArgumentException) {return true;}
              catch (InvalidOperationException) {return true;}
        }
        string Switch() {
            using (var gate=new Mutex(false,Gate))
            using (var lifecycle=new Mutex(false,@"Local\LeafVein-Lifecycle-v1")) {
                bool first=false,second=false;
                try {
                    try {first=gate.WaitOne(0);}catch(AbandonedMutexException){first=true;}
                    if (!first) return "busy";
                    try {second=lifecycle.WaitOne(2500);}catch(AbandonedMutexException){second=true;}
                    if (!second) return "busy";
                    plan=store.Read(plan.Id);
                    try {return engine.Advance(plan);}
                    catch {
                        if (plan.Phase!="moving") throw;
                        // A missing or corrupt staged tree must not strand a
                        // valid previous directory under its backup name.
                        engine.RequestRollback(plan);
                        return engine.Advance(plan);
                    }
                } finally {
                    if(second) lifecycle.ReleaseMutex();
                    if(first) gate.ReleaseMutex();
                }
            }
        }
        int Recover(string[] args) {
            if (args.Length==0) {
                if (plan.Phase=="restored") {
                    if (!DesktopHost.Confirm("已恢复 "+plan.Previous.Version,"从原入口打开上一个可用版本。","打开","取消")) return 0;
                    using(Start(engine.VerifiedEntry(plan,false),"")){}
                    return 0;
                }
                if (!DesktopHost.Confirm("恢复上个可用版本？","将核对 "+plan.Previous.Version+
                    " 的文件和原位置。请先从 ChatGPT 托盘正常退出。个人设置会保留。","核对并恢复","取消")) return 0;
                if (!engine.Idle(plan)) {
                    Note("尚未退出","请等程序和助手正常退出后再尝试。");return 0;
                }
                if (!engine.RequestRollback(plan)) {RollbackUnavailable();return 0;}
            } else if (args.Length!=2 || args[0]!="--activate" || !ParentExited(args[1])) return 1;
            string result=Switch();
            if (result=="kept") {
                RollbackUnavailable();
                if (args.Length!=0 && plan.Phase!="trial") using(Start(engine.VerifiedEntry(plan,true),"")){}
                return 0;
            }
            if (result=="wait" || result=="busy") {
                Note("暂未切换版本","原窗口和任务会保留。请先正常退出，再从原入口打开。");
                return 0;
            }
            if (result=="trial") {
                try {
                    using(var child=Start(engine.VerifiedEntry(plan,true),"--update-trial "+plan.Id+" "+plan.Trial)) {
                        // Login or an open setup dialog is not a failed boot.
                        if (!child.WaitForExit(180000)) return 0;
                    }
                } catch(Exception) {
                    plan=store.Read(plan.Id);
                    if (plan.Phase!="trial") throw;
                }
                plan=store.Change(()=>{
                    var latest=store.Read(plan.Id);
                    store.Current(latest);
                    if (latest.Phase=="trial") store.Write(latest,"failed");
                    return latest;
                });
                if (plan.Phase=="confirmed" || plan.Phase=="login") return 0;
                if (plan.Phase!="failed") return 1;
                result=Switch();
                if (result!="restored") {
                    Note("新版尚未确认","请保留当前窗口。等 ChatGPT 正常退出后再打开原入口，叶脉会尝试恢复上版。");
                    return 1;
                }
            }
            if (result!="restored") throw new InvalidDataException();
            Note("已恢复 "+plan.Previous.Version,"程序已还原，个人设置保持不变。");
            using(Start(engine.VerifiedEntry(plan,false),"")){}
            return 0;
        }
    }
}
