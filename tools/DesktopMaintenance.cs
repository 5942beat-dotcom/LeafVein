using System;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Win32;

namespace LeafVein {
    internal sealed partial class DesktopHost {
        bool offerMigration;
        string themeAction, imageFile;

        internal static string Status(string mode,bool restore,Func<int> owner,
            Func<int,string,string> control,Func<bool,bool,string> isolated) {
            // Installations older than the launch mode record had only the
            // isolated window. Diagnosing one must never start a client.
            if (mode==null || mode=="Isolated") return isolated(!restore,restore);
            if (mode!="Workspace") throw new InvalidDataException();
            int pid=owner();
            if (pid==0) return "absent";
            string state=control(pid,restore?"Restore":"Check");
            if (state=="paused" || (!restore && state=="active")) return state;
            throw new IOException("未能核实工作区的主题状态。");
        }

        string Status(bool restore) {
            return Status(preferences.Mode,restore,workspace.OwnedProcess,workspace.Control,
                (verify,exit)=>{
                    separate=new IsolatedEntry(package,home,workspace);
                    return separate.Inspect(verify,exit);
                });
        }

        int Inspect(bool restore) {
            trace.Context(preferences.Mode,null);
            trace.Step("owner");
            string state=Status(restore);
            string body;
            switch (state) {
                case "active": body="已核实工作区与叶脉主题。"; break;
                case "paused": body="已暂停主题。ChatGPT 窗口仍保留，再次打开叶脉可恢复主题。"; break;
                case "exited": body="独立窗口已退出。"; break;
                case "retained": body="已保留独立窗口。"; break;
                case "absent": body="当前没有运行中的叶脉窗口。"; break;
                case "pending": body="请先完成登录并进入工作区，再次检查主题。"; break;
                case "unsaved": body="窗口已打开，启动选项尚未保存。请查看工作区提示。"; break;
                default: throw new IOException();
            }
            if (workspace.IdentityUnavailable)
                body+="\n当前窗口缺少商店应用身份，Skydive 可能不可用。请检查应用执行别名 chatgpt-desktop.exe。诊断码 LV-W-IDENTITY";
            if (!restore && separate!=null && separate.LogUnavailable)
                body+="\n独立窗口助手已跳过日志输出，旧日志可能属于上次启动。诊断码 LV-I-LOG "+separate.LogStatus;
            Launcher.Notice(restore?"还原结果":"叶脉检查",Version+"  ·  "+(Voice?"三语版":"纯音效版")+"\n\n"+body,false).ShowDialog();
            return restore || state=="active" ? 0 : 1;
        }

        int EditTheme(string action) {
            if (action=="Apply") {
                var select=new OpenFileDialog {
                    Title="选择叶脉壁纸", CheckFileExists=true, Multiselect=false,
                    Filter="图片 (*.png, *.jpg, *.jpeg)|*.png;*.jpg;*.jpeg"
                };
                if (select.ShowDialog()!=true) return 0;
                imageFile=select.FileName;
            } else if (action!="Default") throw new InvalidDataException();
            themeAction=action;
            return Execute("Open");
        }

        internal static string WithImage(string package,string home,string image,bool useDefault,Func<string> confirm) {
            Action commit;
            using(var pending=DesktopThemeImport.Begin(package,home,image,useDefault,out commit)) {
                string state=confirm();
                if (state=="active" || state=="reused") commit();
                return state;
            }
        }

        string ChangeTheme(string mode,bool allowMeter,string ticket) {
            // Check ownership before publishing even a provisional file.
            // Connect rechecks the actual owner and a fresh theme revision.
            if (mode=="Isolated") new IsolatedEntry(package,home,workspace).Inspect(false,false);
            else workspace.OwnedProcess();
            trace.Step("theme");
            return WithImage(package,home,imageFile,themeAction=="Default",
                ()=>Connect(mode,allowMeter,ticket));
        }

        static string Folder(Environment.SpecialFolder id) {
            return Environment.GetFolderPath(id,Environment.SpecialFolderOption.DoNotVerify);
        }

        internal static string OfferFile(string package,string home) {
            string key=Path.GetFullPath(package).TrimEnd('\\').ToUpperInvariant()+"|"+Version+"|"+Edition;
            using (var sha=SHA256.Create()) {
                string hash=BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(key))).Replace("-","");
                return Path.Combine(home,"shortcuts-v1","offered-"+hash+".txt");
            }
        }

        internal static bool ShouldOffer(string package,string home) {
            var records=Path.Combine(home,"shortcuts-v1");
            if (!Directory.Exists(records)) return false;
            string flag=OfferFile(package,home);
            Launcher.CheckPath(flag);
            return !File.Exists(flag);
        }

        internal static void MarkOffered(string package,string home) {
            string flag=OfferFile(package,home);
            Launcher.CheckPath(flag);
            if (!File.Exists(flag)) using (var f=new FileStream(flag,FileMode.CreateNew,FileAccess.Write,FileShare.None))
                f.WriteByte(1);
        }

        int ManageLinks(bool migrate,bool automatic) {
            // Preview can remain open while the workspace is used. No launch
            // lock is held here. Re-verify both the client and every selection.
            return Launcher.RunWithGate(@"Local\LeafVein.Shortcuts.v1",
                (heading,reason)=>{
                    if (!automatic || heading!="叶脉正在打开")
                        Launcher.Notice("未能完成快捷方式操作",
                            "请核对入口、原程序目录和备份。若入口有变化，请从设置重新查看。",false).ShowDialog();
                },()=>{
                    if (automatic && !ShouldOffer(package,home)) return 0;
                    if (!automatic) {
                        package=Launcher.PrepareWithProgress(local);
                        if (package==null) return 0;
                        workspace=new WorkspaceEntry(package,local);
                        preferences=new DesktopPreferences(home);
                    }
                    if (migrate && !automatic && Status(false)!="active") {
                        Launcher.Notice("暂不能接替旧入口","请先从新版打开工作区并确认主题已加载。",false).ShowDialog();
                        return 0;
                    }
                    string desktop=Folder(Environment.SpecialFolder.DesktopDirectory);
                    string programs=Folder(Environment.SpecialFolder.Programs);
                    string startup=Folder(Environment.SpecialFolder.Startup);
                    if (migrate) {
                        var rows=DesktopShortcut.Discover(package,home,desktop,programs,startup);
                        if (rows.Length==0) {
                            if (!automatic) Launcher.Notice("没有可接替的旧入口",
                                "只列出叶脉管理且仍能核实的旧入口。自建或已修改的快捷方式会保留原样。",false).ShowDialog();
                            return 0;
                        }
                        var dialog=DesktopLinkDialog.Migrations(rows,false);
                        bool proceed=dialog.ShowDialog()==true;
                        if (proceed) {
                            if (Status(false)!="active") throw new IOException();
                            CheckClient();
                            DesktopShortcut.Migrate((DesktopShortcut.Candidate[])dialog.Tag,workspace.Client,null);
                        }
                        try { MarkOffered(package,home); } catch (IOException) {} catch (UnauthorizedAccessException) {}
                        if (!proceed) return 0;
                    } else {
                        var rows=DesktopShortcut.Choices(package,home,workspace.Client,desktop,programs,startup);
                        var dialog=DesktopLinkDialog.Manager(rows,false,package);
                        if (dialog.ShowDialog()!=true) return 0;
                        var selected=(DesktopShortcut.Choice)dialog.Tag;
                        CheckClient();
                        DesktopShortcut.Change(selected,selected.Action=="Rebind"?workspace.Client:null);
                    }
                    Launcher.Notice("快捷方式已更新","已完成所选操作，其他入口保持原样。",false).ShowDialog();
                    return 0;
                });
        }
        void CheckClient() {
            if (!String.Equals(WorkspaceStore.Resolve(),workspace.Client,StringComparison.OrdinalIgnoreCase))
                throw new IOException();
        }
    }
}
