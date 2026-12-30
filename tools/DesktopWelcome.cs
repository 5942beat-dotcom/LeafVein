using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;

namespace LeafVein {
    public sealed class DesktopChoice {
        public string Mode { get; internal set; }
        public string Meter { get; internal set; }
        public bool Shortcut { get; internal set; }
        public bool OpenAfterSetup { get; internal set; }
        public string Preferences { get; internal set; }
    }

    public static class DesktopWelcome {
        [DllImport("user32.dll")]
        static extern bool IsWindowVisible(IntPtr hwnd);
        [DllImport("user32.dll")]
        static extern bool ShowWindow(IntPtr hwnd, int command);

        static TextBlock Text(string value, Thickness margin = default(Thickness), bool muted = false) {
            var label = new TextBlock { Text = value, Margin = margin, TextWrapping = TextWrapping.Wrap };
            if (muted) label.SetResourceReference(FrameworkElement.StyleProperty, "MutedText");
            return label;
        }

        // The launcher supplies the embedded shell, palette, monitor limits and title bar.
        static void ConfigureDialog(Window form, Control initial) {
            form.PreviewKeyDown += (s,e) => {
                if (e.Key == Key.Escape) {
                    e.Handled = true;
                    form.Close();
                } else if (!(Keyboard.FocusedElement is Slider) && (e.Key == Key.PageDown || e.Key == Key.PageUp)) {
                    var scroller = (ScrollViewer)form.FindName("Scroller");
                    if (e.Key == Key.PageDown) scroller.PageDown();
                    else scroller.PageUp();
                    e.Handled = true;
                }
            };
            var footer = (Border)form.FindName("Footer");
            var buttons = (FrameworkElement)((Panel)footer.Child).Children[0];
            form.SizeChanged += (s,e) => {
                bool narrow = form.ActualWidth < 440;
                DockPanel.SetDock(buttons, narrow ? Dock.Bottom : Dock.Right);
                buttons.HorizontalAlignment = narrow ? HorizontalAlignment.Right : HorizontalAlignment.Stretch;
                footer.Padding = narrow ? new Thickness(12,3,12,8) : new Thickness(25,13,23,13);
            };
            FocusManager.SetFocusedElement(form, initial);
            form.Loaded += (s,e) => {
                // A hidden PowerShell host can suppress the first native window.
                var handle = new WindowInteropHelper(form).Handle;
                if (!IsWindowVisible(handle)) ShowWindow(handle, 5);
                if (!IsWindowVisible(handle)) { form.Close(); return; }
                form.Activate();
                initial.Focus();
            };
        }

        static void AddMode(Window form, UniformGrid grid, TextBlock detail, string name, string caption, params string[] lines) {
            string description = String.Join(Environment.NewLine, lines);
            var option = new RadioButton {
                Content = caption, Margin = new Thickness(2,0,2,0), TabIndex = 10,
                GroupName = "LaunchMode", Tag = description
            };
            AutomationProperties.SetHelpText(option, description);
            option.Checked += (s,e) => detail.Text = description;
            form.RegisterName(name, option);
            grid.Children.Add(option);
        }

        static RadioButton AddModes(Window form, StackPanel body, string mode) {
            var content = new StackPanel();
            body.Children.Add(new Border { Style = (Style)form.FindResource("CardStyle"), Child = content });
            var grid = new UniformGrid { Columns = 2, Margin = new Thickness(-4,-4,-4,0) };
            KeyboardNavigation.SetTabNavigation(grid, KeyboardNavigationMode.Once);
            grid.SizeChanged += (s,e) => grid.Columns = grid.ActualWidth < 380 ? 1 : 2;
            grid.PreviewKeyDown += (s,e) => {
                int step = e.Key == Key.Right || e.Key == Key.Down ? 1 :
                    e.Key == Key.Left || e.Key == Key.Up ? -1 : 0;
                if (step == 0) return;
                int index = grid.Children.IndexOf(Keyboard.FocusedElement as UIElement);
                if (index < 0) return;
                int count = grid.Children.Count;
                var next = (RadioButton)grid.Children[(index + step + count) % count];
                e.Handled = true;
                next.IsChecked = true;
                next.Focus();
            };
            content.Children.Add(grid);
            var detail = Text("", new Thickness(2,10,2,0));
            detail.LineHeight = 23;
            form.RegisterName("ModeDetail", detail);
            content.Children.Add(detail);
            AddMode(form, grid, detail, "Workspace", "原版工作区（推荐）",
                "继续用你平时的 ChatGPT 账号和本机工作区。",
                "叶脉使用专用管道，不开放端口。",
                "如果 ChatGPT 正在运行，请先保存工作并从托盘退出。");
            AddMode(form, grid, detail, "Isolated", "独立窗口",
                "可能需要重新登录，原有本机工作区未必可用。",
                "叶脉会开放本机回环调试端口 127.0.0.1:9437。",
                "本机其他程序可能通过该端口读取或操作窗口。");
            var selected = (RadioButton)form.FindName(mode);
            selected.IsChecked = true;
            var safety = Text("两种方式都只适合在可信电脑上使用。", new Thickness(2,7,0,0), true);
            form.RegisterName("Safety", safety);
            content.Children.Add(safety);
            return selected;
        }

        static void AddOption(Window form, StackPanel body, string name, string caption, bool enabled) {
            var option = new CheckBox { TabIndex = 20, Content = caption, IsChecked = enabled };
            form.RegisterName(name, option);
            body.Children.Add(option);
        }

        static void AddTip(StackPanel guide, string title, string description) {
            var row = new DockPanel { Margin = new Thickness(0,3,0,3) };
            var caption = Text(title);
            caption.FontWeight = FontWeights.SemiBold;
            caption.Width = 49;
            row.Children.Add(caption);
            row.Children.Add(Text(description, muted: true));
            guide.Children.Add(row);
        }

        static void AddGuide(StackPanel body) {
            var tips = new StackPanel();
            var guide = new Border {
                BorderThickness = new Thickness(0,1,0,0), Margin = new Thickness(0,14,0,0),
                Padding = new Thickness(2,12,0,0), Child = tips
            };
            guide.SetResourceReference(Border.BorderBrushProperty, "Line");
            body.Children.Add(guide);
            AddTip(tips, "设置", "点击对话栏右下角的双环，打开叶脉设置。");
            AddTip(tips, "唤回", "再次双击原来的叶脉入口，找回窗口。");
            AddTip(tips, "退出", "保存工作后，任务栏右下角 → 右键 ChatGPT → 退出。");
        }

        internal static TextBox FolderAddress(Window form, string package) {
            var address = new TextBox {
                IsReadOnly = true, TextWrapping = TextWrapping.Wrap, Text = package, Padding = new Thickness(8),
                Background = (Brush)form.FindResource("Card"), Foreground = (Brush)form.FindResource("Ink"),
                BorderBrush = (Brush)form.FindResource("Line")
            };
            address.CaretBrush = address.Foreground;
            address.GotKeyboardFocus += (s,e) => address.SelectAll();
            address.PreviewMouseLeftButtonDown += (s,e) => {
                if (address.IsKeyboardFocusWithin) return;
                e.Handled = true;
                address.Focus();
                address.SelectAll();
            };
            AutomationProperties.SetName(address, "叶脉文件夹地址");
            return address;
        }

        static Window CreateHelp(Window owner, bool dark, string package) {
            var form = Launcher.NewWindow("更改启动方式", false, dark);
            form.Owner = owner;
            form.ShowInTaskbar = false;
            form.WindowStartupLocation = WindowStartupLocation.CenterOwner;
            // Restore owner positioning after the launcher's monitor initialization.
            form.SourceInitialized += (s,e) => form.WindowStartupLocation = WindowStartupLocation.CenterOwner;
            ((TextBlock)form.FindName("Section")).Text = "提示";
            var accept = (Button)form.FindName("Primary");
            accept.IsCancel = false;
            accept.Click += (s,e) => form.DialogResult = true;
            var body = (StackPanel)form.FindName("Body");
            var instructions = Text(String.Join(Environment.NewLine, new[] {
                "1. 把下方文件夹地址复制到文件资源管理器的地址栏，按 Enter。",
                "2. 保存工作，等任务结束。在任务栏右下角右键 ChatGPT，选「退出」。图标可能在 ∧ 里。",
                "3. 双击文件夹里的 Settings.cmd，选好后点「确定并保存」。下次打开叶脉时生效。"
            }));
            instructions.LineHeight = 23;
            body.Children.Add(new Border { Style = (Style)form.FindResource("CardStyle"), Child = instructions });
            body.Children.Add(Text("这份叶脉所在的文件夹", new Thickness(0,14,0,6)));
            body.Children.Add(FolderAddress(form, package));
            body.Children.Add(Text("EXE 会自动解压。以后也能在双环菜单的「启动快捷方式」里查看地址。", new Thickness(0,9,0,0), true));
            if (File.Exists(Path.Combine(package, "engine", "Native.ps1")))
                body.Children.Add(Text("日常版原桌面入口固定使用原版工作区。这里更改的是 Start.cmd 的启动方式。", new Thickness(0,8,0,0), true));
            ConfigureDialog(form, accept);
            return form;
        }

        public static Window Create(string action, bool meter, string mode, bool dark, string package) {
            if (action != "Open" && action != "Settings") throw new ArgumentException("无效的启动操作。", "action");
            if (mode != "Workspace" && mode != "Isolated") throw new ArgumentException("请选择一种启动方式。", "mode");
            if (action == "Open" && String.IsNullOrWhiteSpace(package)) throw new ArgumentException("缺少叶脉程序目录。", "package");
            bool settings = action == "Settings";
            var form = Launcher.NewWindow("选择 ChatGPT 启动方式", false, dark);
            form.Width = 608;
            ((TextBlock)form.FindName("Section")).Text = settings ? "启动设置" : "欢迎使用叶脉";
            ((Button)form.FindName("Primary")).Content = settings ? "确定并保存" : "确定并打开";
            var cancel = (Button)form.FindName("Secondary");
            cancel.Content = "取消";
            cancel.Visibility = Visibility.Visible;
            cancel.IsCancel = true;
            var body = (StackPanel)form.FindName("Body");
            var selected = AddModes(form, body, mode);
            var optional = Text("可选项", new Thickness(2,17,0,5));
            optional.FontWeight = FontWeights.SemiBold;
            body.Children.Add(optional);
            AddOption(form, body, "Meter", "允许叶脉查询本机 Codex CLI 账号的剩余额度，在左侧显示", meter);
            var help = (Button)form.FindName("Help");
            if (settings) {
                help.Visibility = Visibility.Collapsed;
                ((TextBlock)form.FindName("Footnote")).Text = "保存后，下次启动叶脉时生效。";
            } else {
                AddOption(form, body, "Shortcut", "在桌面新建「ChatGPT · 叶脉」快捷方式", false);
                AddGuide(body);
                help.Visibility = Visibility.Visible;
                help.Click += (s,e) => CreateHelp(form, dark, package).ShowDialog();
            }
            // FirstRun owns the primary button, both pages and the uncommitted draft.
            FirstRun.Attach(form, action);
            ConfigureDialog(form, selected);
            return form;
        }

        public static DesktopChoice Read(Window form) {
            if (form == null) throw new ArgumentNullException("form");
            if (form.DialogResult != true) return null;
            bool workspace = ((RadioButton)form.FindName("Workspace")).IsChecked == true;
            bool isolated = ((RadioButton)form.FindName("Isolated")).IsChecked == true;
            if (workspace == isolated) throw new InvalidOperationException("请选择一种启动方式。");
            var shortcut = (CheckBox)form.FindName("Shortcut");
            var firstRun = (FirstRun)form.FindName("FirstRun");
            return new DesktopChoice {
                Mode = workspace ? "Workspace" : "Isolated",
                Meter = ((CheckBox)form.FindName("Meter")).IsChecked == true ? "On" : "Off",
                Shortcut = shortcut != null && shortcut.IsChecked == true,
                OpenAfterSetup = firstRun.OpenAfterSetup,
                Preferences = firstRun.Selection
            };
        }
    }
}
