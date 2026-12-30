using System;
using System.Collections.Generic;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Input;

namespace LeafVein {
    // Shared by the normal PowerShell entry and the script-restricted EXE.
    // No profile is open yet. Record only controls the user actually chose.
    public sealed class FirstRun {
#if TRILINGUAL
        static readonly bool Trilingual = true;
#else
        static readonly bool Trilingual = false;
#endif
#if JAPANESE
        static readonly bool Japanese = true;
#else
        static readonly bool Japanese = false;
#endif
#if CINEMA
        static readonly bool Cinema = true;
#else
        static readonly bool Cinema = false;
#endif
        readonly Window window;
        readonly StackPanel page = new StackPanel { Visibility = Visibility.Collapsed };
        readonly Dictionary<string,object> changes = new Dictionary<string,object>();
        readonly TextBlock heading, section, hint;
        readonly Button primary, help, back;
        readonly StackPanel body;
        readonly string originalHeading, originalSection;
        readonly bool first, limited;
        readonly RadioButton initial;
        int tab = 22;
        double startHeight;

        public static void Attach(Window window, string action) {
            window.RegisterName("FirstRun", new FirstRun(window, action));
        }

        public bool OpenAfterSetup {
            get { return window.DialogResult == true && (limited || page.Visibility == Visibility.Visible); }
        }

        public string Selection {
            get {
                if (!OpenAfterSetup || changes.Count == 0) return null;
                // Keep the draft while navigating, but omit inactive controls on acceptance.
                var selected = new Dictionary<string,object>(changes);
                object value;
                if (selected.TryGetValue("mode",out value) && ("off".Equals(value) || "trace".Equals(value))) {
                    selected.Remove("sound");
                    selected.Remove("volume");
                }
                else if (selected.TryGetValue("sound",out value) && !(bool)value) selected.Remove("volume");
                if (selected.TryGetValue("rest",out value) && !(bool)value) selected.Remove("minutes");
                return new JavaScriptSerializer().Serialize(selected);
            }
        }

        FirstRun(Window form, string action) {
            window = form;
            first = action == "Open";
            limited = action == "Limited";
            if (limited) form.Width = 608;
            heading = (TextBlock)form.FindName("Heading");
            section = (TextBlock)form.FindName("Section");
            hint = (TextBlock)form.FindName("Footnote");
            primary = (Button)form.FindName("Primary");
            help = (Button)form.FindName("Help");
            body = (StackPanel)form.FindName("Body");
            ((StackPanel)body.Parent).Children.Add(page);
            form.RegisterName("Preferences", page);
            originalHeading = heading.Text;
            originalSection = first ? "首次设置   1 / 2" : section.Text;
            section.Text = originalSection;
            if (first) primary.Content = "下一步";
            else {
                var choose = new Button {
                    Content = limited ? "选择开屏与偏好…" : "设置开屏与偏好后打开…",
                    HorizontalAlignment = HorizontalAlignment.Left, TabIndex = 28,
                    Margin = new Thickness(0,12,0,0)
                };
                choose.Click += (s,e) => ShowPage(true);
                form.RegisterName("ChoosePreferences",choose);
                body.Children.Add(choose);
            }
            back = new Button {
                Content = "上一步", TabIndex = 70, HorizontalAlignment = HorizontalAlignment.Left,
                Visibility = Visibility.Collapsed, MinWidth = 0, Padding = new Thickness(9,5,9,5)
            };
            back.Click += (s,e) => ShowPage(false);
            ((Grid)form.FindName("FootInfo")).Children.Add(back);
            form.RegisterName("Back",back);
            primary.IsCancel = false;
            primary.IsDefault = true;
            primary.Click += (s,e) => {
                if (first && page.Visibility != Visibility.Visible) ShowPage(true);
                else form.DialogResult = true;
            };

            var note = new TextBlock {
                Text = "初始选项为新用户默认值。未改动的项目沿用已有偏好。" +
                    (Cinema ? "开屏声音和音量仅对短片生效。" : ""),
                TextWrapping = TextWrapping.Wrap, Margin = new Thickness(2,1,0,10)
            };
            note.SetResourceReference(FrameworkElement.StyleProperty,"MutedText");
            form.RegisterName("PreferenceHint",note);
            page.Children.Add(note);

            var film = Card();
            string defaultMode = Cinema && (Trilingual || Japanese) ? "short" : "trace";
            var modes = Cinema ? new [] { "off","关闭","trace","双环","short","6 秒","full","14 秒" }
                               : new [] { "off","关闭","trace","双环" };
            var opening = Choices(film,"开屏","mode",defaultMode,modes);
            initial = (RadioButton)form.FindName("mode_" + defaultMode);
            if (Cinema) Sound(film,opening);
            var general = Card();
            Choices(general,"外观","appearance","light","light","浅色","dark","深色","follow","跟随 Codex");
            Choices(general,"打开后","landing","resume","resume","保留上次页面","new","进入新聊天");
            if (Trilingual) Choices(general,"配音","voice","ja","zh","中配","ja","日配","en","英配");
            Toggle(general,"switchMotion","切换对话时显示动效",true);

            var alerts = Card();
            var row = new WrapPanel();
            alerts.Children.Add(row);
            var rest = Toggle(row,"rest",Trilingual || Japanese ? "定时提醒我休息（支持语音）" : "定时提醒我休息（字幕）",false);
            rest.Margin = new Thickness(0,0,18,0);
            Toggle(row,"timer","显示前台计时",false);
            var intervals = Choices(alerts,"间隔","minutes","50","30","30 分","45","45 分","50","50 分","60","60 分","90","90 分");
            intervals.Visibility = Visibility.Collapsed;
            rest.Checked += (s,e) => intervals.Visibility = Visibility.Visible;
            rest.Unchecked += (s,e) => intervals.Visibility = Visibility.Collapsed;
            if (Trilingual) Toggle(alerts,"task","任务完成或等待审批时提醒我（默认仅后台）",false);
        }

        void ShowPage(bool next) {
            var show = next ? Visibility.Visible : Visibility.Collapsed;
            var hide = next ? Visibility.Collapsed : Visibility.Visible;
            body.Visibility = hide;
            page.Visibility = back.Visibility = show;
            hint.Visibility = hide;
            if (first) help.Visibility = hide;
            section.Text = next && first ? "首次设置   2 / 2" : originalSection;
            heading.Text = next ? "开屏与偏好" : originalHeading;
            window.Title = "叶脉 · " + heading.Text;
            primary.Content = next || limited ? "确定并打开" : first ? "下一步" : "确定并保存";
            // The transparent WPF shell may keep its first native height even
            // after SizeToContent has arranged a larger footer. Constrain the
            // content row and leave space for the optional volume and interval.
            if (next) startHeight = window.ActualHeight;
            window.SizeToContent = SizeToContent.Manual;
            double height = Math.Min(window.MaxHeight, next ? (Trilingual ? 650 : 582) : startHeight);
            double newTop = window.Top + (window.ActualHeight - height) / 2;
            var area = System.Windows.Forms.Screen.FromHandle(new System.Windows.Interop.WindowInteropHelper(window).Handle).WorkingArea;
            var scale = PresentationSource.FromVisual(window).CompositionTarget.TransformFromDevice;
            window.Top = Math.Max(area.Top * scale.M22, Math.Min(newTop, area.Bottom * scale.M22 - height));
            window.Height = height;
            window.UpdateLayout();
            var focus = next ? (Control)initial : first ?
                (Control)window.FindName(((RadioButton)window.FindName("Isolated")).IsChecked == true ? "Isolated" : "Workspace") :
                (Control)window.FindName("ChoosePreferences");
            if (next) {
                foreach (RadioButton item in ((Panel)initial.Parent).Children)
                    if (item.IsChecked == true) focus = item;
            }
            ((ScrollViewer)window.FindName("Scroller")).ScrollToTop();
            focus.Focus();
            focus.BringIntoView();
        }

        StackPanel Card() {
            var content = new StackPanel();
            var card = new Border { Child = content, Style = (Style)window.FindResource("CardStyle"),
                Margin = new Thickness(0,0,0,10), Padding = new Thickness(14,10,14,10) };
            page.Children.Add(card);
            return content;
        }

        CheckBox Toggle(Panel parent, string key, string label, bool on) {
            var check = new CheckBox { Content = label, TabIndex = tab++, IsChecked = on };
            window.RegisterName(key,check);
            parent.Children.Add(check);
            check.Checked += (s,e) => changes[key] = true;
            check.Unchecked += (s,e) => changes[key] = false;
            return check;
        }

        DockPanel Choices(StackPanel parent, string label, string key, string selected, params string[] items) {
            var row = new DockPanel { Margin = new Thickness(0,2,0,2) };
            var caption = new TextBlock { Text = label, Width = 62, VerticalAlignment = VerticalAlignment.Center,
                FontWeight = FontWeights.SemiBold, Margin = new Thickness(5,0,0,0) };
            row.Children.Add(caption);
            int count = items.Length / 2;
            var grid = new UniformGrid { Columns = count };
            row.Children.Add(grid);
            parent.Children.Add(row);
            row.SizeChanged += (s,e) => {
                bool narrow = row.ActualWidth < 438;
                DockPanel.SetDock(caption,narrow ? Dock.Top : Dock.Left);
                caption.HorizontalAlignment = HorizontalAlignment.Left;
                caption.Margin = new Thickness(5,0,0,narrow ? 3 : 0);
                grid.Columns = row.ActualWidth < 280 ? 1 : narrow && count == 4 ? 2 :
                    narrow && count == 5 ? 3 : narrow && count == 3 && row.ActualWidth < 335 ? 1 : count;
            };
            KeyboardNavigation.SetTabNavigation(grid,KeyboardNavigationMode.Once);
            grid.PreviewKeyDown += (s,e) => {
                int step = e.Key == Key.Right || e.Key == Key.Down ? 1 : e.Key == Key.Left || e.Key == Key.Up ? -1 : 0;
                int pos = grid.Children.IndexOf(Keyboard.FocusedElement as UIElement);
                if (step == 0 || pos < 0) return;
                var target = (RadioButton)grid.Children[(pos + count + step) % count];
                target.IsChecked = true;
                target.Focus();
                e.Handled = true;
            };
            int index = tab++;
            KeyboardNavigation.SetTabIndex(grid,index);
            for (int i = 0; i < items.Length; i += 2) {
                string value = items[i];
                var option = new RadioButton {
                    Content = items[i+1], IsChecked = selected == value, GroupName = key, TabIndex = index,
                    Padding = new Thickness(7,6,7,6), Margin = new Thickness(1,0,1,0)
                };
                window.RegisterName(key+"_"+value,option);
                AutomationProperties.SetName(option,label + " " + items[i+1]);
                RoutedEventHandler choose = (s,e) => changes[key] = key == "minutes" ? (object)Int32.Parse(value) : value;
                option.IsTabStop = option.IsChecked == true;
                option.Checked += (s,e) => { option.IsTabStop = true; choose(s,e); };
                option.Unchecked += (s,e) => option.IsTabStop = false;
                option.Click += choose;
                grid.Children.Add(option);
            }
            return row;
        }

        void Sound(StackPanel film, DockPanel opening) {
            var audio = new DockPanel { Margin = new Thickness(0,3,0,0) };
            film.Children.Add(audio);
            var sound = Toggle(audio,"sound","播放开屏声音",false);
            var percent = new TextBlock { Width = 49, VerticalAlignment = VerticalAlignment.Center, TextAlignment = TextAlignment.Right };
            percent.SetResourceReference(FrameworkElement.StyleProperty,"MutedText");
            DockPanel.SetDock(percent,Dock.Right);
            audio.Children.Add(percent);
            var volume = new Slider { Minimum = 1, Maximum = 100, TickFrequency = 1, LargeChange = 10, Value = 45,
                IsSnapToTickEnabled = true, IsMoveToPointEnabled = true, TabIndex = tab++,
                VerticalAlignment = VerticalAlignment.Center, Margin = new Thickness(14,0,0,0) };
            AutomationProperties.SetName(volume,"开屏音量");
            window.RegisterName("volume",volume);
            audio.Children.Add(volume);
            volume.ToolTip = "首次使用默认 45%。只调音量不会开启声音。";
            Action sync = () => {
                // On reopening, the selected profile may already use either film.
                bool inherited = !first && !changes.ContainsKey("mode");
                bool clip = inherited || ((RadioButton)window.FindName("mode_short")).IsChecked == true ||
                            ((RadioButton)window.FindName("mode_full")).IsChecked == true;
                bool muted = changes.ContainsKey("sound") && sound.IsChecked != true;
                audio.Visibility = clip ? Visibility.Visible : Visibility.Collapsed;
                volume.IsEnabled = clip && (sound.IsChecked == true || (!first && !muted));
                percent.Text = muted ? "静音" : changes.ContainsKey("volume") ?
                    ((int)volume.Value).ToString() + "%" : "沿用";
            };
            opening.AddHandler(ToggleButton.CheckedEvent,new RoutedEventHandler((s,e) => sync()));
            opening.AddHandler(ButtonBase.ClickEvent,new RoutedEventHandler((s,e) => sync()));
            sound.Checked += (s,e) => sync();
            sound.Unchecked += (s,e) => sync();
            volume.ValueChanged += (s,e) => {
                changes["volume"] = (int)volume.Value;
                sync();
            };
            sync();
        }
    }
}
