using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Text.RegularExpressions;
using System.Windows;
using LeafCore;
using Microsoft.Win32;

namespace LeafVein {
    // Never retain the exception, an arbitrary message, a path or a process ID.
    // The optional disk copy is usable only by a workspace from this startup.
    internal sealed class DesktopDiagnostics {
        readonly string root;
        readonly Stopwatch elapsed = Stopwatch.StartNew();
        readonly List<Action<DiagnosticReport>> steps = new List<Action<DiagnosticReport>>();
        readonly string run = Guid.NewGuid().ToString("N");
        string stage = "package", mode, client, failure;
        WorkspaceStore.RootCheck rootCheck;
        bool connection, started, windowUnavailable;
        internal string RunId { get { return run; } }
        internal DesktopDiagnostics(string home) {
            root = Path.Combine(home, "diagnostics-v1", DesktopHost.Edition);
        }
        internal void Context(string selection, string image) {
            if (selection == "Isolated" || selection == "Workspace") mode = selection.ToLowerInvariant();
            if (!String.IsNullOrEmpty(image)) {
                var m = Regex.Match(image, @"(?:^|\\)OpenAI\.Codex_(\d+\.\d+\.\d+\.\d+)_x64__[^\\]+\\app\\ChatGPT\.exe\z",
                    RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
                if (m.Success) client = m.Groups[1].Value;
            }
        }
        static string SystemVersion() {
            try {
                string build = Registry.GetValue(@"HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Windows NT\CurrentVersion",
                    "CurrentBuildNumber", null) as string;
                if (build != null && Regex.IsMatch(build, @"\A[0-9]{4,6}\z")) return "10.0." + build;
            } catch (Exception) {}
            return null;
        }
        internal DiagnosticReport Report() {
            var report = new DiagnosticReport("codex", DesktopHost.Edition, DesktopHost.Format,
                DesktopHost.Version, mode, SystemVersion(), client);
            foreach (var step in steps) step(report);
            return report;
        }
        internal void Note(string part,string code,string result) {
            steps.Add(r => r.Add(part,code,0,result));
        }
        internal void Usage(bool consent,bool enabled,bool denied) {
            if (!consent) Note("usage","LV-USAGE-DISABLED","skipped");
            else if (enabled) Note("usage","LV-OK","ok");
            else Note("usage",denied?"LV-STORE-ACCESS":"LV-USAGE-MISSING","failed");
        }
        internal void Step(string next) {
            if (stage == next) return;
            Finish("LV-OK","ok");
            stage = next;
            if (stage == "connect") started = true;
        }
        void Finish(string code,string status,string origin="host",int? number=null) {
            long ms = elapsed.ElapsedMilliseconds;
            string part = stage;
            steps.Add(r => r.Record(part,code,ms,status,origin,number));
            elapsed.Restart();
        }

        internal void Connected(string state) {
            if (state!="unsaved" && state!="pending" && state!="active") return;
            connection = started = true;
            Finish(mode=="workspace"?"LV-W-OK":"LV-OK",state=="pending"?"pending":"ok");
            stage = "settings";
        }
        internal bool Save() {
            if (!connection) return false; // A second click cannot erase a live run.
            return DiagnosticFile.Save(root,run,Report());
        }
        internal void Done(string state) {
            if (connection) {
                Finish("LV-OK",state=="pending"?"pending":"ok");
                Save();
            }
        }
        internal void Fail(Exception error) {
            string code = null, source = "host";
            int? number = null;
            var native = error.GetBaseException() as Win32Exception;
            windowUnavailable=error is WorkspaceProcesses.WindowUnavailable;
            if (windowUnavailable) stage="owner";
            if (error is WorkspaceAlias.NotRegistered) {
                code="LV-W-ALIAS";
            } else if (error.Data["StoreCode"] is string) {
                bool runtime = stage=="store" && !Object.Equals(error.Data["ResolveClient"],true);
                if (runtime) { stage="package"; code="LV-RUNTIME"; }
                else {
                    stage="store";
                    code = (string)error.Data["StoreCode"];
                    if (error.Data["StoreVersion"] is Version) client=error.Data["StoreVersion"].ToString();
                    if (code=="LV-STORE-ROOT" && error.Data["RootCheck"] is WorkspaceStore.RootCheck)
                        rootCheck=(WorkspaceStore.RootCheck)error.Data["RootCheck"];
                    if (Object.Equals(error.Data["AccessDenied"],true)) {
                        Note("store",code,"failed");
                        code = "LV-STORE-ACCESS";
                    }
                }
                if (error.Data["SystemResult"] is int) {
                    number=(int)error.Data["SystemResult"]; source="hresult";
                } else if (error.Data["Win32"] is int) {
                    number=(int)error.Data["Win32"]; source="win32";
                }
            } else {
                var match = Regex.Match(error.Message ?? "",
                    @"(?:诊断码 |\A)(LV-(?:W-(?:INIT|OWNER|EXIT|HANDSHAKE|TIMEOUT|STATUS|STORAGE|WATCH|SPAWN|IDENTITY)|I-(?:BOOT|OWNER)|SETTINGS))(?= |\z)(?: (?:EACCES|EPERM|ENOENT) uv=(-[0-9]{1,4})\z)?");
                if (match.Success) {
                    code=match.Groups[1].Value;
                    if (match.Groups[2].Success) {
                        number=Int32.Parse(match.Groups[2].Value); source="runtime";
                    }
                    if (code=="LV-SETTINGS") stage="settings";
                    if (code=="LV-W-STORAGE" || code=="LV-W-SPAWN") stage="launch";
                } else if (native!=null) {
                    number=native.NativeErrorCode; source="win32";
                } else if (error is UnauthorizedAccessException ||
                    (error is IOException && (error.HResult & 0xffff0000L)==0x80070000L)) {
                    number=error.HResult; source="hresult";
                }
            }
            if (code == null) {
                switch (stage) {
                case "package": code="LV-PACKAGE"; break;
                case "store": stage="package"; code="LV-RUNTIME"; break;
                case "theme": code="LV-THEME"; break;
                case "owner": code=mode=="isolated"?"LV-I-OWNER":"LV-W-OWNER"; break;
                case "settings": code="LV-SETTINGS"; break;
                case "launch": case "connect": code=mode=="isolated"?"LV-I-BOOT":"LV-W-HANDSHAKE"; break;
                case "update": code="LV-UPDATE"; break;
                default: code="LV-UNKNOWN"; break;
                }
            }
            failure=code;
            Finish(code,"failed",source,number);
            Save();
        }
        internal string Advice() {
            if (windowUnavailable) return WorkspaceProcesses.WindowUnavailable.Advice;
            if (failure=="LV-W-ALIAS") return WorkspaceAlias.RegistrationAdvice;
            if (failure=="LV-W-EXIT") return WorkspaceEntry.EarlyExit+"若并非主动关闭，请从开始菜单确认 ChatGPT 能否正常打开。";
            if (failure=="LV-STORE-ABSENT") return "当前用户没有注册商店版 ChatGPT。请在 Microsoft Store 安装或更新 x64 版。";
            if (failure=="LV-STORE-AMBIGUOUS") return "发现多个商店主包。暂时无法确定入口，本次未打开新窗口。";
            if (rootCheck!=WorkspaceStore.RootCheck.None) {
                string part;
                switch (rootCheck) {
                    case WorkspaceStore.RootCheck.Target: part="安装目录指向"; break;
                    case WorkspaceStore.RootCheck.Volume: part="安装盘与商店目录"; break;
                    case WorkspaceStore.RootCheck.Registration: part="当前用户的应用登记"; break;
                    case WorkspaceStore.RootCheck.Contents: part="应用文件与清单位置"; break;
                    default: part="安装目录归属"; break;
                }
                return part+(failure=="LV-STORE-ACCESS"?"读取被拒。":"未通过核对。")+
                    "请确认安装盘可用，从开始菜单打开原版 ChatGPT。无需更改权限。反馈时请附本行和摘要中的「最后问题」。";
            }
            if (failure=="LV-STORE-ACCESS") return "读取商店安装信息被拒。请从开始菜单检查 ChatGPT 能否打开，勿修改应用目录权限。";
            if (stage=="store") return "未通过商店版 ChatGPT 核对。请按摘要中的项目检查客户端版本和安装状态。";
            if (stage=="package") return "程序包或运行环境未通过检查。请到新的本机目录完整解压，保留原文件。";
            if (stage=="owner") return "无法确认现有窗口归属或状态。请保留当前任务，完成后从 ChatGPT 托盘正常退出再试。";
            if (stage=="settings") return connection ?
                "已连接 ChatGPT，但设置未全部保存。请保留当前窗口，正常退出后重新打开叶脉。" :
                "未能完成设置。请检查本机可用空间与写入权限，原来的资料不会被清除。";
            if (failure=="LV-W-STORAGE" || failure=="LV-W-SPAWN")
                return "未能启动 ChatGPT。请检查用户目录写入权限，并从开始菜单确认原版能否打开。";
            if (stage=="theme") return "未能准备主题。请保留原有设置，并核对叶脉程序包是否完整。";
            return started ?
                "已确认客户端进程，尚未确认工作区。请查看已有窗口或托盘，勿重复启动。" :
                "尚不确定是否已打开窗口。请先查看 ChatGPT 提示和托盘，勿重复启动。";
        }
        internal void FailureWindow(string package) {
            Display("叶脉未能完成操作",Advice(),Report(),package);
        }
        internal DiagnosticReport Last(string token) {
            return DiagnosticFile.Load(root, token, "codex", DesktopHost.Version, DesktopHost.Edition);
        }
        internal static void Runtime(DiagnosticReport report, string emptyUsage, string audio) {
            if (emptyUsage=="1") report.Record("usage","LV-USAGE-EMPTY",0,"failed","runtime");
            if (audio=="muted") report.Record("audio","LV-AUDIO-DISABLED",0,"skipped","runtime");
            else if (audio=="failed") report.Record("audio","LV-AUDIO-MISSING",0,"failed","runtime");
        }
        internal void Current(string package,string token) {
            var report=Last(token);
            bool missing=report==null;
            if (missing) {
                report=Report();
                report.Add("log","LV-W-LOG",0,"failed");
            }
            if(!missing) Runtime(report,Environment.GetEnvironmentVariable("LEAFVEIN_EMPTY_USAGE"),
                Environment.GetEnvironmentVariable("LEAFVEIN_OPENING_AUDIO"));
            Display("本次启动诊断",missing ?
                "本次启动记录不可用。以下只列出可核对的信息，未沿用其他窗口的记录。" :
                "包含启动检查及最近的组件状态。额度和音量数值不会写入。", report,package);
        }
        static void Display(string heading,string instruction,DiagnosticReport report,string package) {
            Window dialog=null;
            dialog=DesktopFeedback.Create(heading,instruction,report.Summary(),false,
                text=>Clipboard.SetText(text),()=>{
                    var picker = new SaveFileDialog { Filter="ZIP 压缩文件|*.zip", DefaultExt=".zip",
                        FileName="LeafVein-"+DesktopHost.Version+"-"+DesktopHost.Edition+"-"+DateTime.Now.ToString("yyyyMMdd-HHmmss")+".zip",
                        Title="另存到程序目录以外的新文件", AddExtension=true, OverwritePrompt=false,
                        CheckPathExists=true, DereferenceLinks=false };
                    if (picker.ShowDialog(dialog)!=true) return false;
                    var dir=Path.GetDirectoryName(typeof(DesktopHost).Assembly.Location);
                    DiagnosticFile.ExportNew(report,picker.FileName,package??dir);
                    return true;
                });
            dialog.ShowDialog();
        }
    }
}
