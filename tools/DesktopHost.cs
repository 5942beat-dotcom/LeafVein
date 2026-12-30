using System;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using LeafCore;

namespace LeafVein {
    // Packaged desktop entry. Keep all user choices and local operations on this
    // side of the boundary. The workspace receives only confirmed display fields.
    internal sealed partial class DesktopHost {
#if TRILINGUAL
        internal static readonly bool Voice = true;
#else
        internal static readonly bool Voice = false;
#endif
        internal static string Edition { get { return Voice ? "voice" : "effects"; } }
        internal static string Version {
            get {
                var attr = (AssemblyInformationalVersionAttribute)Attribute.GetCustomAttribute(
                    typeof(DesktopHost).Assembly,typeof(AssemblyInformationalVersionAttribute));
                return attr==null ? "unknown" : attr.InformationalVersion;
            }
        }
        internal static string Format { get { return typeof(DesktopHost).Assembly.GetManifestResourceInfo("LeafVein.zip")==null ? "zip":"exe"; } }
        readonly string local,home;
        string package;
        WorkspaceEntry workspace;
        DesktopPreferences preferences;
        readonly DesktopDiagnostics trace;
        bool failed;
        DesktopUpdate updates;
        IsolatedEntry separate;
        internal DesktopHost(string local) {
            this.local=local;
            home=Path.Combine(local,"LeafVein");
            trace=new DesktopDiagnostics(home);
        }

        internal static int Run(string local,string[] args) {
            if (args.Length==2 && args[0]=="--opening-transfer")
                return PreferenceBridge.RunOpening(local,args[1],Edition);
            if (args.Length==2 && args[0]=="--preferences")
                return PreferenceBridge.Run(local,"codex",args[1],Edition);
            var desktop=new DesktopHost(local);
            if (args.Length==1 && args[0]=="--diagnostics") {
                try {
                    desktop.trace.Current(Path.GetDirectoryName(typeof(DesktopHost).Assembly.Location),
                        Environment.GetEnvironmentVariable("LEAFVEIN_RUN_ID"));
                    return 0;
                } catch (Exception) {return 1;}
            }
            if (args.Length<2 || (args.Length>0 && (args[0]=="--update-trial" || args[0]=="--activate"))) {
                desktop.updates=new DesktopUpdate(local);
                int routed;
                if (desktop.updates.Route(ref args,out routed)) return routed;
            }
            if (args.Length==1 && (args[0]=="--shortcuts" || args[0]=="--migration"))
                return desktop.ManageLinks(args[0]=="--migration",false);
            int result=Launcher.RunWithGate(@"Local\LeafVein.Package.Open",desktop.Error,
                () => desktop.Attempt(args));
            if (desktop.updates!=null) desktop.updates.Finished(result);
            if (result==0 && desktop.offerMigration && (desktop.updates==null || !desktop.updates.Linked))
                desktop.ManageLinks(true,true);
            return result;
        }

        int Attempt(string[] args) {
            try { return Prepare(args); }
            catch(Exception error) {
                failed=true;
                trace.Fail(error);
                throw;
            }
        }

        internal static bool Confirm(string heading,string reason,string yes,string no) {
            var window=Launcher.Notice(heading,reason,false);
            var ok=(System.Windows.Controls.Button)window.FindName("Primary");
            var cancel=(System.Windows.Controls.Button)window.FindName("Secondary");
            ok.IsCancel=false;
            ok.Content=yes;
            cancel.Visibility=System.Windows.Visibility.Visible;
            cancel.Content=no;
            cancel.IsCancel=true;
            ok.Click+=(s,e)=>window.DialogResult=true;
            window.ContentRendered+=(s,e)=>cancel.Focus();
            return window.ShowDialog()==true;
        }

        internal void Error(string heading,string reason) {
            // A system error may include a private path. Only the static busy
            // notice and our structured report may reach the dialog.
            if (!failed && heading=="叶脉正在打开") {
                Launcher.Notice(heading,reason,false).ShowDialog();
                return;
            }
            try {trace.FailureWindow(package);}
            catch (Exception) {Launcher.Notice("叶脉启动未完成",trace.Advice(),false).ShowDialog();}
        }
        int Prepare(string[] args) {
            var action=Launcher.Command(args);
            package=Launcher.PrepareWithProgress(local,folder=>{
                if(updates!=null) updates.Opened(folder,trace.RunId,null,"cancelled");
            });
            if (package==null) return 0;
            trace.Step("settings");
            Launcher.CheckPath(home);
            using(var mutex=new Mutex(false,@"Local\LeafVein-Lifecycle-v1")) {
                bool held;
                try {held=mutex.WaitOne(0);} catch(AbandonedMutexException) {held=true;}
                if (!held) throw new IOException("叶脉正在处理另一个操作，请稍后重试。");
                try {
                    trace.Step("store");
                    workspace=new WorkspaceEntry(package,local) { RunId=trace.RunId, Observer=trace.Step };
                    trace.Context(null,workspace.Client);
                    trace.Step("settings");
                    preferences=new DesktopPreferences(home);
                    if (action=="Wake" || action=="Restore") {
                        new IsolatedEntry(package,home,workspace).Tray(action,args[1]);
                        return 0;
                    }
                    if (action=="Check" || action=="Pause") return Inspect(action=="Pause");
                    if (action=="Apply" || action=="Default") return EditTheme(action);
                    if (action!="Open" && action!="Settings") throw new InvalidDataException("无效操作。");
                    return Execute(action);
                } finally {mutex.ReleaseMutex();}
            }
        }

        // Both modes use the same consent gate and Store identity checks.
        // Apply the launcher's unchanged path policy to the physical CLI.
        internal static string Usage(string exe,bool consent) {
            return WorkspaceStore.UsageCli(exe,consent,Launcher.CheckPath);
        }

        // Preserve the existing per-edition ticket on disk, including interrupted
        // logins. The shared wire object contains only the explicitly chosen mode.
        internal static string Setup(string value,string mode,bool voice) {
            if (String.IsNullOrEmpty(value)) return null;
            var prefix=Regex.Match(value,@"\A([a-f0-9]{32})-([te]):");
            if (!prefix.Success || prefix.Groups[2].Value!=(voice?"t":"e"))
                throw new InvalidDataException("向导请求与当前版本不符。");
            // The envelope nests both target and changes. Depth two rejects even a single explicit mode.
            var json=new JavaScriptSerializer{MaxJsonLength=512,RecursionLimit=4};
            var fields=json.Deserialize<Dictionary<string,object>>(value.Substring(prefix.Length));
            if (fields==null || fields.Count==0) throw new InvalidDataException("没有可保存的向导选项。");
            if (fields.Count!=1 || !fields.ContainsKey("mode")) return value;
            string scope=mode=="Workspace"?"workspace":mode=="Isolated"?"isolated":"";
            var message=new {schema=1,id=prefix.Groups[1].Value,kind="setup",
                target=new {host="codex",scope,edition=voice?"voice":"effects"},changes=fields};
            return PreferenceRequest.Parse(json.Serialize(message)).ToJson();
        }

        // The same coordinator runs under the WPF host and the offline contract tests.
        internal static string Coordinate(DesktopPreferences settings, bool trilingual, bool edit,
                Action requireIdle, Func<bool,string,DesktopChoice> prompt,
                Func<string,bool,string,string> open, Action createShortcut) {
            string mode=settings.Mode, meter=settings.Meter;
            DesktopChoice choice=null;
            if (edit || mode==null || meter==null) {
                requireIdle();
                choice=prompt(meter=="On",mode??"Workspace");
                if (choice==null) return "cancelled";
                mode=choice.Mode;
                meter=choice.Meter;
                if ((mode!="Workspace" && mode!="Isolated") || (meter!="On" && meter!="Off"))
                    throw new InvalidDataException("无效的启动选择。");
                requireIdle();
                if (edit && !choice.OpenAfterSetup) {
                    settings.Save(mode,meter,false,false);
                    if (choice.Shortcut) createShortcut();
                    return "settings";
                }
            }
            var ticket=settings.Begin(mode,trilingual,choice==null ? null : choice.Preferences);
            string state=open(mode,meter=="On",settings.Dispatch(Setup(ticket,mode,trilingual)));
            if (state=="unsaved") {
                settings.Save(mode,meter,true,true);
                // The renderer verified the workspace. Keep the unacknowledged
                // ticket and skip shortcuts without reporting a failed launch.
                return state;
            }
            bool launched=state=="active" || state=="pending";
            if (!launched && state!="reused" && state!="waiting")
                throw new IOException("未确认本次的工作区状态。请保留原窗口。");
            if (launched) settings.Save(mode,meter,true,state=="pending");
            if (choice!=null && choice.Shortcut) createShortcut();
            return state;
        }

        int Execute(string action) {
            string state=Coordinate(preferences,Voice,action=="Settings",
                () => {
                    trace.Step("owner");
                    WorkspaceProcesses.RequireNone(workspace.Client);
                    trace.Step("settings");
                },
                (meter,mode) => {
                    var dialog=DesktopWelcome.Create(action,meter,mode,false,package);
                    return dialog.ShowDialog()==true ? DesktopWelcome.Read(dialog) : null;
                },(mode,meter,ticket) => {
                    string observed=Open(mode,meter,ticket);
                    // Record the verified launch before independent local settings
                    // I/O. A settings write error cannot undo a healthy update.
                    if (updates!=null) updates.Opened(package,trace.RunId,mode,observed);
                    return observed;
                },() => {
                    try { DesktopShortcut.Create(package,home,workspace.Client); }
                    catch(Exception) {
                        trace.Note("settings","LV-SHORTCUT","failed");
                        Launcher.Notice("未新建桌面入口","请从双环的启动快捷方式中核对已有入口，原有快捷方式已保留。",false).ShowDialog();
                    }
                });
            if (state=="unsaved") trace.Note("settings","LV-SETTINGS","failed");
            trace.Done(state);
            if (state=="cancelled" && updates!=null)
                updates.Opened(package,trace.RunId,preferences.Mode,state);
            if (state=="unsaved") Launcher.Notice("工作区已打开，部分设置未保存",
                "本次向导选择已保留。可以从右下角双环重新设置，或在下次正常打开时重试。",false).ShowDialog();
            offerMigration=(state=="active" || state=="reused") && themeAction==null;
            if (themeAction!=null && (state=="active" || state=="reused"))
                Launcher.Notice("主题已更新",themeAction=="Default"?"已恢复叶脉内置壁纸。":"已应用所选壁纸。",false).ShowDialog();
            if (state=="pending" || state=="waiting") Launcher.Notice("已连接 ChatGPT",
                "还未确认主题。请在 ChatGPT 中完成登录并打开工作区。"+
                (themeAction==null?"":"\n本次壁纸更改已撤回，进入工作区后可重新选择。"),false).ShowDialog();
            return 0;
        }

        string Open(string mode,bool allowMeter,string ticket) {
            trace.Context(mode,null);
            try {
                var mailbox=new PreferenceMailbox(local,"codex");
                workspace.OpeningPending=mailbox.Pending(mode=="Workspace"?"workspace":"isolated",Edition).Length!=0;
            } catch (Exception) {
                // A bad mailbox must not block local startup or read a different profile.
                trace.Note("settings","LV-SETTINGS","failed");
            }
            trace.Step("owner");
            string state;
            try {
                state=themeAction==null ? Connect(mode,allowMeter,ticket) : ChangeTheme(mode,allowMeter,ticket);
            } finally {
                if (workspace.Relayed) trace.Note("connect","LV-W-RELAY","recovered");
                if (workspace.LogUnavailable || (separate!=null && separate.LogUnavailable))
                    trace.Note("log",separate==null?"LV-W-LOG":"LV-I-LOG","failed");
                if (workspace.IdentityUnavailable) trace.Note("owner","LV-W-IDENTITY","failed");
                if (separate!=null && separate.TrayUnavailable) trace.Note("launch","LV-I-TRAY","failed");
            }
            if (state!="reused" && state!="waiting") {
                bool meter=separate==null?workspace.MeterEnabled:separate.MeterEnabled;
                if (!allowMeter) trace.Note("usage","LV-USAGE-DISABLED","skipped");
                else if (!meter) trace.Note("usage","LV-USAGE-MISSING","failed");
                else trace.Note("usage","LV-OK","ok");
            }
            trace.Connected(state);
            return state;
        }

        string Connect(string mode,bool allowMeter,string ticket) {
            if (mode=="Isolated") {
                separate=new IsolatedEntry(package,home,workspace){Observer=trace.Step};
                return separate.Open(allowMeter,ticket,themeAction!=null);
            }
            int pid=workspace.OwnedProcess();
            var decision=SessionRules.Open(pid==0?OwnerState.Absent:OwnerState.Ours,true);
            if (decision==OpenAction.Wake) {
                if (themeAction!=null) workspace.CheckTheme();
                string existing=workspace.Control(pid,themeAction??"Open");
                if (existing=="active") return "reused";
                if (existing=="pending") return "waiting";
                throw new IOException("原窗口未确认显示状态。");
            }
            if (decision!=OpenAction.Start) throw new IOException("无法核实原窗口，本次没有重新启动。");
            trace.Step("theme");
            if (themeAction==null) WorkspaceTheme.Prepare(package,home);
            var cli=Usage(workspace.Client,allowMeter);
            return workspace.StartPrepared(cli,ticket);
        }
    }
}
