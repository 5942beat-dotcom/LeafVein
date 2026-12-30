using System;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Threading;

namespace LeafVein {
    internal static class UpdatePrompt {
        static readonly string[] Units = { "B", "KiB", "MiB", "GiB", "TiB", "PiB", "EiB" };

        static string FormatBytes(long bytes) {
            double value = bytes;
            int unit = 0;
            while (value >= 1024 && unit < Units.Length - 1) {
                value /= 1024;
                unit++;
            }
            return value.ToString("0.##") + " " + Units[unit];
        }

        static TextBlock Paragraph(string text) {
            return new TextBlock { Text = text, TextWrapping = TextWrapping.Wrap, LineHeight = 23 };
        }

        static Button Configure(Window window, string action, bool acceptByDefault) {
            ((TextBlock)window.FindName("Section")).Text = "版本更新";
            ((TextBlock)window.FindName("Heading")).TextWrapping = TextWrapping.Wrap;
            ((UIElement)window.FindName("Help")).Visibility = Visibility.Collapsed;
            var note = (TextBlock)window.FindName("Footnote");
            note.TextWrapping = TextWrapping.Wrap;
            note.Text = "";

            var primary = (Button)window.FindName("Primary");
            primary.IsCancel = false;
            primary.IsDefault = acceptByDefault;
            if (action != null) {
                primary.Content = action;
                primary.Click += (s,e) => window.DialogResult = true;
            }
            var cancel = (Button)window.FindName("Secondary");
            cancel.Content = "取消";
            cancel.Visibility = Visibility.Visible;
            cancel.IsCancel = true;
            cancel.IsDefault = !acceptByDefault;
            cancel.Click += (s,e) => window.Close();
            var initial = acceptByDefault ? primary : cancel;
            FocusManager.SetFocusedElement(window, initial);
            window.Loaded += (s,e) => initial.Focus();

            var scroller = (ScrollViewer)window.FindName("Scroller");
            scroller.HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled;
            scroller.VerticalScrollBarVisibility = ScrollBarVisibility.Auto;
            scroller.MaxHeight = 420;
            window.PreviewKeyDown += (s,e) => {
                if (e.Key == Key.Escape) {
                    e.Handled = true;
                    window.Close();
                    return;
                }
                if (Keyboard.Modifiers != ModifierKeys.None) return;
                if (e.Key == Key.PageDown) scroller.PageDown();
                else if (e.Key == Key.PageUp) scroller.PageUp();
                else if (e.Key == Key.Home && !(e.Source is TextBox)) scroller.ScrollToTop();
                else if (e.Key == Key.End && !(e.Source is TextBox)) scroller.ScrollToBottom();
                else return;
                e.Handled = true;
            };

            // Keep the actions outside the scrolling body on compact screens.
            var footer = (Border)window.FindName("Footer");
            var buttons = (FrameworkElement)((Panel)footer.Child).Children[0];
            window.SizeChanged += (s,e) => {
                bool narrow = window.ActualWidth < 480;
                DockPanel.SetDock(buttons, narrow ? Dock.Bottom : Dock.Right);
                buttons.HorizontalAlignment = narrow ? HorizontalAlignment.Right : HorizontalAlignment.Stretch;
                footer.Padding = narrow ? new Thickness(12,3,12,8) : new Thickness(25,13,23,13);
            };
            return cancel;
        }

        internal static bool ConfirmRestart(Window owner) {
            var window = Launcher.Notice("重启前请先保存工作",
                "请等正在运行的任务结束，保存所有工作。\n\n" +
                "在任务栏右下角的系统托盘中右键 ChatGPT，选择「退出」。点击窗口的 × 可能只会收起窗口。\n\n" +
                "叶脉不会强制关闭 ChatGPT。确认已正常退出后，再继续重启。", false);
            if (owner!=null) {
                window.Owner = owner;
                window.ShowInTaskbar = false;
                window.SourceInitialized += (s,e) => window.WindowStartupLocation = WindowStartupLocation.CenterOwner;
            }
            Configure(window, "已退出，立即重启", false);
            ((TextBlock)window.FindName("Section")).Text = "重启确认";
            return window.ShowDialog() == true;
        }

        internal static string Options(string heading,string description,string primary,string alternate) {
            var window=Launcher.Notice(heading,description,false);
            window.Width=608;
            Configure(window,primary,false);
            ((UIElement)window.FindName("Footnote")).Visibility=Visibility.Collapsed;
            bool other=false;
            var button=new Button {
                Content=alternate,TabIndex=70,MinWidth=0,
                HorizontalAlignment=HorizontalAlignment.Left,Padding=new Thickness(9,5,9,5)
            };
            ((Grid)window.FindName("FootInfo")).Children.Add(button);
            button.Click+=(s,e)=>{other=true; window.DialogResult=true;};
            if (window.ShowDialog()!=true) return "cancel";
            return other?"alternate":"primary";
        }

        internal static string Offer(string current, string next, string edition, string format, string changes, long bytes) {
            var window = Launcher.NewWindow("发现新版本", false, false);
            window.Width = 608;
            Configure(window, "下次启动生效", true);
            var body = (StackPanel)window.FindName("Body");
            var version = Paragraph("当前版本  " + current + "    →    新版本  " + next);
            version.FontSize = 17;
            version.FontWeight = FontWeights.SemiBold;
            body.Children.Add(version);

            string label = edition == "voice" ? "三语版" : edition == "effects" ? "纯音效版" : edition;
            string size = bytes > 0 ? "下载大小 " + FormatBytes(bytes) : "下载大小未知";
            var package = Paragraph(label + "  ·  " + format.ToUpperInvariant() + "  ·  " + size);
            package.SetResourceReference(FrameworkElement.StyleProperty, "MutedText");
            package.Margin = new Thickness(0,5,0,13);
            body.Children.Add(package);

            var details = new StackPanel();
            var title = Paragraph("更新内容");
            title.FontWeight = FontWeights.SemiBold;
            details.Children.Add(title);
            // Signed release notes are displayed as literal text, including line breaks.
            var notes = Paragraph(String.IsNullOrWhiteSpace(changes) ? "此版本未列出具体变化。" : changes);
            notes.Margin = new Thickness(0,6,0,0);
            window.RegisterName("Changes", notes);
            details.Children.Add(notes);
            body.Children.Add(new Border { Style = (Style)window.FindResource("CardStyle"), Child = details });

            var hint = Paragraph("下载后可继续当前工作，下次启动叶脉时使用新版。立即重启前请先保存工作。");
            hint.Margin = new Thickness(0,12,0,0);
            body.Children.Add(hint);

            ((UIElement)window.FindName("Footnote")).Visibility = Visibility.Collapsed;
            var restart = new Button {
                Content = "立即重启…", TabIndex = 70, MinWidth = 0,
                HorizontalAlignment = HorizontalAlignment.Left, Padding = new Thickness(9,5,9,5)
            };
            AutomationProperties.SetHelpText(restart, "先保存工作并从系统托盘正常退出 ChatGPT，再确认重启。");
            window.RegisterName("Restart", restart);
            ((Grid)window.FindName("FootInfo")).Children.Add(restart);
            bool confirmed = false;
            restart.Click += (s,e) => {
                confirmed = ConfirmRestart(window);
                window.DialogResult = confirmed;
            };
            if (window.ShowDialog() != true) return "cancel";
            return confirmed ? "restart" : "next";
        }

        static void ShowBytes(ProgressBar bar, TextBlock status, long count, long total) {
            count = Math.Max(0L, count);
            if (total > 0) {
                double percent = Math.Min(100.0, count * 100.0 / total);
                bar.Value = percent;
                status.Text = FormatBytes(count) + " / " + FormatBytes(total) + "    " + Math.Floor(percent) + "%";
            } else {
                status.Text = "已处理 " + FormatBytes(count) + "  ·  总大小未知";
            }
        }

        internal static bool Progress(string heading, Action<CancellationToken,Action<long>> work, long total) {
            if (work == null) throw new ArgumentNullException("work");
            var window = Launcher.NewWindow(heading, true, false);
            var cancel = Configure(window, null, false);
            var body = (StackPanel)window.FindName("Body");
            var bar = new ProgressBar {
                Height = 8, Minimum = 0, Maximum = 100, BorderThickness = new Thickness(0),
                Margin = new Thickness(0,0,0,12),
                IsIndeterminate = total <= 0 && SystemParameters.ClientAreaAnimation
            };
            bar.SetResourceReference(Control.ForegroundProperty, "Accent");
            bar.SetResourceReference(Control.BackgroundProperty, SystemParameters.HighContrast ? "Paper" : "Line");
            if (total <= 0 && !bar.IsIndeterminate) bar.Visibility = Visibility.Collapsed;
            AutomationProperties.SetName(bar, heading);
            window.RegisterName("Progress", bar);
            body.Children.Add(bar);
            var status = Paragraph("");
            window.RegisterName("ProgressText", status);
            body.Children.Add(status);
            ShowBytes(bar, status, 0, total);
            var note = (TextBlock)window.FindName("Footnote");
            note.Text = "按 Esc 可取消。";
            AutomationProperties.SetLiveSetting(note, AutomationLiveSetting.Polite);

            using (var source = new CancellationTokenSource()) {
                var token = source.Token;
                long reported = 0;
                long displayed = 0;
                bool finished = false;
                Task stopping = null;
                var timer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(100) };

                // Esc, the title bar and the button all request cooperative cancellation.
                // Cancellation callbacks can block, so run them off the dispatcher too.
                window.Closing += (s,e) => {
                    if (finished) return;
                    e.Cancel = true;
                    if (stopping != null) return;
                    stopping = Task.Run(() => source.Cancel());
                    cancel.IsEnabled = false;
                    ((Button)window.FindName("CloseButton")).IsEnabled = false;
                    bar.IsIndeterminate = false;
                    note.Text = "正在取消，请稍候…";
                };

                var worker = Task.Run(() => {
                    try {
                        token.ThrowIfCancellationRequested();
                        work(token, count => Interlocked.Exchange(ref reported, count));
                    } catch (OperationCanceledException error) {
                        if (!token.IsCancellationRequested ||
                            (error.CancellationToken.CanBeCanceled && error.CancellationToken != token)) throw;
                    }
                });
                try {
                    // Sample the cumulative count without queueing one UI event per block.
                    timer.Tick += (s,e) => {
                        long count = Interlocked.Read(ref reported);
                        if (stopping == null && count != displayed) {
                            displayed = count;
                            ShowBytes(bar, status, count, total);
                        }
                        if (!worker.IsCompleted || (stopping != null && !stopping.IsCompleted)) return;
                        timer.Stop();
                        finished = true;
                        window.Close();
                    };
                    timer.Start();
                    window.ShowDialog();
                } finally {
                    timer.Stop();
                    // An interrupted modal loop must not release the caller's resources
                    // while the worker or its cancellation callbacks are still running.
                    try {
                        if (stopping != null) stopping.GetAwaiter().GetResult();
                        else if (!worker.IsCompleted) source.Cancel();
                    } finally {
                        worker.GetAwaiter().GetResult();
                    }
                }
                return finished && stopping == null;
            }
        }
    }
}
