# WPF tests, no network access. Run on a private desktop in Windows PowerShell 5.1.
param([Parameter(Mandatory)][string]$Root,[Parameter(Mandatory)][string]$Proof)
$ErrorActionPreference='Stop'
if($Proof -notmatch '^[A-Za-z]:\\' -or (Test-Path -LiteralPath $Proof)){throw 'expected new scratch path'}
Add-Type -AssemblyName WindowsBase,PresentationCore,PresentationFramework
[void][IO.Directory]::CreateDirectory($Proof)
$exe=(Get-Item -LiteralPath "$Root\LeafVein.exe").FullName
$assembly=[Reflection.Assembly]::LoadFile($exe)
$type=$assembly.GetType('LeafVein.UpdatePrompt',$true)
Add-Type -TypeDefinition @'
using System;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Threading;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
public static class TestOffer {
    static void Require(bool ok) { if(!ok) throw new Exception("Update dialog assertion"); }
    static void Save(Window w,string path) {
        w.UpdateLayout();
        const double dpi=144;
        var bitmap=new RenderTargetBitmap((int)Math.Ceiling(w.ActualWidth*1.5),(int)Math.Ceiling(w.ActualHeight*1.5),dpi,dpi,PixelFormats.Pbgra32);
        bitmap.Render(w);
        var image=new PngBitmapEncoder();
        image.Frames.Add(BitmapFrame.Create(bitmap));
        using(var file=new FileStream(path,FileMode.CreateNew)) image.Save(file);
    }
    static void Click(Window w,string command) {
        var button=w.FindName(command) as Button;
        Require(button!=null && button.IsVisible && button.IsEnabled);
        var origin=button.TranslatePoint(new Point(),w);
        Require(origin.Y>=0 && origin.X>=0 && origin.X+button.ActualWidth<=w.ActualWidth+1 &&
            origin.Y+button.ActualHeight<=w.ActualHeight+1);
        button.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
    }
    public static void Run(Type prompt,string folder,string edition){
        var app=Application.Current ?? new Application{ShutdownMode=ShutdownMode.OnExplicitShutdown};
        var flags=BindingFlags.Static|BindingFlags.NonPublic;
        var offer=prompt.GetMethod("Offer",flags);
        var work=prompt.GetMethod("Progress",flags);
        string text="隔离升级演练\n保留启动设置和自定义壁纸，验证便携版更新后仍可使用原入口。";
        foreach(string action in new[]{"cancel","next","restart","stop","finish","error"}){
            int tick=0;
            bool clicked=false,accepted=false;
            Exception error=null;
            var timer=new DispatcherTimer {Interval=TimeSpan.FromMilliseconds(110)};
            timer.Tick+=(s,e)=>{
                var w=app.Windows.Cast<Window>().LastOrDefault(x=>x.IsVisible && x.IsLoaded);
                if(w==null)return;
                try {
                    if(++tick>45)throw new TimeoutException();
                    if(action=="finish"||action=="error")return;
                    if(action=="restart"&&clicked&&!accepted&&w.Owner!=null){
                        accepted=true;
                        Save(w,Path.Combine(folder,"confirm.png"));
                        Click(w,"Primary");return;
                    }
                    if(clicked)return;
                    if(action=="cancel"&&tick==1){w.Width=430;return;}
                    clicked=true;
                    if(action!="stop") {
                        var content=w.FindName("Changes") as TextBlock;
                        Require(content!=null && content.Text==text);
                        Require(((Button)w.FindName("Primary")).IsDefault);
                    }
                    Save(w,Path.Combine(folder,action+".png"));
                    // Allow the tick to reschedule before entering the nested
                    // restart confirmation's dispatcher.
                    w.Dispatcher.BeginInvoke(new Action(()=>{
                        try { Click(w,action=="next"?"Primary":action=="restart"?"Restart":"Secondary"); }
                        catch(Exception fail){error=fail;w.Close();}
                    }));
                }catch(Exception fail){
                    error=fail;w.Close();
                }
            };
            timer.Start();
            try {
                if(action=="finish"||action=="stop"||action=="error"){
                    Action<CancellationToken,Action<long>> run=(token,report)=>{
                        if(action=="error")throw new InvalidDataException();
                        for(int i=1;i<=6;i++){
                            if(token.WaitHandle.WaitOne(action=="stop"?300:40))token.ThrowIfCancellationRequested();
                            report(i*1024);
                        }
                    };
                    try{
                        bool ok=(bool)work.Invoke(null,new object[]{"正在验证更新",run,action=="stop"?0L:6144L});
                        Require(action!="error" && ok==(action=="finish"));
                    }catch(TargetInvocationException ex){
                        if(action!="error" || !(ex.InnerException is InvalidDataException))throw;
                    }
                }else{
                    string actual=(string)offer.Invoke(null,new object[]{"0.5.0","0.5.1",edition,"zip",text,238000000L});
                    Require(actual==action && clicked && (action!="restart"||accepted));
                }
                if(error!=null)throw error;
                Console.WriteLine("PASS WPF update "+action);
            }finally{timer.Stop();}
        }
    }
}
'@ -ReferencedAssemblies @('System','System.Core','System.Xaml',[Windows.Window].Assembly.Location,[Windows.Media.Visual].Assembly.Location,[Windows.Threading.Dispatcher].Assembly.Location)
$edition=$assembly.GetType('LeafVein.DesktopHost',$true).GetProperty('Edition',[Reflection.BindingFlags]'NonPublic,Static').GetValue($null,$null)
[TestOffer]::Run($type,$Proof,$edition)
