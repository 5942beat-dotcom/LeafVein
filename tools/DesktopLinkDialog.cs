using System;
using System.Collections.Generic;
using System.Linq;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Input;

namespace LeafVein {
    internal static class DesktopLinkDialog {
        static TextBlock Text(string value, bool muted = false) {
            var label = new TextBlock {
                Text = value, TextWrapping = TextWrapping.Wrap,
                Margin = new Thickness(2,4,2,0)
            };
            if (muted) label.SetResourceReference(FrameworkElement.StyleProperty, "MutedText");
            return label;
        }

        static string Location(string key) {
            switch (key) {
                case "Desktop-ChatGPT": return "桌面 / ChatGPT";
                case "Desktop-Codex": return "桌面 / Codex";
                case "Programs-ChatGPT": return "开始菜单 / ChatGPT";
                case "Programs-Codex": return "开始菜单 / Codex";
                case "Desktop-LeafVein": return "桌面 / ChatGPT · 叶脉";
                default: return key;
            }
        }

        static Window Dialog(string heading, string instruction, bool dark) {
            var form = Launcher.NewWindow(heading, false, dark);
            form.Width = 608;
            ((TextBlock)form.FindName("Section")).Text = "快捷方式";
            var body = (StackPanel)form.FindName("Body");
            var intro = Text(instruction, true);
            intro.Margin = new Thickness(2,0,2,12);
            body.Children.Add(intro);

            var primary = (Button)form.FindName("Primary");
            primary.IsCancel = false;
            primary.IsDefault = false;
            primary.IsEnabled = false;
            var cancel = (Button)form.FindName("Secondary");
            cancel.Content = "取消";
            cancel.Visibility = Visibility.Visible;
            cancel.IsCancel = true;
            FocusManager.SetFocusedElement(form, cancel);
            form.Loaded += (s,e) => cancel.Focus();

            var scroller = (ScrollViewer)form.FindName("Scroller");
            scroller.HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled;
            scroller.VerticalScrollBarVisibility = ScrollBarVisibility.Auto;
            form.PreviewKeyDown += (s,e) => {
                if (e.Key == Key.Escape) {
                    e.Handled = true;
                    form.Close();
                } else if (e.Key == Key.PageUp || e.Key == Key.PageDown) {
                    if (e.Key == Key.PageUp) scroller.PageUp();
                    else scroller.PageDown();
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
            return form;
        }

        static StackPanel AddEntry(Window form, ToggleButton option, string paths, string detail) {
            var content = new StackPanel();
            var card = new Border {
                Style = (Style)form.FindResource("CardStyle"), Child = content,
                Padding = new Thickness(12,9,12,12), Margin = new Thickness(0,0,0,10)
            };
            ((StackPanel)form.FindName("Body")).Children.Add(card);
            content.Children.Add(option);
            content.Children.Add(Text(paths, true));
            if (!String.IsNullOrWhiteSpace(detail)) content.Children.Add(Text(detail));
            AutomationProperties.SetName(option, (string)option.Content);
            AutomationProperties.SetHelpText(option, String.IsNullOrWhiteSpace(detail) ? paths :
                paths + Environment.NewLine + detail);
            return content;
        }

        internal static Window Migrations(DesktopShortcut.Candidate[] rows, bool dark) {
            if (rows == null) throw new ArgumentNullException("rows");
            var form = Dialog("迁移旧版入口", rows.Length == 0 ? "没有可迁移的旧版入口。" :
                "勾选要迁移的快捷方式。确认后会备份旧入口和管理记录，将所选入口改为打开当前版本。未勾选的入口保持原样。", dark);
            var primary = (Button)form.FindName("Primary");
            var note = (TextBlock)form.FindName("Footnote");
            primary.Content = "确认迁移";
            var checks = new List<CheckBox>();
            Action refresh = () => {
                int count = checks.Count(c => c.IsChecked == true);
                note.Text = "已选 " + count + " / " + checks.Count + " 项";
                primary.IsEnabled = count > 0;
            };
            foreach (var row in rows) {
                var check = new CheckBox {
                    Content = Location(row.Key), Tag = row, IsChecked = false, TabIndex = 10
                };
                string version = String.IsNullOrWhiteSpace(row.Version) ? "未知" : row.Version;
                string paths = String.Join(Environment.NewLine, new[] {
                    "快捷方式　" + row.Link,
                    "原版本　" + version,
                    "原目录　" + row.Previous,
                    "新目标　" + row.Destination
                });
                AddEntry(form, check, paths, null);
                checks.Add(check);
                check.Checked += (s,e) => refresh();
                check.Unchecked += (s,e) => refresh();
            }
            refresh();
            primary.Click += (s,e) => {
                var selected = checks.Where(c => c.IsChecked == true)
                    .Select(c => (DesktopShortcut.Candidate)c.Tag).ToArray();
                if (selected.Length == 0) return;
                form.Tag = selected;
                form.DialogResult = true;
            };
            return form;
        }

        static string Describe(string action, out string effect) {
            switch (action) {
                case "Create":
                    effect = "新建独立的叶脉桌面入口，保留原来的快捷方式。";
                    return "新建";
                case "Remove":
                    effect = "只移除叶脉创建的这个快捷方式，保留应用和个人设置。";
                    return "移除";
                case "Replace":
                    effect = "先备份原快捷方式，再替换为叶脉入口。以后可在这里还原，还原前请保留叶脉目录。";
                    return "替换";
                case "Restore":
                    effect = "用原备份还原这个快捷方式，结束当前叶脉目录对该入口的管理。";
                    return "还原";
                case "Rebind":
                    effect = "备份直连的旧版 ChatGPT.exe 已失效，无法原样还原。重建后将直接打开已核实的当前商店版 ChatGPT，保留原备份并结束叶脉对该入口的管理。";
                    return "重建";
                case "Blocked":
                default:
                    effect = "";
                    return null;
            }
        }

        static void EnableArrows(Panel body, List<RadioButton> options) {
            body.PreviewKeyDown += (s,e) => {
                int step = e.Key == Key.Right || e.Key == Key.Down ? 1 :
                    e.Key == Key.Left || e.Key == Key.Up ? -1 : 0;
                if (step == 0) return;
                int index = options.IndexOf(Keyboard.FocusedElement as RadioButton);
                if (index < 0) return;
                var next = options[(index + step + options.Count) % options.Count];
                e.Handled = true;
                next.IsChecked = true;
                next.Focus();
                next.BringIntoView();
            };
        }

        internal static Window Manager(DesktopShortcut.Choice[] rows, bool dark, string package) {
            if (rows == null) throw new ArgumentNullException("rows");
            var form = Dialog("管理启动入口",
                "选择一个入口，核对位置和目标后再确认。其他入口、任务栏和登录启动项保持原样。", dark);
            var primary = (Button)form.FindName("Primary");
            var note = (TextBlock)form.FindName("Footnote");
            // The chosen shortcut may still point at another installation.
            // Show the folder verified by this launcher, also for an empty list.
            var body = (StackPanel)form.FindName("Body");
            body.Children.Add(Text("更改启动方式前，请先退出 ChatGPT，再到下方文件夹打开 Settings.cmd。"));
            var address = DesktopWelcome.FolderAddress(form, package);
            address.TabIndex = 5;
            address.Margin = new Thickness(2,5,2,14);
            body.Children.Add(address);
            primary.Content = "确认操作";
            var options = new List<RadioButton>();
            var approvals = new Dictionary<RadioButton,CheckBox>();

            // Only actionable rows enter this list. Rebuilding requires fresh consent
            // for the exact client shown alongside the selected shortcut.
            Func<DesktopShortcut.Choice> selection = () => {
                var selected = options.Find(b => b.IsChecked == true && b.IsEnabled);
                if (selected == null) return null;
                var row = (DesktopShortcut.Choice)selected.Tag;
                if (row.Action == "Rebind" && approvals[selected].IsChecked != true) return null;
                return row;
            };
            RoutedEventHandler refresh = (s,e) => primary.IsEnabled = selection() != null;

            foreach (var row in rows) {
                string effect;
                string verb = Describe(row.Action, out effect);
                bool rebuild = row.Action == "Rebind";
                bool enabled = verb != null && (!rebuild || !String.IsNullOrWhiteSpace(row.Target));
                string caption = Location(row.Key);
                var option = new RadioButton {
                    Content = caption + "  ·  " + (verb ?? "受保护"), Tag = row,
                    GroupName = "DesktopLink", IsChecked = false, IsEnabled = enabled,
                    TabIndex = 10, IsTabStop = enabled && options.Count == 0
                };
                string link = String.IsNullOrWhiteSpace(row.Link) ? "无法确认位置" : row.Link;
                string target = String.IsNullOrWhiteSpace(row.Target) ?
                    (row.Action == "Remove" ? "移除后不再保留此入口" : "无法确认目标") : row.Target;
                string paths = "快捷方式　" + link + Environment.NewLine +
                    (rebuild ? "已核实的当前程序　" : "目标　") + target;
                string detail = String.IsNullOrWhiteSpace(row.Detail) ? effect :
                    String.IsNullOrEmpty(effect) ? row.Detail : effect + Environment.NewLine + row.Detail;
                if (!enabled && String.IsNullOrWhiteSpace(detail)) detail = "此入口不可操作，保持原样。";
                var card = AddEntry(form, option, paths, detail);
                if (!enabled) continue;
                options.Add(option);

                if (rebuild) {
                    var approval = new CheckBox {
                        Content = "我确认改用上面的程序重建此入口", IsChecked = false,
                        IsEnabled = false, TabIndex = 20, Margin = new Thickness(0,7,0,0)
                    };
                    AutomationProperties.SetHelpText(approval, caption + Environment.NewLine + paths);
                    approvals.Add(option, approval);
                    card.Children.Add(approval);
                    option.Checked += (s,e) => approval.IsEnabled = true;
                    option.Unchecked += (s,e) => {
                        approval.IsEnabled = false;
                        approval.IsChecked = false;
                    };
                    approval.Checked += refresh;
                    approval.Unchecked += refresh;
                }
                option.Checked += (s,e) => {
                    foreach (var other in options) other.IsTabStop = other == option;
                    primary.Content = "确认" + verb;
                    note.Text = caption;
                };
                option.Checked += refresh;
                option.Unchecked += refresh;
            }
            note.Text = options.Count == 0 ? "没有可操作的入口" : "请选择一个入口";
            EnableArrows((StackPanel)form.FindName("Body"), options);
            primary.Click += (s,e) => {
                var selected = selection();
                if (selected == null) return;
                form.Tag = selected;
                form.DialogResult = true;
            };
            return form;
        }
    }
}
