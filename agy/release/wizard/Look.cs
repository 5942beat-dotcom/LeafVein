using System;
using System.Collections.Generic;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Markup;
using System.Windows.Shapes;
using System.Windows.Documents;
using System.Windows.Input;

namespace MorningDew {
    internal static class Look {
        internal static readonly bool HC=SystemParameters.HighContrast;
        internal const string Ink="#23261F",Muted="#53584E",Green="#586B2C",Grey="#73776D",Rule="#C7C8BA",
            White="#FFFEFA",Orange="#F66C1B",Danger="#A84509",Soft="#F1F4E7",Mono="Consolas",UI="Microsoft YaHei UI";
        private static readonly Dictionary<string,SolidColorBrush> cache=new Dictionary<string,SolidColorBrush>();
        internal static SolidColorBrush B(string color) {
            if(HC) {
                if(color==White || color==Soft || color=="#F8F7F0")return SystemColors.WindowBrush;
                if(color==Orange || color==Danger || color==Green)return SystemColors.HotTrackBrush;
                return SystemColors.WindowTextBrush;
            }
            if(!cache.TryGetValue(color,out var brush)) {
                brush=new SolidColorBrush((Color)ColorConverter.ConvertFromString(color));
                brush.Freeze();cache.Add(color,brush);
            }
            return brush;
        }
        internal static TextBlock T(string s,double size=15,string color=Ink,bool bold=false,string font=UI) {
            return new TextBlock{Text=s,Foreground=B(color),FontSize=size,FontFamily=new FontFamily(font),
                FontWeight=bold?FontWeights.Bold:FontWeights.Normal,VerticalAlignment=VerticalAlignment.Center,
                TextWrapping=TextWrapping.Wrap,TextTrimming=TextTrimming.None};
        }
        internal static StackPanel Row()=>new StackPanel{Orientation=Orientation.Horizontal,VerticalAlignment=VerticalAlignment.Center};
        internal static TElement Gap<TElement>(this TElement e,double left=0,double top=0,double right=0,double bottom=0) where TElement:FrameworkElement {
            e.Margin=new Thickness(left,top,right,bottom);return e;
        }
        internal static void Put(this Panel c,UIElement e,int col=0,int row=0) {
            Grid.SetColumn(e,col);Grid.SetRow(e,row);c.Children.Add(e);
        }
        internal static Grid Cols(params double[] sizes) {
            var g=new Grid();
            foreach(double size in sizes)g.ColumnDefinitions.Add(new ColumnDefinition {
                Width=size<0?GridLength.Auto:size==0?new GridLength(1,GridUnitType.Star):new GridLength(size)});
            return g;
        }
        internal static Border Line(double width=Double.NaN,double height=1,string color=Rule) =>
            new Border{Background=B(color),Width=width,Height=height,VerticalAlignment=VerticalAlignment.Center};
        internal static Image Art(string file,double width,double height) {
            var img=new BitmapImage();
            using(var s=Payload.Embedded(file)) {
                img.BeginInit();img.CacheOption=BitmapCacheOption.OnLoad;img.StreamSource=s;img.EndInit();
            }
            img.Freeze();
            var element=new Image{Width=width,Height=height,Source=img,Stretch=Stretch.Uniform,IsHitTestVisible=false};
            RenderOptions.SetBitmapScalingMode(element,BitmapScalingMode.HighQuality);
            return element;
        }
        internal static Path Icon(string data,double w,double h,string color,double stroke=1.65) {
            return new Path{Data=Geometry.Parse(data),Stretch=Stretch.Fill,Width=w,Height=h,Stroke=B(color),
               StrokeThickness=stroke,StrokeLineJoin=PenLineJoin.Round,StrokeStartLineCap=PenLineCap.Round,
               StrokeEndLineCap=PenLineCap.Round,VerticalAlignment=VerticalAlignment.Center};
        }
        private const string Schema=@" xmlns='http://schemas.microsoft.com/winfx/2006/xaml/presentation' ";
        // Only constant templates from this assembly are parsed. All user-visible data is text.
        private static readonly ControlTemplate ButtonTemplate=(ControlTemplate)XamlReader.Parse(
            "<ControlTemplate"+Schema+@"TargetType='Button'>
              <Border Name='outer' BorderBrush='{TemplateBinding BorderBrush}' BorderThickness='{TemplateBinding BorderThickness}'
                CornerRadius='1.5' Background='{TemplateBinding Background}' Padding='{TemplateBinding Padding}'>
                <ContentPresenter HorizontalAlignment='Center' VerticalAlignment='Center'/>
              </Border>
              <ControlTemplate.Triggers>
                <Trigger Property='IsMouseOver' Value='True'><Setter TargetName='outer' Property='Opacity' Value='0.82'/></Trigger>
                <Trigger Property='IsPressed' Value='True'><Setter TargetName='outer' Property='Opacity' Value='0.66'/></Trigger>
                <Trigger Property='IsKeyboardFocused' Value='True'><Setter TargetName='outer' Property='BorderBrush' Value='#C45514'/></Trigger>
                <Trigger Property='IsEnabled' Value='False'><Setter TargetName='outer' Property='Opacity' Value='0.5'/></Trigger>
              </ControlTemplate.Triggers>
            </ControlTemplate>");
        internal static Button Btn(string label,bool primary=false,bool plain=false,bool arrow=false) {
            var c=new Button{Cursor=Cursors.Hand,Padding=plain?new Thickness(3,4,3,4):new Thickness(17,8,17,8),
                FontSize=plain?14:15,FontFamily=new FontFamily(UI),FontWeight=plain?FontWeights.Normal:FontWeights.Bold,
                MinHeight=plain?32:46,MinWidth=plain?0:primary?164:94,
                Background=primary?B(Ink):plain?Brushes.Transparent:B(White),Foreground=primary?B(White):B(plain?Muted:Ink),
                BorderBrush=primary?B(Ink):plain?Brushes.Transparent:B("#B6B9AB"),BorderThickness=new Thickness(1.4)};
            if(!HC)c.Template=ButtonTemplate;
            else {c.Background=SystemColors.ControlBrush;c.Foreground=SystemColors.ControlTextBrush;}
            var line=Row();
            line.Put(T(label,plain?14:15,primary?White:plain?Muted:Ink,!plain));
            if(arrow)line.Put(Icon("M1,9H19M12,2L19,9 12,16",18,14,"#FF984C",1.65).Gap(22));
            c.Content=HC?(object)label:line;
            AutomationProperties.SetName(c,label);
            return c;
        }
        internal static StackPanel Caps(string caption) {
            var caps=Row();
            for(int i=0;i<6;i++)caps.Put(Icon("M0 9L5 0",6.4,9.3,Orange,2.3));
            caps.Put(T(caption,13,Muted,true,Mono).Gap(11));
            return caps.Gap(0,0,0,10);
        }
        internal static Grid Note(string words,bool alert=false) {
            var g=Cols(-1,0);
            g.Put(Icon(alert?"M10 2 L19 19 H1 Z M10 8 V12 M10 15V16":"M10 1 L18 4 V9 Q18 16 10 20 Q2 16 2 9 V4 Z M6 10 L9 13 14 7",
                 17,18,alert?Danger:Muted,1.35).Gap(0,2,10));
            var msg=T(words,13.5,alert?Danger:Muted);
            msg.LineHeight=22;
            g.Put(msg,1);return g;
        }
        private static readonly ControlTemplate RadioTemplate=(ControlTemplate)XamlReader.Parse(
            "<ControlTemplate"+Schema+@"TargetType='RadioButton'>
              <Border Name='frame' BorderThickness='1' BorderBrush='#C7C8BF' Background='#A0FFFEFA'>
                <Grid>
                  <Border Name='pin' Background='Transparent' HorizontalAlignment='Left' Width='3'/>
                  <Grid Margin='19,0,0,0' HorizontalAlignment='Left' Width='20' Height='20'>
                    <Ellipse Name='ring' Stroke='#757673' StrokeThickness='1.2' Margin='0.8'/>
                    <Ellipse Name='dot' Fill='Transparent' Margin='4'/>
                  </Grid>
                  <ContentPresenter VerticalAlignment='Center' Margin='{TemplateBinding Padding}'/>
                </Grid>
              </Border>
              <ControlTemplate.Triggers>
                <Trigger Property='IsMouseOver' Value='True'><Setter TargetName='frame' Property='BorderBrush' Value='#737E64'/></Trigger>
                <Trigger Property='IsChecked' Value='True'>
                  <Setter TargetName='frame' Property='BorderBrush' Value='#606D3C'/>
                  <Setter TargetName='frame' Property='Background' Value='#F1F4E7'/>
                  <Setter TargetName='pin' Property='Background' Value='#5B6C2D'/>
                  <Setter TargetName='dot' Property='Fill' Value='#5B6C2D'/>
                  <Setter TargetName='ring' Property='Stroke' Value='#5B6C2D'/>
                </Trigger>
                <Trigger Property='IsKeyboardFocused' Value='True'><Setter TargetName='frame' Property='BorderBrush' Value='#B84B08'/></Trigger>
              </ControlTemplate.Triggers>
            </ControlTemplate>");
        internal static RadioButton EditionChoice(Edition ed,bool selected) {
            bool isVoice=ed==Edition.Voice;
            var title=isVoice?"三语版":"纯音效版";
            var feature=isVoice?"中 · 日 · 英":"无人声";
            var desc=isVoice?"可切换三种配音，首次默认日语，声音需手动开启。":"保留环境音、提示音和字幕，不安装角色配音。";
            var choice=new RadioButton{GroupName="edition",IsChecked=selected,MinHeight=92,Padding=new Thickness(54,14,18,14),Cursor=Cursors.Hand,HorizontalAlignment=HorizontalAlignment.Stretch};
            if(!HC)choice.Template=RadioTemplate;
            var g=Cols(0,-1);
            var rows=new StackPanel{VerticalAlignment=VerticalAlignment.Center};
            var caption=Row();
            caption.Put(T(title,21,Ink,true));
            caption.Put(Line(1,15,"#A6A992").Gap(15,0,13));
            caption.Put(T(feature,13,Green,true));
            rows.Put(caption);
            rows.Put(T(desc,14,Muted).Gap(0,6));
            g.Put(rows);
            var symbol=isVoice ? "M2 16V20M7 13V23M12 9V27M17 12V24M22 5V31M27 2V34M32 10V26M37 7V29M42 13V23M47 16V20":
                "M25 1C23 6 17 11 17 16a8 8 0 1 0 16 0c0-5-6-10-8-15zM21 16q0 4 4 4M13 22c-19 7 43 7 24 0M10 23c-24 13 54 13 30 0";
            g.Put(Icon(symbol,isVoice?47:41,33,Green,isVoice?2:1.6).Gap(10,0,3),1);
            choice.Content=g;
            AutomationProperties.SetName(choice,title+" "+feature);
            AutomationProperties.SetHelpText(choice,desc);
            return choice;
        }
        internal static Border Fact(string label,string value,bool caution=false) {
            var content=Cols(137,0);
            content.Put(T(label,14,Muted));
            var v=T(value,14.3,caution?Danger:Ink,true);
            v.LineHeight=21;
            content.Put(v,1);
            return new Border{BorderBrush=B(Rule),BorderThickness=new Thickness(0,0,0,1),Child=content,
                Padding=new Thickness(1,11,0,11)};
        }
        internal static Grid Steps(int current) {
            var grid=Cols(-1,0,-1,0,-1,0,-1,0,-1);
            var labels=new[]{"选择版本","环境检查","偏好设置","安装","开始使用"};
            for(int i=0;i<labels.Length;i++) {
                bool active=current==i;
                string color=active?Ink:i<current?Green:Grey;
                var row=Row();
                if(i<current)row.Put(Icon("M2 8L7 13L17 2",15,12,Green,2));
                else if(active) {
                    row.Put(new Border{Child=T("0"+(i+1),14,White,true,Mono),Background=B(Ink),BorderBrush=B(Orange),
                        BorderThickness=new Thickness(0,0,0,3),Padding=new Thickness(7,4,7,3)});
                } else row.Put(T("0"+(i+1),14,color,true,Mono));
                row.Put(T(labels[i],14,color,active).Gap(6));
                grid.Put(row,i*2);
                if(i>0)grid.Put(Line().Gap(7,0,7),i*2-1);
            }
            return grid;
        }
    }
}
