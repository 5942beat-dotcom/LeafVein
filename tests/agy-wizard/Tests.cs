// Executable-level tests. Production is a referenced EXE; only this harness supplies a test home and desktop.
using System;
using System.Collections.Generic;
using System.Linq;
using System.IO;
using System.Diagnostics;
using System.IO.Compression;
using System.Threading.Tasks;
using System.Threading;
using System.Text;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using System.Security.Cryptography;
using MorningDew;

sealed class Mock : IDesktop {
    public readonly DesktopInfo Model=new DesktopInfo{Version="2.43.1.0",Node="22.22.2"};
    public int Starts,Calls;
    public Phase State = Phase.Panel;
    public int StartError {get;set;}
    public bool Busy()=>Model.Running;
    public DesktopInfo Inspect()=>new DesktopInfo{Node=Model.Node,Version=Model.Version,Running=Model.Running,Managed=Model.Managed,Issue=Model.Issue};
    public void Start(DesktopInfo h){
        Starts++;
        if(StartError!=0)throw new System.ComponentModel.Win32Exception(StartError);
    }
    public Phase Probe(DateTime at){Calls++;return State;}
}
partial class Tests {
    static string report,home,bin,linkHome;
    static List<string> cases=new List<string>();
    static DateTimeOffset begin;
    static readonly JavaScriptSerializer JSON=new JavaScriptSerializer();
    static readonly Dictionary<string,object> pictures=new Dictionary<string,object>();
    static readonly Dictionary<string,string> zips=new Dictionary<string,string>();
    static Wizard window;
    static Mock client;
    static Installer engine;
    static string target=>Path.Combine(home,@".gemini\config\plugins\rhinelab-dew");
    static string history=>Path.Combine(home,@".gemini\morning-dew-backups");
    static string Hash(Stream input){using(var s=SHA256.Create())return BitConverter.ToString(s.ComputeHash(input)).Replace("-","").ToLowerInvariant();}
    static string Hash(string file){using(var a=File.OpenRead(file))return Hash(a);}
    static void Ensure(bool ok,string hint){if(!ok)throw new Exception(hint);}
    static void Passed(string name){cases.Add(name);Console.WriteLine("PASS "+name);}
    static void Home(string id){
        if(window!=null){window.Close();window=null;}
        home=Path.Combine(report,"home-"+id);
        Ensure(!Directory.Exists(home),"New home required");
        Directory.CreateDirectory(home);
        client=new Mock();engine=new Installer(home,client);
    }
    static void Show(double w=1060,double h=728,bool chrome=false) {
        window=new Wizard(engine){WindowStartupLocation=WindowStartupLocation.Manual,ShowActivated=false,ShowInTaskbar=false,
            Left=-18000,Top=-18000,WindowStyle=chrome?WindowStyle.SingleBorderWindow:WindowStyle.None,
            ResizeMode=chrome?ResizeMode.CanResize:ResizeMode.NoResize,Width=w,Height=h};
        window.Show();window.UpdateLayout();
    }
    static IEnumerable<FrameworkElement> Tree(DependencyObject root) {
        int n=VisualTreeHelper.GetChildrenCount(root);
        for(int i=0;i<n;i++){
            var c=VisualTreeHelper.GetChild(root,i);
            if(c is FrameworkElement el && el.IsVisible)yield return el;
            foreach(var e in Tree(c))yield return e;
        }
    }
    static FrameworkElement Find(string id)=>Tree(window).FirstOrDefault(e=>AutomationProperties.GetAutomationId(e)==id);
    static string Texts()=>String.Join(" ",Tree(window).OfType<TextBlock>().Select(t=>t.Text));
    static void Click(string id){
        var x=Find(id) as ButtonBase;
        Ensure(x!=null && x.IsEnabled,"missing/disabled "+id+" "+Texts());
        if(x is RadioButton r)r.IsChecked=true;
        else if(x is CheckBox c)c.IsChecked=!(c.IsChecked??false);
        else x.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
        window.UpdateLayout();
    }
    static async Task Until(string label,int ms=15000) {
        var sw=Stopwatch.StartNew();
        do{
            await Task.Delay(35);
            if(Texts().Contains(label))return;
        }while(sw.ElapsedMilliseconds<ms);
        throw new Exception("not reached: "+label+" got "+Texts());
    }
    static async Task Shot(string key,double scale=1.25,int delay=85) {
        await Task.Delay(delay);window.UpdateLayout();
        if(Find("Section-0")!=null) {
            var scroll=Tree(window).OfType<ScrollViewer>().First();
            Ensure(scroll.ScrollableHeight<2,key+" requires scrolling at default size: "+scroll.ScrollableHeight);
        }
        var surface=(FrameworkElement)window.Content;
        double w=surface.ActualWidth,h=surface.ActualHeight;
        var elements=new Dictionary<string,object>();
        foreach(var el in Tree(window).Where(x=>x is ButtonBase && x.IsEnabled)){
            var id=AutomationProperties.GetAutomationId(el);
            if(id.Length<1)continue;
            var pt=el.TranslatePoint(new Point(0,0),surface);
            Ensure(pt.X>=-1 && pt.Y>=-1 && pt.X+el.ActualWidth<=w+1 && pt.Y+el.ActualHeight<=h+1,key+" offscreen "+id+" "+pt);
            elements[id]=new[]{pt.X,pt.Y,el.ActualWidth,el.ActualHeight};
        }
        foreach(var el in Tree(window).OfType<TextBlock>()){
            if(el.TextWrapping==TextWrapping.Wrap)continue;
            Ensure(el.DesiredSize.Width<=el.ActualWidth+1,key+" cropped "+el.Text);
        }
        var bmp=new RenderTargetBitmap((int)Math.Round(w*scale),(int)Math.Round(h*scale),96*scale,96*scale,PixelFormats.Pbgra32);
        bmp.Render(surface);
        var enc=new PngBitmapEncoder();enc.Frames.Add(BitmapFrame.Create(bmp));
        var filename=Path.Combine(report,key+".png");
        using(var f=File.Create(filename))enc.Save(f);
        var names=elements.Keys.ToDictionary(o=>o,o=>AutomationProperties.GetName(Find(o)));
        var dialog=Tree(window).OfType<TextBox>().Where(t=>t.IsReadOnly).Select(t=>new{title=AutomationProperties.GetName(t),text=t.Text}).FirstOrDefault();
        pictures[key]=new{w,h,elements,names,dialog,labels=Texts(),sha=Hash(filename)};
        Console.WriteLine("SHOT "+key+" "+w+"x"+h);
    }
    static async Task CheckLicense(bool voice) {
        Click("About");
        var wait=Stopwatch.StartNew();
        var box=Tree(window).OfType<TextBox>().Single(t=>t.IsReadOnly);
        while(!box.Text.Contains("MIT License") && wait.ElapsedMilliseconds<8000)await Task.Delay(40);
        var text=box.Text.Replace("\r","");
        string zipName=voice?"Voice.zip":"Effects.zip";
        using(var f=typeof(Installer).Assembly.GetManifestResourceStream(zipName))
        using(var z=new ZipArchive(f,ZipArchiveMode.Read)) {
            foreach(var name in new[]{"LICENSE","THIRD_PARTY_NOTICES.md","LICENSE-LeafVein.txt","LICENSE-RhineLabUI.txt"}) {
                using(var entry=z.GetEntry("rhinelab-dew/"+name).Open())
                using(var reader=new StreamReader(entry))Ensure(text.Contains(reader.ReadToEnd().Replace("\r","")),"missing or altered "+name);
            }
        }
        Ensure(text.Contains("三语版声音")==voice && text.Contains("GPT-SoVITS")==voice,"cross-edition notices");
        await Shot(voice?"About":"AboutFx");Click("Dismiss");
        Passed("in-app notices match "+zipName);
    }
    static async Task RunInterface(){
        Home("ui");Show();await Shot("01-editions");await CheckLicense(true);
        Click("Effects");await Shot("01-effects");Click("Voice");
        Click("Next");await Until("可以安装");await Shot("02-check");
        Ensure(!Directory.EnumerateFileSystemEntries(home).Any(),"preflight modified home");
        Passed("inspect without writes");
        Click("Location");await Shot("02-location");Click("Dismiss");
        Click("Next");await Until("配音语言");await Shot("03-voice");
        Ensure(!Directory.EnumerateFileSystemEntries(home).Any(),"preferences preview wrote to disk");
        Click("Next");await Shot("03-install",1.25,5);await Until("晨露已安装");await Shot("04-success");
        Ensure(client.Starts==0,"automatic launch");Passed("install does not launch");
        Click("Next");await Shot("05-consent");
        Ensure(!Find("Next").IsEnabled,"consent defaulted on");Click("Back");Ensure(client.Starts==0,"cancelled launch");
        Click("Next");Click("Consent");await Shot("05-checked");Click("Next");await Until("晨露已连接 Antigravity");
        Ensure(Texts().Contains("若仍在欢迎页") && Texts().Contains("登录并进入工作区后") && !Texts().Contains("已接入工作区"),"welcome page is not an active workspace");
        Ensure(client.Starts==1 && client.Calls==1,"launch count");await Shot("06-panel");
        Passed("cancel, consent and confirmed panel");
        window.Close();window=null;client.Model.Managed=true;
        Show();Click("Next");await Until("已安装相同版本");await Shot("02-same");
        Click("Location");await Shot("02-same-location");Click("Dismiss");
        Click("Adjust");await Shot("03-same");Click("Back");
        Click("Next");await Shot("04-proxy");
        Ensure(Texts().Contains("原代理") && Find("Consent")==null,"lost proxy");
        Passed("already installed with custom entry");
        window.Close();window=null;client.Model.Running=true;
        Show();Click("Effects");Click("Next");await Until("仍在运行");await Shot("02-busy");Click("Details");await Shot("02-details");Click("SheetBack");
        client.Model.Running=false;Click("Next");await Until("可以切换版本");await Shot("02-switch");
        Click("Location");await Shot("02-switch-location");Click("Dismiss");
        Click("Next");await Until("播放开屏音效");await Shot("03-change");
        Click("Next");await Shot("03-switch",1.25,5);await Until("晨露已安装");await Shot("04-switched");
        Ensure(engine.Examine(Edition.Effects).Same,"effect mismatch");
        Ensure(client.Starts==1,"second start");Passed("busy, retry and switch");
        Click("Help");await Shot("Help");Click("Dismiss");await CheckLicense(false);
        window.Close();window=null;
    }

    [STAThread]
    static int Main(string[] args) {
        begin=DateTimeOffset.Now;
        report=Path.GetFullPath(args[0]);
        string suite=args[1];
        linkHome=args.Length==3?args[2]:null;
        bin=typeof(Installer).Assembly.Location;
        if(Directory.Exists(report))throw new Exception("Choose a fresh report directory");
        Directory.CreateDirectory(report);
        Console.OutputEncoding=new UTF8Encoding(false);
        var app=new Application{ShutdownMode=ShutdownMode.OnExplicitShutdown};
        app.Startup+=async (o,e)=>{
            try{
                Console.WriteLine(begin.ToString("o")+" "+Hash(bin));
                if(suite=="moved")await RunMoved();
                if(suite=="ui"||suite=="all")await RunInterface();
                if(suite=="preferences"||suite=="all")await RunPreferences();
                if(suite=="engine"||suite=="all") {
                    RunEngine();
                    await RunLinks();
                }
                if(suite=="upgrade"||suite=="all")RunUpgrade();
                if(suite=="small"||suite=="all")await RunSmall();
                if(suite=="startup"||suite=="all")await RunStartup();
                if(suite=="host"||suite=="all")RunHost();
                Ensure(cases.Count>0,"empty suite");
                File.WriteAllText(Path.Combine(report,"result.json"),JSON.Serialize(new{begin=begin.ToString("o"),
                    done=DateTimeOffset.Now.ToString("o"),exe=Hash(bin),cases,pictures,zips}));
                app.Shutdown(0);
            }catch(Exception ex){Console.WriteLine(ex);app.Shutdown(1);}
        };
        return app.Run();
    }
}
