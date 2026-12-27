using System;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using MorningDew;

partial class Tests {
    static void ResetWindow() {
        if(window!=null){window.Close(); window=null;}
    }
    static void Reveal(string id) {
        var control=Find(id);
        Ensure(control!=null,"missing: "+id);
        control.BringIntoView();window.UpdateLayout();
        var viewport=Tree(window).OfType<ScrollViewer>().First();
        var pt=control.TranslatePoint(new Point(0,0),viewport);
        Ensure(pt.Y>=-2 && pt.Y+control.ActualHeight<=viewport.ActualHeight+2 &&
               pt.X>=-2 && pt.X+control.ActualWidth<=viewport.ActualWidth+2,
               "unreachable "+id+" "+pt+" "+control.ActualWidth+"x"+control.ActualHeight+
               " in "+viewport.ActualWidth+"x"+viewport.ActualHeight);
    }
    static async Task RunSmall() {
        Home("small");
        Show(948,660);await Shot("compact",1.5);
        window.Width=840;window.Height=580;
        await Shot("narrow",1.25);
        window.Width=570;window.Height=468;
        await Task.Delay(90);
        var viewport=Tree(window).OfType<ScrollViewer>().First();
        Ensure(viewport.ScrollableHeight<=2,"minimum size should show both editions without scrolling "+viewport.ScrollableHeight);
        Reveal("Effects");Click("Effects");await Shot("short-effects",1.5);
        Reveal("Voice");Click("Voice");Click("Help");await Shot("short-help",1.5);Click("Dismiss");
        Passed("compact window and both editions visible at minimum size");
        client.Model.Node=null;
        client.Model.Version="2.44.0";
        Click("Next");await Until("可以安装");
        Ensure(Texts().Contains("Node 22") && Texts().Contains("适配基线"),"missing warnings");
        Reveal("Location");await Shot("short-environment",1.5);Click("Location");Click("Dismiss");
        Click("Back");Ensure(((RadioButton)Find("Voice")).IsChecked==true,"selection lost");
        client.Model.Issue=new Problem("H01","未找到 Antigravity","请先安装桌面端。");
        Click("Next");await Until("H01");Reveal("Details");Click("Details");Click("SheetBack");
        Ensure(!Directory.EnumerateFileSystemEntries(home).Any(),"missing host wrote to home");
        Passed("version warning, missing runtime, missing host, reachable details and back");
        ResetWindow();Show(570,468,true);
        await Shot("minimum-native",1.75);
        var live=Tree(window).OfType<ScrollViewer>().First();
        var fx=Find("Effects");var corner=fx.TranslatePoint(new Point(0,fx.ActualHeight),live);
        Ensure(corner.Y<=live.ActualHeight+1,"second option clipped by frame "+corner.Y+" > "+live.ActualHeight);
        Ensure(live.ScrollableHeight<=2,"protection note cut off in minimum frame "+live.ScrollableHeight);
        Passed("minimum frame with Windows title bar, both choices and protection note in view");
        ResetWindow();
    }
    static async Task RunStartup() {
        Home("fx");Show();
        Click("Effects");Click("Next");await Until("可以安装");await Shot("02-effects");
        Click("Location");await Shot("02-fx-location");Click("Dismiss");
        Click("Next");await Until("播放开屏音效");await Shot("03-fx");
        Click("Next");await Shot("03-effects",1.25,5);await Until("晨露已安装");
        Ensure(engine.Examine(Edition.Effects).Same && client.Starts==0,"effect launch");
        await Shot("04-effects");
        Passed("fresh effects installation through UI and no auto start");
        client.State=Phase.Absent;
        Click("Existing");await Until("桌面端尚未运行");await Shot("L07");Click("Return");
        Ensure(Find("Next")!=null && client.Starts==0,"no return to start");
        Click("Next");Click("Consent");Click("Consent");
        Ensure(!Find("Next").IsEnabled && client.Starts==0,"withdraw consent");
        Click("Consent");client.StartError=5;Click("Next");await Until("Windows 已阻止启动");await Shot("L04");
        Ensure(client.Starts==1 && client.Calls==1,"access denied retried");
        Passed("manual connection before client, return, revoke, access denied without retry");
        Click("Return");Click("Next");
        Ensure(!Find("Next").IsEnabled,"consent persisted");
        client.StartError=0;
        Click("Consent");Click("Next");await Until("启动后未检测到客户端",10000);await Shot("L06");
        Ensure(client.Starts==2,"auto retry after missing client");
        Passed("early exit or absent client does not open a second instance");
        client.State=Phase.Waiting;Click("Next");await Until("正在等待工作区");
        Click("Back");await Task.Delay(750);
        Ensure(Texts().Contains("晨露已就绪") && client.Starts==2,"cancel monitor");
        Passed("cancel pending connection without stale update");
        client.State=Phase.Connected;Click("Existing");await Until("已建立连接");await Shot("06-wait");
        await Until("尚未确认面板",31000);await Shot("L08");
        Ensure(!Texts().Contains("晨露已连接 Antigravity") && client.Starts==2,"false ready");
        client.State=Phase.Panel;Click("Next");await Until("晨露已连接 Antigravity");await Shot("06-effects");
        Ensure(client.Starts==2,"retry re-launched application");
        Passed("timeout with connection only, manual recheck, then panel without relaunch");
        ResetWindow();
        client.Model.Running=true;
        Show();Click("Effects");Click("Next");await Until("已安装相同版本");
        Click("Next");Ensure(Find("Existing")==null && Texts().Contains("检查连接"),"active client creates duplicate");
        Click("Next");await Until("晨露已连接 Antigravity");
        Ensure(client.Starts==2,"duplicate start");
        Passed("already running and installed, check without relaunch");
        ResetWindow();
    }
}
