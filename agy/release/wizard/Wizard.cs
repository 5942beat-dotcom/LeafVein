using System;
using System.IO;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Threading.Tasks;
using System.Threading;
using System.Diagnostics;
using Microsoft.Win32;
using static MorningDew.Look;

namespace MorningDew {
    public sealed partial class Wizard : Window {
        readonly Installer engine;
        readonly WindowsDesktop physical;
        readonly Grid shell=new Grid(),head=Cols(-1,0,-1),foot=Cols(-1,0,-1),body=Cols(0,-1);
        readonly Grid left=new Grid(),right=new Grid(),modal=new Grid();
        readonly StackPanel stage=new StackPanel(),buttons=Row(),product=Row();
        readonly ContentControl nav=new ContentControl{HorizontalContentAlignment=HorizontalAlignment.Stretch};
        readonly Border footnote=new Border(),topLine=Line(),bottomLine=Line();
        readonly ScrollViewer scroll=new ScrollViewer();
        readonly Button help=Btn("安装帮助",false,true),about=Btn("许可与素材说明",false,true);
        Button back,next;
        bool selecting;
        StackPanel editionTitle;
        TextBlock editionIntro;
        Grid editionNote;
        readonly RadioButton[] choices=new RadioButton[2];
        bool locked,closed,held;
        Edition ed=Edition.Voice;
        Review review;
        DesktopInfo current;
        DateTime startedAt=DateTime.MinValue;
        CancellationTokenSource monitor;
        public Wizard(Installer engine,WindowsDesktop desktop=null) {
            this.engine=engine;
            physical=desktop;
            Title="晨露 · Antigravity 安装向导　／　1.0.2";
            FontFamily=new FontFamily(UI);FontSize=15;
            TextOptions.SetTextFormattingMode(this,TextFormattingMode.Display);
            UseLayoutRounding=true;SnapsToDevicePixels=true;
            var area=SystemParameters.WorkArea;
            Width=Math.Min(1078,area.Width-10);Height=Math.Min(770,area.Height-10);
            MinWidth=Math.Min(570,area.Width-10);MinHeight=Math.Min(468,area.Height-10);
            WindowStartupLocation=WindowStartupLocation.CenterScreen;
            Background=B(White);
            var layers=new Grid();
            Content=layers;
            layers.Put(shell);
            if(!HC) {
                var bg=new LinearGradientBrush{StartPoint=new Point(0,0),EndPoint=new Point(1,.25)};
                bg.GradientStops.Add(new GradientStop(B("#FCFBF6").Color,0));
                bg.GradientStops.Add(new GradientStop(B("#FDFCF8").Color,.45));
                bg.GradientStops.Add(new GradientStop(B("#F3F2E9").Color,1));
                shell.Background=bg;
            }
            shell.RowDefinitions.Add(new RowDefinition{Height=new GridLength(86)});
            shell.RowDefinitions.Add(new RowDefinition{Height=new GridLength(1,GridUnitType.Star)});
            shell.RowDefinitions.Add(new RowDefinition{Height=new GridLength(91)});
            var strip=Row();strip.VerticalAlignment=VerticalAlignment.Top;
            strip.Put(Line(117,5,Ink));strip.Put(Line(32,5,Orange));strip.Put(Line(42,5,"#B8B8AA"));
            shell.Put(strip);shell.Put(head);shell.Put(body,0,1);shell.Put(foot,0,2);
            topLine.VerticalAlignment=VerticalAlignment.Bottom;bottomLine.VerticalAlignment=VerticalAlignment.Top;
            shell.Put(topLine);shell.Put(bottomLine,0,2);
            var markbox=new Border{Child=Art("mark.png",199,31),VerticalAlignment=VerticalAlignment.Center};
            if(HC)markbox.Background=Brushes.White;
            head.Put(markbox);
            product.Put(Line(1,24,"#AFB2A6").Gap(24,0,22));
            product.Put(T("晨露  ·  Antigravity",15,Ink,true));
            product.Put(T("1.0.2",15,Muted,true,Mono).Gap(15));
            head.Put(product,1);
            help.Click+=(o,e)=>Help();
            AutomationProperties.SetAutomationId(help,"Help");
            var h=Row();
            h.Put(new Border{Child=new TextBlock{Text="?",TextAlignment=TextAlignment.Center,FontFamily=new FontFamily(Mono),FontWeight=FontWeights.Bold,FontSize=13,Foreground=B(Muted)},
                 Width=18,Height=18,BorderBrush=B(Muted),BorderThickness=new Thickness(1),CornerRadius=new CornerRadius(10)});
            h.Put(help);head.Put(h,2);
            body.Put(left);body.Put(right,1);
            if(!HC)right.Put(Art("profile.png",372,503));
            left.RowDefinitions.Add(new RowDefinition{Height=GridLength.Auto});
            left.RowDefinitions.Add(new RowDefinition{Height=new GridLength(1,GridUnitType.Star)});
            left.Put(nav);
            scroll.VerticalScrollBarVisibility=ScrollBarVisibility.Auto;
            scroll.HorizontalScrollBarVisibility=ScrollBarVisibility.Disabled;
            scroll.VerticalContentAlignment=VerticalAlignment.Center;
            scroll.Content=stage;left.Put(scroll,0,1);
            stage.VerticalAlignment=VerticalAlignment.Center;
            about.Click+=(o,e)=>About();
            AutomationProperties.SetAutomationId(about,"About");
            foot.Put(about);
            footnote.Child=T("非官方同人作品",13,Grey).Gap(15);
            footnote.VerticalAlignment=VerticalAlignment.Center;
            footnote.BorderBrush=B(Rule);footnote.BorderThickness=new Thickness(1,0,0,0);
            foot.Put(footnote.Gap(16),1);foot.Put(buttons,2);
            layers.Put(modal);modal.Visibility=Visibility.Collapsed;
            modal.Background=new SolidColorBrush(Color.FromArgb(112,30,32,26));
            KeyboardNavigation.SetTabNavigation(modal,KeyboardNavigationMode.Cycle);
            shell.SizeChanged+=(o,e)=>Adapt();
            KeyDown+=Key;
            Closed+=(o,e)=>{closed=true;StopMonitoring();};
            Closing+=(o,e)=>{if(locked)e.Cancel=true;};
            SelectEdition();
        }
        void Adapt() {
            double w=shell.ActualWidth;
            bool compact=shell.ActualHeight<696,shortFrame=shell.ActualHeight<462,narrow=w<930 || HC;
            int margin=w<740?18:40;
            shell.RowDefinitions[0].Height=new GridLength(shortFrame?54:compact?64:86);
            shell.RowDefinitions[2].Height=new GridLength(shortFrame?60:compact?68:91);
            product.Visibility=w<600?Visibility.Collapsed:Visibility.Visible;
            footnote.Visibility=w<728?Visibility.Collapsed:Visibility.Visible;
            head.Margin=foot.Margin=topLine.Margin=bottomLine.Margin=new Thickness(margin,0,margin,0);
            body.Margin=new Thickness(margin+4,shortFrame?7:compact?11:23,narrow?margin+4:24,shortFrame?7:compact?11:23);
            right.Visibility=narrow?Visibility.Collapsed:Visibility.Visible;
            right.Width=narrow?0:Math.Min(430,Math.Min(w*.351,Math.Max(210,(shell.ActualHeight-(compact?154:223))/1.35)));
            if(!HC) {
                var art=(Image)right.Children[0];
                art.Width=right.Width;art.Height=right.Width*1.35;
            }
            left.Margin=new Thickness(0,compact?2:11,narrow?0:24,compact?0:10);
            scroll.Margin=new Thickness(0,compact?10:24,0,0);
            if(selecting)FitEditions();
        }
        void FitEditions() {
            bool tight=shell.ActualHeight<578;
            stage.Children[0].Visibility=tight?Visibility.Collapsed:Visibility.Visible;
            editionTitle.LayoutTransform=tight ? new ScaleTransform(.68,.68) : Transform.Identity;
            editionTitle.Gap(0,0,0,tight?2:11);
            editionIntro.Gap(0,0,0,tight?7:22);
            foreach(var radio in choices) {
                radio.MinHeight=tight?70:92;
                if(!HC)radio.Padding=new Thickness(54,tight?6:14,18,tight?6:14);
            }
            choices[1].Gap(0,tight?7:12);
            editionNote.Gap(0,tight?6:21);
        }
        void Key(object sender,KeyEventArgs e) {
            if(e.Key==System.Windows.Input.Key.F1){if(!locked&&!held)Help();e.Handled=true;}
            if(e.Key!=System.Windows.Input.Key.Escape||locked)return;
            e.Handled=true;
            if(held)HideSheet();
            else if(back!=null&&back.IsEnabled&&back.IsVisible)back.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
        }
        void Stage(int index,string cap,string title,string message=null,bool alert=false) {
            selecting=false;
            scroll.VerticalContentAlignment=stage.VerticalAlignment=VerticalAlignment.Center;
            nav.Content=Steps(index);
            stage.Children.Clear();buttons.Children.Clear();scroll.ScrollToTop();back=null;next=null;
            stage.Put(Caps(cap));
            if(title!=null) {
                var line=T(title,title.Length>15?29:title.Length>10?32:38,alert?Danger:Ink,true);
                line.LineHeight=line.FontSize*1.34;
                stage.Put(line.Gap(-1,0,0,9));
            }
            if(message!=null)Lead(message);
        }
        void Lead(string text,double bottom=18) {
            var lead=T(text,15.3,Muted);lead.LineHeight=25;stage.Put(lead.Gap(0,0,0,bottom));
        }
        void Actions(string prev,Action backAction,string label,Action run,bool arrow=true) {
            buttons.Children.Clear();back=null;next=null;
            if(!String.IsNullOrEmpty(prev)){
                back=Btn(prev);AutomationProperties.SetAutomationId(back,"Back");
                back.Click+=(o,e)=>{if(!locked&&!held)backAction();};buttons.Put(back.Gap(0,0,12));
            }
            if(label==null)return;
            next=Btn(label,true,false,arrow);AutomationProperties.SetAutomationId(next,"Next");
            next.Click+=(o,e)=>{if(!locked&&!held)run();};buttons.Put(next);
        }
        void Link(string name,Action go,string id) {
            var link=Btn(name,false,true);AutomationProperties.SetAutomationId(link,id);
            link.HorizontalAlignment=HorizontalAlignment.Left;
            link.Click+=(o,e)=>{if(!held&&!locked)go();};stage.Put(link.Gap(0,9));
        }
        void SelectEdition() {
            StopMonitoring();review=null;savedChoices=false;current=null;startedAt=DateTime.MinValue;
            Stage(0,"WINDOWS X64   /   GOOGLE ANTIGRAVITY",null);
            var title=Row();title.Put(T("安装",48,Ink,true));title.Put(T("晨露",48,Green,true));
            title.Put(Line(1,27,"#B6B7A8").Gap(18,6,17));title.Put(T("桌面插件",23,Ink,true).Gap(0,6));
            editionTitle=title;
            stage.Put(editionTitle);
            editionIntro=T("选择一个版本。两版都有开屏、工作区壁纸和任务提醒。",15.3,Muted);
            editionIntro.LineHeight=25;stage.Put(editionIntro);
            foreach(Edition option in new[]{Edition.Voice,Edition.Effects}) {
                var radio=EditionChoice(option,ed==option);
                radio.Checked+=(o,e)=>ed=option;AutomationProperties.SetAutomationId(radio,option.ToString());
                choices[(int)option]=radio;stage.Put(radio);
            }
            editionNote=Note("安装前可选开屏和提醒，保留原快捷方式和代理。");
            stage.Put(editionNote);
            selecting=true;FitEditions();
            Actions("取消",Close,"检查环境",Examine);
        }

        void SetLocked(bool yes) {
            locked=yes;
            about.IsEnabled=help.IsEnabled=!yes;
            if(yes){back=null;next=null;buttons.Children.Clear();}
        }
        ProgressBar Progress(string name,bool unknown) {
            var p=new ProgressBar{IsIndeterminate=unknown,Height=7,Minimum=0,Maximum=100,Foreground=B(Green),Background=B(Rule),BorderThickness=new Thickness(0)};
            AutomationProperties.SetName(p,name);stage.Put(p.Gap(0,14,0,18));return p;
        }
        async void Examine() {
            SetLocked(true);
            Stage(1,"02   /   SYSTEM CHECK","正在检查环境","核对安装包、桌面端签名和已有插件。此步骤不会改动文件。");
            Progress("检查环境",true);
            try{
                review=await Task.Run(()=>engine.Examine(ed));
                current=review.Host;
                SetLocked(false);DisplayCheck();
            }catch(Exception ex){SetLocked(false);Failure(1,Problem.Describe(ex));}
        }
        void DisplayCheck() {
            var x=review;var host=x.Host;var issue=host.Issue;
            if(issue==null && host.Running && !x.Same)issue=Installer.Busy();
            string main=issue!=null?issue.Message:x.Same?"已安装相同版本":x.Migrating?"可以迁移到正式版":x.Switching?"可以切换版本":x.Replace?"已找到现有副本":"可以安装";
            string lead=issue!=null?issue.Remedy:x.Same?"已装插件与所选版本完全一致，无需重复安装。":
                x.Migrating?"正式版从 1.0.0 开始编号。先备份旧插件，保留设置和壁纸。":
                x.Switching?"仅保留所选版本生效。旧版将先备份，壁纸与设置保留。":
                x.Replace?"已装文件与本包有差异。继续后先备份原目录，再安装所选版本。":
                "下一步可选开屏、声音和提醒。确认安装前不会写入文件。";
            Stage(1,"02   /   SYSTEM CHECK"+(issue==null?"":"     "+issue.Code),main,lead,issue!=null);
            stage.Put(Fact("安装文件",x.EditionName+"   ·   校验通过"+
                (x.Paths.Redirected ? "   ·   已识别链接，插件位于 "+x.Paths.Plugins[0]+" 盘" : "")));
            string version=host.Version=="2.43.1.0"?"2.43.1":host.Version;
            stage.Put(Fact("Antigravity",host.Issue!=null?"待核实":version+"   ·   "+(host.Running?"正在运行":"已退出")+"   ·   Google LLC",host.Issue!=null||(!x.Same&&host.Running)));
            string node=host.Node;
            bool noNode=!Version.TryParse(node,out Version nv);
            bool other=noNode || nv.Major!=22;
            var runtime=noNode?"请使用宿主运行环境或 Node 22":"Node "+node+(other?"   ·   建议使用宿主环境或 Node 22":"");
            stage.Put(Fact("运行环境",runtime,other));
            stage.Put(Fact("已装晨露",x.Previous+(x.Same?"   ·   文件一致":x.Switching?"   ·   另一版本":x.Replace?"   ·   将先备份":"")));
            if(issue!=null) {
                if(host.Issue!=null && physical!=null)Link("选择已安装的 Antigravity.exe  →",Browse,"Locate");
                Link("查看提示并复制短码  →",()=>Details(issue),"Details");
                Actions("上一步",SelectEdition,"重新检查",Examine);
                return;
            }
            if(!host.Baseline)stage.Put(Note("适配基线为 2.43.1。当前桌面端版本不同，请在启动后核对双环。",true).Gap(0,13));
            if(host.Managed)stage.Put(Note("检测到代理或调试入口线索。请继续使用原入口。").Gap(0,13));
            Link("查看安装位置与备份说明  →",Location,"Location");
            if(x.Same) {
                if(!host.Running)Link("调整开屏与提醒  →",Configure,"Adjust");
                Actions("上一步",SelectEdition,"开始使用",()=>Complete(false));
            } else Actions("上一步",SelectEdition,"选择偏好",Configure);
        }
        void Browse() {
            var picker=new OpenFileDialog{Filter="Antigravity.exe|Antigravity.exe",FileName="Antigravity.exe",
                      Title="选择已安装的 Google Antigravity",CheckFileExists=true,Multiselect=false,DereferenceLinks=false};
            if(picker.ShowDialog(this)!=true)return;
            if(!String.Equals(Path.GetFileName(picker.FileName),"Antigravity.exe",StringComparison.OrdinalIgnoreCase)
               || !System.Text.RegularExpressions.Regex.IsMatch(picker.FileName,@"\A[A-Za-z]:\\")) {
                Failure(1,new Problem("H01","请选择本机桌面端","在本机安装目录选择 Antigravity.exe，不要选择快捷方式或网络文件。"));
                return;
            }
            physical.ChosenClient=picker.FileName;Examine();
        }
        async void Install() {
            SetLocked(true);
            Stage(3,"04   /   INSTALLATION",review.Same?"正在保存偏好":review.Switching?"正在切换版本":"正在安装晨露",
                review.EditionName+(review.Choices?.Changed==true?"   ·   将保存本次调整的偏好。":"   ·   保留原有设置。"));
            var bar=Progress("安装文件",false);
            var status=T("正在复核安装环境",15,Muted);
            stage.Put(status);stage.Put(Note("请保持 Antigravity 关闭，等待文件校验完成。").Gap(0,20));
            var notify=new Progress<int>(value=>{
                bar.Value=value;
                status.Text=(value<10?"检查原有目录":value<70?"写入暂存文件":value<85?"核对文件清单":value<92?"切换安装目录":value==98?"保存偏好设置":"核对安装结果")+"　"+value+"%";
            });
            try{
                await Task.Run(()=>engine.Install(review,((IProgress<int>)notify).Report));
                savedChoices=review.Choices?.Changed==true;
                SetLocked(false);Complete(!review.Same);
            }catch(Exception ex){SetLocked(false);Failure(3,Problem.Describe(ex));}
        }
        void Failure(int at,Problem reason) {
            StopMonitoring();
            Stage(at,"DIAGNOSIS   /   "+reason.Code,reason.Message,reason.Remedy,true);
            stage.Put(Note("短码 "+reason.Code+" · 可复制给维护者，无需提供账号、私有配置或聊天记录。").Gap(0,9));
            Link("复制诊断摘要  →",()=>Copy(reason),"Copy");
            if(at==4) {
                if(current.Running || reason.Code=="H05" || reason.Code=="L02")
                    Link("重新检查安装环境  →",Examine,"Return");
                else Link("返回开始使用  →",()=>Complete(false),"Return");
                Actions("关闭",Close,"检查连接",CheckConnection);
            }
            else if(reason.Code=="I07")Actions("关闭",Close,"查看恢复办法",Help);
            else Actions("返回选择",SelectEdition,"重新检查",Examine);
        }
        void Complete(bool changed) {
            StopMonitoring();
            bool independent=current.Managed;
            Stage(4,"05   /   GET STARTED",changed?"晨露已安装":savedChoices?"偏好已保存":"晨露已就绪",
                review.EditionName+"   ·   插件文件校验通过。"+(review.Replace&&changed?"原插件已移入备份。":""));
            if(current.Running || independent) {
                stage.Put(Fact("启动入口",current.Running?"Antigravity 正在运行":"保留原代理或调试入口"));
                Lead(independent?"请从平时的入口打开工作区。若没有双环，请确认原入口支持本机调试，勿绕过必要的代理。":
                    "请回到当前工作区。若没有双环，请先检查插件是否启用。",8);
                Instructions();
                Link("原入口如何使用  →",Help,"LaunchHelp");
                Actions("完成",Close,"检查连接",CheckConnection);
            } else {
                stage.Put(Fact("原版桌面端","确认后仅为本次启动开启本机调试"));
                stage.Put(Fact("已有专用入口","保持原有参数，用原启动器打开"));
                Instructions();Link("我使用原入口，检查连接  →",CheckConnection,"Existing");
                Actions("稍后启动",Close,"启动选项",Consent);
            }
        }
        void Instructions() {
            stage.Put(Note("登录并进入工作区后，按 Alt + Shift + D 或点双环打开设置。").Gap(0,16,0,6));
            if(savedChoices)Lead("已保存本次选择，下次进入工作区时生效。",0);
            else if(ed==Edition.Voice)Lead("可在「提醒开屏」里调整开屏、配音和任务提醒。",0);
            else Lead("纯音效版保留环境音、提示音和字幕，不含角色配音。",0);
        }

        void Consent() {
            Stage(4,"05   /   LOCAL CONNECTION","启动原版 Antigravity","为显示开屏和双环，这次启动将开启随机本机调试端口。完全退出客户端后，连接随之结束。");
            stage.Put(Note("其他本机程序可能借此读取或操作工作区。只在可信的个人电脑上使用，请勿共享或转发端口。",true).Gap(0,0,0,15));
            Lead("这里不会带入自定义代理启动参数。若平时使用专用入口，请返回并沿用原入口。");
            var check=new CheckBox{Content=T("我直接使用原版入口，同意本次启用本机调试。",15,Ink,true),
                IsChecked=false,VerticalContentAlignment=VerticalAlignment.Center,Padding=new Thickness(5,0,0,0)};
            AutomationProperties.SetAutomationId(check,"Consent");
            AutomationProperties.SetName(check,"同意本次启用本机调试");
            stage.Put(check.Gap(1,10));
            Actions("返回",()=>Complete(false),"同意并启动",()=>{if(check.IsChecked==true)Launch();});
            next.IsEnabled=false;
            check.Checked+=(s,e)=>next.IsEnabled=true;
            check.Unchecked+=(s,e)=>next.IsEnabled=false;
        }
        async void Launch() {
            SetLocked(true);
            Stage(4,"05   /   START","正在核对客户端","检查插件与 Google 签名。此操作不会修改快捷方式。");
            Progress("复核签名",true);
            try {
                startedAt=await Task.Run(()=>engine.Launch(review,true));
                SetLocked(false);Watch(true);
            }catch(Exception ex){SetLocked(false);Failure(4,Problem.Describe(ex,true));}
        }
        void StopMonitoring() {
            var cancel=monitor;monitor=null;
            if(cancel!=null){cancel.Cancel();cancel.Dispose();}
        }
        void CheckConnection()=>Watch(false);
        async void Watch(bool launching) {
            StopMonitoring();
            monitor=new CancellationTokenSource();
            CancellationToken token=monitor.Token;
            Stage(4,"05   /   CONNECTION",launching?"已请求启动":"正在检查连接",
                "请在 Antigravity 中登录并进入工作区。向导只查看插件连接状态，不读取对话。");
            Progress("等待工作区",true);
            var last=T("正在检查客户端进程…",15,Muted);
            stage.Put(last);Actions("停止检查",()=>Complete(false),null,null);
            var elapsed=Stopwatch.StartNew();
            bool sawHost=false;
            try {
                for(;;) {
                    var state=await Task.Run(()=>engine.CheckStatus(startedAt),token);
                    if(token.IsCancellationRequested || closed)return;
                    if(state==Phase.Panel) {
                        StopMonitoring();
                        Stage(4,"05   /   CONNECTED","晨露已连接 Antigravity","插件已响应。若仍在欢迎页，请先完成初始设置。");
                        Instructions();Actions(null,null,"完成",Close,false);
                        return;
                    }
                    if(state==Phase.Absent) {
                        if(!launching || sawHost || elapsed.Elapsed.TotalSeconds>=4) {
                            if(launching)Failure(4,new Problem("L06","启动后未检测到客户端",
                                "请先查看 Windows 或 Antigravity 的启动提示，确认原版可正常打开。向导不会自动再开一个窗口。"));
                            else Failure(4,new Problem("L07","桌面端尚未运行","请用平时的入口启动并登录，再检查连接。"));
                            return;
                        }
                    } else sawHost=true;
                    last.Text=state==Phase.Absent?"等待客户端出现…":state==Phase.Connected?"已建立连接，正在等待面板…":
                        state==Phase.Waiting?"晨露正在等待工作区…":"桌面端已运行，正在等待插件…";
                    if(elapsed.Elapsed.TotalSeconds>=25) {
                        Failure(4,new Problem("L08",state==Phase.Connected?"已连接，尚未确认面板":"尚未收到面板就绪记录",
                            "请先进入工作区，检查「插件 → 已安装」里的「晨露 · 莱茵生命」已启用。按 Alt + Shift + D 验证。已有启动器还需支持本机调试。"));
                        return;
                    }
                    await Task.Delay(650,token);
                }
            } catch(OperationCanceledException) when(token.IsCancellationRequested) {}
              catch(Exception ex){if(!token.IsCancellationRequested && !closed)Failure(4,Problem.Describe(ex,true));}
        }

        void HideSheet() {
            held=false;modal.Children.Clear();modal.Visibility=Visibility.Collapsed;shell.IsEnabled=true;
            if(next!=null && next.IsEnabled)next.Focus();else help.Focus();
        }
        TextBox Sheet(string title,string text,string confirm="知道了",Action action=null) {
            modal.Children.Clear();held=true;
            var box=new DockPanel();
            var heading=T(title,25,Ink,true).Gap(0,0,0,14);
            DockPanel.SetDock(heading,Dock.Top);box.Put(heading);
            var bar=Row();bar.HorizontalAlignment=HorizontalAlignment.Right;
            DockPanel.SetDock(bar,Dock.Bottom);
            var ok=Btn(confirm,true);
            if(action!=null){
                var cancel=Btn("返回");AutomationProperties.SetAutomationId(cancel,"SheetBack");cancel.Click+=(s,e)=>HideSheet();bar.Put(cancel.Gap(0,0,12));
            }
            ok.Click+=(s,e)=>{HideSheet();action?.Invoke();};
            AutomationProperties.SetAutomationId(ok,"Dismiss");
            bar.Put(ok);box.Put(bar.Gap(0,18));
            var bodyText=new TextBox{Text=text,IsReadOnly=true,TextWrapping=TextWrapping.Wrap,
                BorderThickness=new Thickness(0),Background=Brushes.Transparent,Foreground=B(Ink),
                FontSize=14.5,VerticalScrollBarVisibility=ScrollBarVisibility.Auto};
            TextBlock.SetLineHeight(bodyText,24);
            AutomationProperties.SetName(bodyText,title);
            box.Put(bodyText);
            var panel=new Border{Background=B(White),BorderBrush=B(Rule),BorderThickness=new Thickness(1),
               Margin=new Thickness(25),MaxWidth=650,MaxHeight=535,Padding=new Thickness(28,26,28,23),
               VerticalAlignment=VerticalAlignment.Center,HorizontalAlignment=HorizontalAlignment.Stretch,Child=box};
            modal.Put(panel);shell.IsEnabled=false;modal.Visibility=Visibility.Visible;
            ok.Focus();return bodyText;
        }
        void Details(Problem p)=>Sheet("诊断信息",p.Summary+"\n\n复制内容只包含产品版本、问题短码和处理建议。","复制短码和建议",()=>Copy(p));
        void Copy(Problem p) {
            try {Clipboard.SetText(p.Summary);Sheet("已复制诊断摘要",p.Summary);}
            catch(System.Runtime.InteropServices.ExternalException){Sheet("可选中文字手动复制",p.Summary);}
        }
        async void About() {
            var edition=ed;
            var checkedSource=review?.Source;
            var bodyText=Sheet("许可与素材说明","正在核对所选版本的许可文件…");
            try {
                var content=await Task.Run(()=>(checkedSource??new Payload(edition)).LicenseText());
                if(!closed && bodyText.IsVisible)bodyText.Text=content;
            }catch(Exception ex){if(!closed && bodyText.IsVisible)bodyText.Text=Problem.Describe(ex).Summary;}
        }
        void Location()=>Sheet("安装位置和备份",
            "当前用户的插件目录\n%USERPROFILE%\\.gemini\\config\\plugins\\rhinelab-dew\n\n"+
            "所选插件约占 "+review.Space+" MiB。新版校验通过后，原插件会移入备份目录。\n\n"+
            (review.Paths.Redirected ? "实际插件目录\n"+review.Paths.Target+"\n\n实际备份目录\n"+review.Paths.History+
                "\n\n请确认这些位置可信。安装会保留原链接。" :
                "%USERPROFILE%\\.gemini\\morning-dew-backups")+"\n\n"+
            "不会设置开机启动、改动账号、替换快捷方式或修改系统代理。恢复和卸载的方法见安装帮助。");
        void Help()=>Sheet("安装帮助",
            "开始前\n适配 Windows x64、Antigravity 桌面版 2.43.1 和宿主提供的运行环境或 Node 22。先安装并打开一次桌面端。无需管理员权限。\n\n"+
            "安装和换版\n保存任务，从系统托盘完全退出 Antigravity。支持 .gemini、config、plugins 及桌面端上级目录的本地链接。请在「查看安装位置与备份说明」核对实际位置。检查通过后点「选择偏好」，可调整开屏、休息、任务提醒、工作区和外观。保持原样直接安装，不会改写设置。已装同一版本时可跳过写入。仅核对文件，无法判断是否已登录。\n\n"+
            "偏好设置\n安装或换版前可以逐页选择。不调整时保留原设置，新用户默认 6 秒静音。三语版和纯音效版分别记住开屏声音、定时休息与任务提示音。其余偏好共用。要修改同版本偏好，请完全退出 AGY，检查后选「调整开屏与提醒」。仅支持默认数据目录。\n\n"+
            "以后怎样打开\n原版用户可以再次双击本向导，选择已装版本，检查后进入「开始使用」。每次完全退出后需重新确认本机调试。使用专用代理或调试入口时，请继续使用原启动器，确认它支持 --remote-debugging-port=0。不要同时开两个入口。\n\n"+
            "看不到双环\n登录并进入工作区，按 Alt + Shift + D。检查「插件 → 已安装」里的晨露是否启用，托盘退出后再按原方式启动。初次默认静音，任务完成与审批提醒共用一个总开关。\n\n"+
            "原版 ZIP 与可选工具\nZIP 版仍可独立使用。解压后可打开 Studio-AGY.html 导出壁纸，或按说明用 Quota.cmd 导入已登录的官方 CLI 1.6.4。向导不包含 Google 程序，不接触登录凭据。额度查询仅支持默认安装位置的桌面端。\n\n"+
            "卸载和恢复\n完全退出 Antigravity，解压随附原版 ZIP。运行 Uninstall.cmd 移出插件，保存设置与备份。确认备份可信后，Restore.cmd 可恢复最近的插件副本，设置保持当前值。不可执行脚本时请遵守本机策略。若出现 I07，请保留插件和备份目录，勿直接重装。");
    }
}
