using System;
using System.Collections.Generic;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Input;
using System.Windows.Markup;
using System.Windows.Media;
using static MorningDew.Look;

namespace MorningDew {
    public sealed partial class Wizard {
        bool savedChoices;
        readonly StackPanel options=new StackPanel();
        readonly List<Action> dependencies=new List<Action>();
        Preferences draft=>review.Choices;
        Button undo;
        TextBlock notice;
        static readonly ControlTemplate OptionTemplate=(ControlTemplate)XamlReader.Parse(@"
            <ControlTemplate xmlns='http://schemas.microsoft.com/winfx/2006/xaml/presentation' TargetType='RadioButton'>
              <Border Name='box' Background='#FFFEFA' BorderBrush='#C7C8BA' BorderThickness='1' CornerRadius='2' Padding='3,4'>
                <ContentPresenter Name='caption' VerticalAlignment='Center' HorizontalAlignment='Center'/>
              </Border>
              <ControlTemplate.Triggers>
                <Trigger Property='IsMouseOver' Value='True'><Setter TargetName='box' Property='Background' Value='#F1F4E7'/></Trigger>
                <Trigger Property='IsChecked' Value='True'>
                  <Setter TargetName='box' Property='Background' Value='#536631'/>
                  <Setter TargetName='box' Property='BorderBrush' Value='#536631'/>
                  <Setter TargetName='caption' Property='TextElement.Foreground' Value='#FFFEFA'/>
                  <Setter Property='FontWeight' Value='Bold'/>
                </Trigger>
                <Trigger Property='IsKeyboardFocused' Value='True'><Setter TargetName='box' Property='BorderBrush' Value='#E86923'/><Setter TargetName='box' Property='BorderThickness' Value='2'/></Trigger>
              </ControlTemplate.Triggers>
            </ControlTemplate>");
        static readonly ControlTemplate ToggleTemplate=(ControlTemplate)XamlReader.Parse(@"
            <ControlTemplate xmlns='http://schemas.microsoft.com/winfx/2006/xaml/presentation' TargetType='CheckBox'>
              <Grid Background='Transparent'>
                <Grid.ColumnDefinitions><ColumnDefinition Width='*'/><ColumnDefinition Width='Auto'/></Grid.ColumnDefinitions>
                <ContentPresenter VerticalAlignment='Center'/>
                <Border Name='rail' Grid.Column='1' Width='40' Height='22' CornerRadius='11' Background='#797D74' BorderBrush='Transparent' BorderThickness='1'>
                  <Ellipse Name='handle' Width='16' Height='16' Margin='2' Fill='White' HorizontalAlignment='Left'/>
                </Border>
              </Grid>
              <ControlTemplate.Triggers>
                <Trigger Property='IsChecked' Value='True'>
                  <Setter TargetName='rail' Property='Background' Value='#536631'/>
                  <Setter TargetName='handle' Property='HorizontalAlignment' Value='Right'/>
                </Trigger>
                <Trigger Property='IsMouseOver' Value='True'><Setter TargetName='rail' Property='Opacity' Value='0.84'/></Trigger>
                <Trigger Property='IsKeyboardFocused' Value='True'><Setter TargetName='rail' Property='BorderBrush' Value='#EA6512'/></Trigger>
              </ControlTemplate.Triggers>
            </ControlTemplate>");

        void Configure() {
            try {
                if(draft==null)review.Choices=Preferences.Read(review);
            } catch(Exception ex){Failure(1,Problem.Describe(ex));return;}
            string accept=review.Same?"保存并继续":review.Switching?"确认换版":review.Replace?"备份并安装":"安装晨露";
            if(draft==null) {
                Stage(2,"03   /   PREFERENCES","保留原有偏好","当前无法安全读取默认设置文件。向导不会新建、重置或覆盖它。");
                stage.Put(Note("如使用自定义数据目录，或设置文件被占用、损坏、单独链接，请在进入工作区后用双环调整偏好。",true));
                Actions("上一步",DisplayCheck,review.Same?"开始使用":accept,review.Same?(Action)(()=>Complete(false)):Install);
                return;
            }
            Stage(2,"03   /   PREFERENCES",null);
            scroll.VerticalContentAlignment=stage.VerticalAlignment=VerticalAlignment.Top;
            var heading=Cols(-1,0,-1);
            heading.Put(T("偏好设置",29,Ink,true));
            heading.Put(T(review.EditionName,14,Green,true).Gap(14,5),1);
            undo=Btn("撤销本次调整",false,true);
            AutomationProperties.SetAutomationId(undo,"Undo");
            heading.Put(undo,2);stage.Put(heading.Gap(0,0,0,12));
            var pages=new[]{"开屏","休息","任务","工作区","外观"};
            var tabs=Cols(0,0,0,0,0);
            int active=0;
            void SelectPage(int index){
                active=index;options.Children.Clear();dependencies.Clear();
                switch(index) {
                    case 0:OpeningOptions();break;
                    case 1:RestOptions();break;
                    case 2:TaskOptions();break;
                    case 3:WorkspaceOptions();break;
                    case 4:AppearanceOptions();break;
                }
                RefreshChoices();scroll.ScrollToTop();
            }
            for(int i=0;i<pages.Length;i++) {
                int tab=i;
                var r=Option("Section",i.ToString(),pages[i],i==0);
                r.Checked+=(s,e)=>SelectPage(tab);
                tabs.Put(r.Gap(0,0,i==4?0:5),i);
            }
            stage.Put(tabs.Gap(0,0,0,8));
            // The wizard can return here after showing the checked paths.
            if(options.Parent is Panel prior)prior.Children.Remove(options);
            stage.Put(options);
            stage.Put(Line().Gap(0,9,0,7));
            notice=T("",13.5,Muted);
            stage.Put(notice);
            undo.Click+=(s,e)=>{draft.Reset();SelectPage(active);};
            Actions("上一步",DisplayCheck,accept,Install);
            SelectPage(0);
        }
        void RefreshChoices() {
            foreach(var update in dependencies)update();
            undo.IsEnabled=draft.Changed;
            notice.Text=draft.Changed?"确认后仅保存本次调整。以后可按 Alt + Shift + D 继续设置。":
                draft.Existing?"已读取原有偏好。不调整就直接继续，原设置文件保持不变。":
                "沿用默认值可直接继续。安装后按 Alt + Shift + D 也能调整。";
        }
        static RadioButton Option(string group,string id,string text,bool selected) {
            var r=new RadioButton{Content=text,FontFamily=new FontFamily(UI),FontSize=13.5,Foreground=B(Ink),
                MinHeight=33,GroupName=group,IsChecked=selected,Cursor=Cursors.Hand,
                VerticalContentAlignment=VerticalAlignment.Center};
            if(!HC)r.Template=OptionTemplate;
            AutomationProperties.SetAutomationId(r,group+"-"+id);
            AutomationProperties.SetName(r,text);
            return r;
        }
        void Item(FrameworkElement control,Func<bool> enabled=null) {
            if(enabled!=null)dependencies.Add(()=>{
                control.IsEnabled=enabled();control.Opacity=control.IsEnabled||HC?1:.54;
            });
            options.Put(control.Gap(0,3,0,3));
        }
        static Grid Labeled(string label) {
            var line=Cols(106,0);
            line.Put(T(label,14,Muted));return line;
        }
        void Group<T>(string key,string label,T current,Action<T> apply,T[] values,string[] captions,Func<bool> enabled=null) {
            var row=Labeled(label);
            var bar=Cols(new double[values.Length]);
            for(int i=0;i<values.Length;i++) {
                T value=values[i];
                var radio=Option(key,value.ToString(),captions[i],Equals(current,value));
                AutomationProperties.SetName(radio,label+" · "+captions[i]);
                radio.Checked+=(o,e)=>{apply(value);RefreshChoices();};
                bar.Put(radio.Gap(0,0,i==values.Length-1?0:4),i);
            }
            row.Put(bar,1);Item(row,enabled);
        }
        void Pick<T>(string key,string label,T[] values,string[] captions,Func<bool> enabled=null)=>
            Group(key,label,draft.Get<T>(key),v=>draft.Set(key,v),values,captions,enabled);
        void Toggle(string key,string label,Func<bool> enabled=null,bool reverse=false)=>
            Item(Flag(key,label,reverse),enabled);
        CheckBox Flag(string key,string label,bool reverse=false) {
            var control=new CheckBox{Content=label,FontSize=14,Foreground=B(Ink),MinHeight=29,Cursor=Cursors.Hand,
                IsChecked=draft.Get<bool>(key)!=reverse,VerticalContentAlignment=VerticalAlignment.Center};
            if(!HC)control.Template=ToggleTemplate;
            AutomationProperties.SetAutomationId(control,key);
            AutomationProperties.SetName(control,label);
            RoutedEventHandler set=(o,e)=>{draft.Set(key,(control.IsChecked==true)!=reverse);RefreshChoices();};
            control.Checked+=set;control.Unchecked+=set;
            return control;
        }
        void Level(string key,string label,Func<bool> enabled=null,int minimum=0,int maximum=100,int step=1) {
            var line=Labeled(label);
            var content=Cols(0,54);
            var slider=new Slider{Minimum=minimum,Maximum=maximum,Value=draft.Get<int>(key),TickFrequency=step,
                IsSnapToTickEnabled=true,SmallChange=step,LargeChange=step==1?5:step,IsMoveToPointEnabled=true,MinHeight=27,
                VerticalAlignment=VerticalAlignment.Center,Foreground=B(Green)};
            AutomationProperties.SetName(slider,label);AutomationProperties.SetAutomationId(slider,key);
            var readout=T(slider.Value+"%",14,Green,true,Mono);
            readout.HorizontalAlignment=HorizontalAlignment.Right;
            slider.ValueChanged+=(o,e)=>{int n=(int)Math.Round(slider.Value);readout.Text=n+"%";draft.Set(key,n);RefreshChoices();};
            content.Put(slider);content.Put(readout,1);line.Put(content,1);Item(line,enabled);
        }
        void Hint(string text)=>options.Put(T(text,13,Muted).Gap(0,5,0,3));
        void OpeningOptions() {
            bool voice=ed==Edition.Voice;
            bool Film()=>draft.Get<string>("mode")=="short"||draft.Get<string>("mode")=="full";
            Pick("mode","开屏动效",new[]{"off","trace","short","full"},new[]{"关闭","仅双环","6 秒","14 秒"});
            if(voice)Pick("voice","配音语言",new[]{"zh","ja","en"},new[]{"中文","日语","英语"});
            Toggle("muted",voice?"播放开屏配音和环境音":"播放开屏音效",Film,true);
            Level("volume","开屏音量",()=>Film()&&!draft.Get<bool>("muted"),1);
            Pick("frame","画面比例",new[]{"auto","contain","cover"},new[]{"自适应","完整","铺满"},Film);
            Toggle("live","水波展开当前工作区",Film);
            Hint(voice?"配音语言也用于休息和任务提醒。仅双环时不播放影片和声音。":"纯音效版不含人声。仅双环时不播放影片和声音。");
        }
        void RestOptions() {
            bool Active()=>draft.Get<bool>("whispers");
            Toggle("whispers",ed==Edition.Voice?"定时休息提醒 · 缪缪的悄悄话":"定时休息提醒 · 仅显示字幕");
            Pick("whisperMinutes","间隔（分钟）",new[]{30,45,50,60,90},new[]{"30","45","50","60","90"},Active);
            if(ed==Edition.Voice)Level("whisperVolume","休息音量",Active);
            Toggle("showTimer","显示前台计时");
            Toggle("quietHoursEnabled","开启免打扰时段");
            string Time(int min)=>(min/60).ToString("00")+":"+(min%60).ToString("00");
            int start=draft.Get<int>("quietHoursStart"),end=draft.Get<int>("quietHoursEnd");
            var ranges=new Dictionary<int,int>{{1320,480},{1380,420},{0,480},{720,840}};
            var presets=new List<int>();var labels=new List<string>();
            foreach(var slot in ranges){presets.Add(slot.Key);labels.Add((slot.Key/60).ToString("00")+" – "+(slot.Value/60).ToString("00")+" 时");}
            bool match=ranges.TryGetValue(start,out int stop)&&end==stop;
            Group("quiet","免打扰",match?start:-1,v=>{draft.Set("quietHoursStart",v);draft.Set("quietHoursEnd",ranges[v]);},
                presets.ToArray(),labels.ToArray(),()=>draft.Get<bool>("quietHoursEnabled"));
            var hint=T("",13,Muted);
            dependencies.Add(()=>hint.Text="休息只计前台使用时间。"+(draft.Get<bool>("quietHoursEnabled")?
                "免打扰 "+Time(draft.Get<int>("quietHoursStart"))+" – "+Time(draft.Get<int>("quietHoursEnd"))+"，也适用于任务提醒。":
                "免打扰时段也适用于任务提醒。"));
            options.Put(hint.Gap(0,5,0,3));
        }
        void TaskOptions() {
            bool Active()=>draft.Get<bool>("completionEnabled");
            Toggle("completionEnabled","任务完成与审批提醒");
            Pick("completionMinSec","任务最短用时",new[]{15,30,60},new[]{"15 秒","30 秒","60 秒"},Active);
            Toggle("completionBackgroundOnly","仅在后台触发",Active);
            Toggle("completionSound",ed==Edition.Voice?"播放语音提醒":"播放提示音",Active);
            Level("completionVolume","提醒音量",()=>Active()&&draft.Get<bool>("completionSound"));
            Hint("最短用时仅适用于任务完成。审批需你本人确认，向导不会代为处理。");
        }
        void WorkspaceOptions() {
            Pick("landing","启动后",new[]{"resume","new"},new[]{"保留上次页面","进入新聊天"});
            Toggle("switchMotion","切换对话动效");
            Pick("overviewAvoidance","概览浮窗",new[]{"avoid","keep"},new[]{"自动避让","保持位置"});
            Toggle("speed","显示输出速度");
            Toggle("quota","显示剩余额度");
            Pick("planTier","套餐等级",new[]{"auto","free","pro","ultra","team"},new[]{"自动","Free","Pro","Ultra","Team"},()=>draft.Get<bool>("quota"));
            Hint("额度需另用 ZIP 的 Quota.cmd 导入官方 CLI。此处不会安装组件或登录账号。");
        }
        void AppearanceOptions() {
            var toggles=Cols(0,28,0);
            toggles.Put(Flag("wallpaper","显示工作区壁纸"));
            toggles.Put(Flag("muelsyseGreeting","显示首页问候"),2);
            Item(toggles);
            bool solar=draft.HasSunlight;
            Pick("look","明暗风格",solar?new[]{"follow","light","dark","solar"}:new[]{"follow","light","dark"},
                solar?new[]{"随界面","暖白","石墨","随日照"}:new[]{"跟随界面","暖白","石墨"});
            Pick("bodyFont","正文字体",new[]{"default","yahei","noto","wenkai","pingfang"},new[]{"默认","雅黑","思源","文楷","苹方"});
            Pick("codeFont","代码字体",new[]{"default","cascadia","jetbrains","sarasa"},new[]{"默认","Cascadia","JB Mono","更纱"});
            Level("fontScale","阅读字号",null,90,125,5);
            Level("chatBacking","对话底板",null,0,100,5);
            Level("codeBacking","代码底板",null,0,100,5);
        }
    }
}
