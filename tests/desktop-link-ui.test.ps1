param([Parameter(Mandatory)][string]$Root,[Parameter(Mandatory)][string]$Proof)
$ErrorActionPreference='Stop'
if($Proof -notmatch '^[A-Za-z]:\\' -or (Test-Path -LiteralPath $Proof)){throw 'new private proof directory required'}
[void][IO.Directory]::CreateDirectory($Proof)
Add-Type -AssemblyName WindowsBase,PresentationCore,PresentationFramework
$assembly=[Reflection.Assembly]::LoadFile((Get-Item -LiteralPath "$Root\LeafVein.exe").FullName)
$dialog=$assembly.GetType('LeafVein.DesktopLinkDialog',$true)
# Pure UI objects: no file I/O or shortcut callbacks are available to these rows.
Add-Type -TypeDefinition @'
using System;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.Serialization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Collections.Generic;
public static class LinkViewProof {
    static void Check(bool ok,string description){ if(!ok)throw new Exception(description); }
    static void Set(object entry,string field,string value){
        entry.GetType().GetField(field,BindingFlags.NonPublic|BindingFlags.Instance).SetValue(entry,value);
    }
    static IEnumerable<T> Find<T>(DependencyObject parent) where T:DependencyObject{
        for(int i=0;i<VisualTreeHelper.GetChildrenCount(parent);i++){
            var item=VisualTreeHelper.GetChild(parent,i);
            if(item is T)yield return (T)item;
            foreach(var nested in Find<T>(item))yield return nested;
        }
    }
    static void Save(Window w,string path){
        w.UpdateLayout();
        var bitmap=new RenderTargetBitmap((int)Math.Ceiling(w.ActualWidth*1.5),(int)Math.Ceiling(w.ActualHeight*1.5),144,144,PixelFormats.Pbgra32);
        bitmap.Render(w);
        var image=new PngBitmapEncoder();
        image.Frames.Add(BitmapFrame.Create(bitmap));
        using(var file=new FileStream(path,FileMode.CreateNew))image.Save(file);
    }
    public static void Test(Type dialog,string folder) {
        foreach(string test in new[]{"cancel","selected","all","manage","rebind"}) {
            bool migrating=test!="manage"&&test!="rebind";
            var make=dialog.GetMethod(migrating?"Migrations":"Manager",BindingFlags.Static|BindingFlags.NonPublic);
            Type row=make.GetParameters()[0].ParameterType.GetElementType();
            Array items=Array.CreateInstance(row,3);
            for(int i=0;i<3;i++){
                object item=FormatterServices.GetUninitializedObject(row);
                Set(item,"Key",new[]{"Desktop-LeafVein","Programs-ChatGPT","Desktop-Codex"}[i]);
                Set(item,"Link",new[]{@"C:\Desktop\ChatGPT · 叶脉.lnk",@"C:\Programs\ChatGPT.lnk",@"C:\Desktop\Codex.lnk"}[i]);
                if(migrating){
                    Set(item,"Version","0.4.4");
                    Set(item,"Previous",@"D:\叶脉\LeafVein-0.4.4-Voice-win-x64");
                    Set(item,"Destination",@"D:\叶脉\LeafVein-0.5.0-Voice-win-x64\LeafVein.exe");
                }else{
                    Set(item,"Action",new[]{"Create","Blocked","Rebind"}[i]);
                    Set(item,"Detail",i==1?"这个入口有过修改，已保留原样。":"");
                    Set(item,"Target",i==2?@"D:\已核对的商店版本\app\ChatGPT.exe":@"D:\叶脉\LeafVein.exe");
                }
                items.SetValue(item,i);
            }
            string appFolder=Path.Combine(folder,"同版 & [启动目录]","LeafVein-0.5.0-win-x64");
            var window=(Window)make.Invoke(null,migrating ? new object[]{items,test=="all"} :
                new object[]{items,test=="rebind",appFolder});
            if(test=="cancel"||test=="rebind")window.Width=440;
            window.MaxHeight=676;
            Exception failure=null;
            window.ContentRendered+=(s,e)=>{
                try{
                    var ok=(Button)window.FindName("Primary");
                    var cancel=(Button)window.FindName("Secondary");
                    Check(cancel.IsCancel&&!ok.IsEnabled,"no implicit change");
                    if(!migrating) {
                        var folderBox=Find<TextBox>(window).Single(box=>box.Text==appFolder);
                        Check(folderBox.IsReadOnly && folderBox.IsVisible &&
                            Find<TextBlock>(window).Any(t=>t.Text.Contains("Settings.cmd")),"real settings folder");
                        var click=new System.Windows.Input.MouseButtonEventArgs(System.Windows.Input.Mouse.PrimaryDevice,
                            Environment.TickCount,System.Windows.Input.MouseButton.Left);
                        click.RoutedEvent=UIElement.PreviewMouseLeftButtonDownEvent;
                        folderBox.RaiseEvent(click);
                        Check(folderBox.SelectedText==appFolder && !ok.IsEnabled,"select path without choosing a shortcut");
                    }
                    var boxes=Find<CheckBox>(window).ToArray();
                    if(migrating){
                        Check(boxes.Length==3&&boxes.All(x=>x.IsChecked==false),"empty selection");
                        boxes[0].IsChecked=true;
                        if(test=="all")foreach(var box in boxes)box.IsChecked=true;
                    }else{
                        var options=Find<RadioButton>(window).ToArray();
                        Check(options.Length==3&&!options[1].IsEnabled,"blocked");
                        if(test=="rebind"){
                            options[2].IsChecked=true;
                            Check(!ok.IsEnabled&&boxes.Length==1,"replacement requires confirmation");
                            boxes[0].IsChecked=true;
                            options[0].IsChecked=true;
                            Check(!boxes[0].IsEnabled&&boxes[0].IsChecked==false,"consent expires");
                            options[2].IsChecked=true;
                            boxes[0].IsChecked=true;
                            boxes[0].BringIntoView();
                        }else options[0].IsChecked=true;
                    }
                    Check(ok.IsEnabled,"selected");
                    Save(window,Path.Combine(folder,test+".png"));
                    var button=test=="cancel"?cancel:ok;
                    if(test=="cancel")window.DialogResult=false;
                    else button.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
                }catch(Exception ex){failure=ex;window.Close();}
            };
            bool submitted=window.ShowDialog()==true;
            if(failure!=null)throw failure;
            Check(submitted==(test!="cancel"),test);
            if(!submitted)Check(window.Tag==null,"cancelled");
            else if(migrating){
                var result=(Array)window.Tag;
                Check(result.Length==(test=="all"?3:1)&&object.ReferenceEquals(result.GetValue(0),items.GetValue(0)),"correct subset");
            }else Check(object.ReferenceEquals(window.Tag,items.GetValue(test=="manage"?0:2)),"correct row");
            Console.WriteLine("PASS shortcut dialog "+test);
        }
    }
}
'@ -ReferencedAssemblies @('System','System.Core','System.Xaml',[Windows.Window].Assembly.Location,[Windows.Media.Visual].Assembly.Location,[Windows.Threading.Dispatcher].Assembly.Location)
[LinkViewProof]::Test($dialog,$Proof)
