using System;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;

namespace LeafVein {
    internal static class DesktopFeedback {
        static TextBlock Paragraph(string text) {
            return new TextBlock { Text = text, TextWrapping = TextWrapping.Wrap, LineHeight = 23 };
        }

        static Button ActionButton(Window window, string name, string caption, int tabIndex) {
            var button = new Button {
                Content = caption, TabIndex = tabIndex, MinWidth = 0,
                HorizontalAlignment = HorizontalAlignment.Left,
                Padding = new Thickness(12,6,12,6), Margin = new Thickness(0,9,8,0)
            };
            window.RegisterName(name, button);
            return button;
        }

        static void ConfigureWindow(Window window) {
            // Keep the footer stationary when the preview opens. The launcher
            // constrains these device-independent dimensions to the work area.
            window.SizeToContent = SizeToContent.Manual;
            window.Height = 540;
            ((TextBlock)window.FindName("Section")).Text = "诊断与反馈";
            ((TextBlock)window.FindName("Heading")).TextWrapping = TextWrapping.Wrap;
            ((UIElement)window.FindName("Help")).Visibility = Visibility.Collapsed;
            var primary = (Button)window.FindName("Primary");
            primary.Content = "关闭";
            primary.IsCancel = false;
            primary.IsDefault = true;
            primary.Click += (s,e) => window.Close();
            FocusManager.SetFocusedElement(window, primary);

            var scroller = (ScrollViewer)window.FindName("Scroller");
            window.PreviewKeyDown += (s,e) => {
                if (e.Key == Key.Escape) {
                    e.Handled = true;
                    window.Close();
                } else if ((Keyboard.Modifiers == ModifierKeys.None || e.Source is Button) &&
                           (e.Key == Key.PageDown || e.Key == Key.PageUp)) {
                    if (e.Key == Key.PageDown) scroller.PageDown();
                    else scroller.PageUp();
                    e.Handled = true;
                }
            };
            var footer = (Border)window.FindName("Footer");
            var buttons = (FrameworkElement)((Panel)footer.Child).Children[0];
            window.SizeChanged += (s,e) => {
                bool narrow = window.ActualWidth < 440;
                DockPanel.SetDock(buttons, narrow ? Dock.Bottom : Dock.Right);
                buttons.HorizontalAlignment = narrow ? HorizontalAlignment.Right : HorizontalAlignment.Stretch;
                footer.Padding = narrow ? new Thickness(12,3,12,8) : new Thickness(25,13,23,13);
            };
        }

        internal static Window Create(string heading, string instruction, string summary, bool dark,
                                      Action<string> copy, Func<bool> export) {
            if (summary == null) throw new ArgumentNullException("summary");
            if (copy == null) throw new ArgumentNullException("copy");
            if (export == null) throw new ArgumentNullException("export");

            var window = Launcher.NewWindow(heading, false, dark);
            ConfigureWindow(window);
            var body = (StackPanel)window.FindName("Body");
            var status = (TextBlock)window.FindName("Footnote");
            status.TextWrapping = TextWrapping.Wrap;
            status.Text = "导出前可以先查看诊断包的内容范围。";
            AutomationProperties.SetLiveSetting(status, AutomationLiveSetting.Polite);

            var explanation = Paragraph(instruction);
            explanation.Margin = new Thickness(0,0,0,12);
            window.RegisterName("Instruction", explanation);
            body.Children.Add(explanation);

            var cardStyle = (Style)window.FindResource("CardStyle");
            var details = new StackPanel();
            var label = Paragraph("诊断摘要");
            label.FontWeight = FontWeights.SemiBold;
            details.Children.Add(label);
            var text = new TextBox {
                Text = summary, IsReadOnly = true, IsReadOnlyCaretVisible = true,
                TextWrapping = TextWrapping.Wrap, TabIndex = 10,
                BorderThickness = new Thickness(0), Background = Brushes.Transparent,
                Padding = new Thickness(0), Margin = new Thickness(0,5,0,0)
            };
            text.SetResourceReference(Control.ForegroundProperty, "Ink");
            text.SetResourceReference(TextBox.CaretBrushProperty, "Ink");
            AutomationProperties.SetName(text, "诊断摘要");
            window.RegisterName("Summary", text);
            details.Children.Add(text);
            body.Children.Add(new Border { Style = cardStyle, Child = details });

            var actions = new WrapPanel();
            var copyButton = ActionButton(window, "CopySummary", "复制诊断摘要", 20);
            var exportButton = ActionButton(window, "ExportPackage", "导出脱敏诊断包", 30);
            actions.Children.Add(copyButton);
            actions.Children.Add(exportButton);
            body.Children.Add(actions);

            var content = new StackPanel();
            var title = Paragraph("诊断包预览");
            title.FontWeight = FontWeights.SemiBold;
            content.Children.Add(title);
            var scope = Paragraph("只含上方的诊断摘要、步骤、版本、模式、耗时和错误编号。\n" +
                                  "不含账号、对话内容、文件内容或路径。仅保存在本机，不会上传。");
            scope.Margin = new Thickness(0,4,0,0);
            window.RegisterName("ExportScope", scope);
            content.Children.Add(scope);
            var save = ActionButton(window, "SaveLocation", "选择保存位置", 40);
            AutomationProperties.SetHelpText(save, scope.Text);
            content.Children.Add(save);
            var preview = new Border {
                Style = cardStyle, Child = content, Margin = new Thickness(0,12,0,0),
                Visibility = Visibility.Collapsed
            };
            window.RegisterName("ExportPreview", preview);
            body.Children.Add(preview);

            copyButton.Click += (s,e) => {
                // Copy only the supplied summary, independent of selection and UI text.
                try { copy(summary); }
                catch (Exception) {
                    status.Text = "剪贴板正忙，已选中摘要。请稍后按 Ctrl+C 复制。";
                    text.Focus();
                    text.SelectAll();
                    text.BringIntoView();
                    return;
                }
                status.Text = "诊断摘要已复制。";
            };
            exportButton.Click += (s,e) => {
                preview.Visibility = Visibility.Visible;
                status.Text = "请核对导出范围，再选择保存位置。";
                window.UpdateLayout();
                preview.BringIntoView();
            };
            save.Click += (s,e) => {
                if (!preview.IsVisible || !save.IsEnabled) return;
                save.IsEnabled = false;
                try {
                    status.Text = export() ? "脱敏诊断包已保存。" : "已取消导出。";
                } catch (Exception) {
                    // The callback may carry a file name, path or private error details.
                    status.Text = "保存失败，请重新选择保存位置。";
                } finally {
                    save.IsEnabled = true;
                    save.Focus();
                }
            };
            return window;
        }
    }
}
