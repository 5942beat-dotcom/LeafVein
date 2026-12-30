// Windows x64 portable package verification and WPF dialogs. The standard
// path uses Desktop.ps1. A blocked script can offer native workspace mode.
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Runtime.ExceptionServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Threading;

[assembly:AssemblyTitle("叶脉 · LeafVein")]
[assembly:AssemblyProduct("LeafVein")]
[assembly:AssemblyDescription("Windows 版 Codex 桌面主题")]

namespace LeafVein {
    internal static class Launcher {
        static readonly Assembly Self = typeof(Launcher).Assembly;
        static readonly bool Portable = Self.GetManifestResourceInfo("LeafVein.zip") == null;
        const string ZipHelp = "请右键 ZIP 选「全部解压」，解压到本机路径较短的新文件夹，再双击 Start.cmd。";
        static string Digest(Stream stream) {
            using (var sha = SHA256.Create())
                return BitConverter.ToString(sha.ComputeHash(stream)).Replace("-", "");
        }

        // Package files are immutable. Project preferences, login and logs
        // belong outside the package and are never touched by this wrapper.
        internal static void CheckPath(string path) {
            var root = Path.GetPathRoot(path);
            if (path.Length > 245 || String.IsNullOrEmpty(root) || root.Length != 3 || new DriveInfo(root).DriveType != DriveType.Fixed)
                throw new IOException("请使用本机固定磁盘上较短的用户目录。\n" + ZipHelp);
            var here = root;
            foreach (var part in path.Substring(root.Length).Split(Path.DirectorySeparatorChar)) {
                here = Path.Combine(here, part);
                try {
                    if ((File.GetAttributes(here) & FileAttributes.ReparsePoint) != 0)
                        throw new IOException("叶脉程序目录中有链接，已停止。\n" + ZipHelp);
                } catch (FileNotFoundException) {
                } catch (DirectoryNotFoundException) {}
            }
        }

        static void Verify(string folder, Dictionary<string,string> files) {
            var dirs = new Stack<string>();
            dirs.Push(folder);
            var paths = new List<string>(files.Count);
            while (dirs.Count > 0) {
                foreach (var file in Directory.EnumerateFileSystemEntries(dirs.Pop())) {
                    if (file.Length > 245) throw new IOException("程序目录过长。\n" + ZipHelp);
                    var attr = File.GetAttributes(file);
                    if ((attr & FileAttributes.ReparsePoint) != 0)
                        throw new InvalidDataException("程序目录含有链接。");
                    if ((attr & FileAttributes.Directory) != 0) { dirs.Push(file); continue; }
                    // The portable launcher cannot include its own digest in its resources.
                    // The outer EXE still verifies it against the embedded ZIP index.
                    if (Portable && String.Equals(file, Self.Location, StringComparison.OrdinalIgnoreCase)) continue;
                    var name = file.Substring(folder.Length + 1).Replace('\\', '/');
                    if (!files.ContainsKey(name))
                        throw new InvalidDataException("发现额外文件：" + name);
                    paths.Add(file);
                }
            }
            if (paths.Count != files.Count) throw new InvalidDataException("本地文件不完整。");

            // Length orders work only. Reopen and hash every file on every
            // launch. A dynamic queue keeps large films on separate workers.
            var queue = paths.Select((file,index) => new { File=file, Index=index })
                .OrderByDescending(item => new FileInfo(item.File).Length).ToArray();
            var errors = new Exception[queue.Length];
            var options = new ParallelOptions { MaxDegreeOfParallelism = Math.Min(4, Environment.ProcessorCount) };
            Parallel.ForEach(Partitioner.Create(queue, true), options, item => {
                try {
                    // The tree could have changed since enumeration.
                    CheckPath(item.File);
                    var name = item.File.Substring(folder.Length + 1).Replace('\\', '/');
                    using (var input = File.OpenRead(item.File)) {
                        if (Digest(input) != files[name])
                            throw new InvalidDataException("文件已更改：" + name);
                    }
                } catch (Exception error) {
                    errors[item.Index] = error;
                }
            });
            // Preserve the original exception and a stable, path-specific
            // diagnosis even when multiple files failed in different workers.
            foreach (var error in errors)
                if (error != null) ExceptionDispatchInfo.Capture(error).Throw();
        }

        // The local root is passed by the caller, never read from a command
        // line, the working directory, an adjacent archive or a web page.
        internal static string Prepare(string local, Action<int> progress) {
            if (String.IsNullOrEmpty(local)) throw new IOException("无法获取本机应用数据目录。");
            var files = new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase);
            string package;
            using (var reader = new StreamReader(Self.GetManifestResourceStream("LeafVein.index"), Encoding.UTF8)) {
                package = reader.ReadLine();
                if (!System.Text.RegularExpressions.Regex.IsMatch(package, @"^LeafVein-[0-9A-Za-z.+-]+-win-x64-[A-F0-9]{12}$"))
                    throw new InvalidDataException("程序包名称无效。");
                string row;
                while ((row = reader.ReadLine()) != null) {
                    if (row.Length < 66) throw new InvalidDataException("文件清单不完整。");
                    files.Add(row.Substring(65), row.Substring(0,64));
                }
            }
            if (!files.ContainsKey("engine/Desktop.ps1") || !files.ContainsKey("Start.cmd"))
                throw new InvalidDataException("未找到启动文件。");
            if (Portable) {
                CheckPath(Self.Location);
                var folder = Path.GetDirectoryName(Self.Location);
                try { Verify(folder, files); }
                catch (InvalidDataException ex) { throw new IOException(ex.Message + "\n" + ZipHelp); }
                progress(100);
                return folder;
            }
            var parent = Path.Combine(local, "LeafVein", "packages");
            // One desktop entry owns one update chain. Two identical downloads in
            // different locations must not compete for the same inner launcher.
            // Keep the existing path budget; this selects a cache, not trust.
            // Verify() still checks every file against the embedded manifest.
            string cache;
            using (var identity = new MemoryStream(Encoding.UTF8.GetBytes(package + "\n" + Self.Location.ToUpperInvariant())))
                cache = package.Substring(0, package.Length - 12) + Digest(identity).Substring(0, 12);
            var destination = Path.Combine(parent, cache);
            CheckPath(destination);
            if (Directory.Exists(destination)) {
                try { Verify(destination, files); }
                catch (InvalidDataException e) {
                    throw new IOException(e.Message + "\n未覆盖已有文件。" + ZipHelp + "\n\n退出后可检查原目录\n" + destination);
                }
                return destination;
            }
            Directory.CreateDirectory(parent);
            var temp = Path.Combine(parent, "preparing-" + Guid.NewGuid().ToString("N"));
            var prefix = package.Substring(0, package.Length - 13) + "/";
            var created = new List<string>();
            try {
                using (var stream = Self.GetManifestResourceStream("LeafVein.zip"))
                using (var archive = new ZipArchive(stream, ZipArchiveMode.Read)) {
                    if (archive.Entries.Count != files.Count) throw new InvalidDataException("压缩包与清单不一致。");
                    foreach (var entry in archive.Entries) {
                        if (!entry.FullName.StartsWith(prefix, StringComparison.Ordinal))
                            throw new InvalidDataException("程序包目录错误。");
                        var name = entry.FullName.Substring(prefix.Length);
                        if (!files.ContainsKey(name) || name.IndexOfAny(new [] { '\\', ':' }) >= 0 ||
                            Array.Exists(name.Split('/'), part => part == "" || part.EndsWith(".") || part.EndsWith(" ")))
                            throw new InvalidDataException("程序包文件名无效。");
                        var path = Path.Combine(temp, name.Replace('/', '\\'));
                        if (Path.Combine(destination, name).Length > 245) throw new IOException("用户目录过长。\n" + ZipHelp);
                        CheckPath(path);
                        Directory.CreateDirectory(Path.GetDirectoryName(path));
                        using (var input = entry.Open())
                        using (var output = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.None)) {
                            created.Add(path);
                            input.CopyTo(output);
                        }
                        progress(created.Count * 90 / files.Count);
                    }
                }
                Verify(temp, files);
                Directory.Move(temp, destination);
                progress(100);
                return destination;
            } finally {
                // Clean up only the files this attempt created, never a pre-existing tree.
                if (Directory.Exists(temp)) {
                    foreach (var path in created) {
                        try {
                            CheckPath(path);
                            File.Delete(path);
                            for (var d = Path.GetDirectoryName(path); d != parent; d = Path.GetDirectoryName(d))
                                Directory.Delete(d, false);
                        } catch (IOException) {} catch (UnauthorizedAccessException) {}
                    }
                }
            }
        }

        internal static string Command(string[] args) {
            if (args.Length==0) return "Open";
            if (args.Length==1 && args[0]=="--settings") return "Settings";
            if (args.Length==1 && args[0]=="--diagnostics") return "Diagnostics";
            if (args.Length==1 && args[0]=="--updates") return "Updates";
            if (args.Length==1 && args[0]=="--check") return "Check";
            if (args.Length==1 && args[0]=="--restore") return "Pause";
            if (args.Length==1 && args[0]=="--apply") return "Apply";
            if (args.Length==1 && args[0]=="--default") return "Default";
            if (args.Length==1 && args[0]=="--shortcuts") return "Shortcuts";
            if (args.Length==1 && args[0]=="--migration") return "Migration";
            if (args.Length==2 && System.Text.RegularExpressions.Regex.IsMatch(args[1],@"\A[1-9][0-9]{0,9}-[1-9][0-9]{0,18}\z")) {
                if (args[0]=="--wake-owner") return "Wake";
                if (args[0]=="--restore-owner") return "Restore";
            }
            throw new InvalidDataException("不支持的叶脉启动参数。请使用原来的入口。");
        }

        static string NormalizeForPolicyCheck(string stderr) {
            if (String.IsNullOrEmpty(stderr)) return "";
            var sb = new StringBuilder(stderr.Length);
            for (int i = 0; i < stderr.Length; i++) {
                char c = stderr[i];
                if (!Char.IsWhiteSpace(c)) sb.Append(c);
            }
            return sb.ToString();
        }

        const string TraditionalScriptsDisabled = "已停用指令碼執行";

        internal static bool IsScriptPolicyFailure(string stderr) {
            var compact = NormalizeForPolicyCheck(stderr);
            if (compact.Length == 0) return false;
            string[] markers = {
                "PSSecurityException",
                "runningscriptsisdisabled",
                "executionofscriptsisdisabled",
                "isnotdigitallysigned",
                "AuthorizationManagercheckfailed",
                "AuthorizationManager检查失败",
                "禁止运行脚本",
                TraditionalScriptsDisabled,
                "未进行数字签名",
                "无法在当前系统上运行该脚本"
            };
            for (int i = 0; i < markers.Length; i++) {
                if (compact.IndexOf(markers[i], StringComparison.OrdinalIgnoreCase) >= 0) return true;
            }
            return System.Text.RegularExpressions.Regex.IsMatch(compact, @"未对文件.{0,320}?进行数字签名");
        }

        static string TryDecodeCodePage(int codePage, byte[] bytes, int offset, int count) {
            try {
                return Encoding.GetEncoding(codePage).GetString(bytes, offset, count);
            } catch (ArgumentException) {
                return null;
            } catch (NotSupportedException) {
                return null;
            }
        }

        internal static string DecodeStderr(byte[] bytes) {
            if (bytes == null || bytes.Length == 0) return "";
            // Windows PowerShell diagnostics may also arrive as UTF-16.
            if (bytes.Length >= 2 && bytes[0] == 0xff && bytes[1] == 0xfe)
                return Encoding.Unicode.GetString(bytes, 2, bytes.Length - 2);
            if (bytes.Length >= 2 && bytes[0] == 0xfe && bytes[1] == 0xff)
                return Encoding.BigEndianUnicode.GetString(bytes, 2, bytes.Length - 2);
            int offset = 0;
            if (bytes.Length >= 3 && bytes[0] == 0xEF && bytes[1] == 0xBB && bytes[2] == 0xBF) offset = 3;
            int count = bytes.Length - offset;
            if (count <= 0) return "";
            string utf8 = null;
            try {
                utf8 = new UTF8Encoding(false, true).GetString(bytes, offset, count);
                if (utf8.IndexOf('\0') < 0) return utf8;
            } catch (DecoderFallbackException) {
                // Continue with unmarked UTF-16 and legacy code pages.
            }
            // A short Chinese UTF-16 diagnostic can contain no zero bytes.
            // Only accept unmarked UTF-16 with strong policy evidence.
            foreach (var encoding in new [] { Encoding.Unicode, Encoding.BigEndianUnicode }) {
                var decoded = encoding.GetString(bytes);
                if (IsScriptPolicyFailure(decoded)) return decoded;
            }
            if (utf8 != null) return utf8;

            int oemPage = System.Globalization.CultureInfo.CurrentCulture.TextInfo.OEMCodePage;
            if (oemPage != 950) {
                // A different OEM code page can decode Big5 without reporting an error.
                var big5 = TryDecodeCodePage(950, bytes, offset, count);
                if (NormalizeForPolicyCheck(big5).Contains(TraditionalScriptsDisabled)) return big5;
            }
            return TryDecodeCodePage(oemPage, bytes, offset, count) ?? Encoding.Default.GetString(bytes, offset, count);
        }

        static string SummarizeStderr(string stderr) {
            if (String.IsNullOrWhiteSpace(stderr)) return "";
            var cleaned = new StringBuilder(160);
            bool lastSpace = false;
            for (int i = 0; i < stderr.Length && cleaned.Length < 160; i++) {
                char c = stderr[i];
                if (Char.IsControl(c) || Char.IsWhiteSpace(c)) {
                    if (cleaned.Length > 0 && !lastSpace) { cleaned.Append(' '); lastSpace = true; }
                } else {
                    cleaned.Append(c);
                    lastSpace = false;
                }
            }
            return cleaned.ToString().Trim();
        }

        internal static string DiagnoseLaunchFailure(int exitCode, string stderr, string dir) {
            if (IsScriptPolicyFailure(stderr)) {
                return "Windows 阻止了叶脉的启动脚本（退出码 " + exitCode + "）。\n\n"
                    + "请核对下载来源和发布页上的 SHA-256 校验值。\n"
                    + "可在 Windows PowerShell 运行 Get-ExecutionPolicy -List 只读查看限制。\n"
                    + "请勿降低系统安全策略。脚本受限时，请联系设备管理员。\n\n只想预览排版，可以打开下方目录中的 Studio.html。\n"
                    + dir;
            }
            var summary = SummarizeStderr(stderr);
            var detail = summary.Length > 0 ? ("\n" + summary) : "";
            if (exitCode == 1) {
                return "叶脉启动脚本未正常完成（退出码 1）。" + detail + "\n\n"
                    + "完整解压后，Start.cmd 与叶脉 EXE 使用同一启动器。\n"
                    + "若提示禁止运行脚本或要求数字签名，请在 Windows PowerShell 运行 Get-ExecutionPolicy -List 查看限制。请勿降低系统安全策略。\n\n"
                    + dir;
            }
            return "叶脉启动脚本未正常完成（退出码 " + exitCode + "）。" + detail + "\n\n"
                + "请确认已安装支持 Codex 的微软商店版 ChatGPT。若它仍在运行，先保存工作，再从系统托盘右键 ChatGPT 选择「退出」。\n"
                + "反馈时请提供退出码和错误摘要，隐去个人路径。\n\n"
                + dir;
        }

        // Before verification, even the dialog template must come from the EXE.
        internal static Window NewWindow(string heading, bool preparing, bool dark) {
            Window window;
            using (var stream = Self.GetManifestResourceStream("LeafVein.Rhine.xaml")) {
                window = (Window)XamlReader.Load(stream);
            }
            var colors = window.Resources;
            if (SystemParameters.HighContrast) {
                colors["Paper"] = colors["Card"] = colors["Wash"] = colors["OnInk"] = SystemColors.WindowBrush;
                colors["Ink"] = colors["RhineMark"] = colors["Muted"] = colors["Line"] = SystemColors.WindowTextBrush;
                colors["Accent"] = SystemColors.WindowTextBrush;
                ((UIElement)window.FindName("Frame")).Effect = null;
            } else if (dark) {
                string[] keys = { "Paper", "Card", "Ink", "RhineMark", "Muted", "Line", "Accent", "Wash", "OnInk" };
                string[] values = { "#202020", "#2B2B2B", "#FAFAFA", "#FAFAFA", "#C7C7C7", "#494949", "#FF9854", "#402C1E", "#202020" };
                for (int i = 0; i < keys.Length; i++) colors[keys[i]] = new SolidColorBrush((Color)ColorConverter.ConvertFromString(values[i]));
            }
            window.Width = preparing ? 580 : 530;
            window.SourceInitialized += (s,e) => {
                var screen = System.Windows.Forms.Screen.FromPoint(System.Windows.Forms.Cursor.Position).WorkingArea;
                var scale = PresentationSource.FromVisual(window).CompositionTarget.TransformFromDevice;
                var area = new Rect(screen.Left * scale.M11, screen.Top * scale.M22,
                    screen.Width * scale.M11, screen.Height * scale.M22);
                window.MaxHeight = area.Height;
                window.MaxWidth = Math.Min(window.Width, area.Width);
                window.Measure(new Size(window.MaxWidth, area.Height));
                window.WindowStartupLocation = WindowStartupLocation.Manual;
                window.Left = area.Left + Math.Max(0, (area.Width - window.DesiredSize.Width) / 2);
                window.Top = area.Top + Math.Max(0, (area.Height - window.DesiredSize.Height) / 2);
            };
            window.Title = "叶脉 · " + heading;
            ((TextBlock)window.FindName("Section")).Text = "一键启动";
            ((TextBlock)window.FindName("Heading")).Text = heading;
            var close = (Button)window.FindName("CloseButton");
            close.Click += (s,e) => window.Close();
            ((UIElement)window.FindName("TitleBar")).MouseLeftButtonDown += (s,e) => {
                if (e.LeftButton == MouseButtonState.Pressed && !close.IsMouseOver) window.DragMove();
            };
            var primary = (Button)window.FindName("Primary");
            var secondary = (Button)window.FindName("Secondary");
            (preparing ? primary : secondary).Visibility = Visibility.Collapsed;
            secondary.IsCancel = preparing;
            primary.IsCancel = !preparing;
            var dismiss = preparing ? secondary : primary;
            dismiss.Content = preparing ? "取消启动" : "知道了";
            window.Loaded += (s,e) => dismiss.Focus();
            return window;
        }

        internal static Window Notice(string heading, string reason, bool dark) {
            var window = NewWindow(heading, false, dark);
            var text = new TextBox {
                Text = reason, IsReadOnly = true, TextWrapping = TextWrapping.Wrap, IsReadOnlyCaretVisible = true,
                BorderThickness = new Thickness(0), Background = Brushes.Transparent, Padding = new Thickness(0)
            };
            text.SetResourceReference(Control.ForegroundProperty, "Ink");
            AutomationProperties.SetName(text, heading);
            var card = new Border { Style = (Style)window.FindResource("CardStyle"), Child = text };
            ((StackPanel)window.FindName("Body")).Children.Add(card);
            return window;
        }

        internal static Window Preparation(bool dark) {
            var window = NewWindow("正在准备叶脉", true, dark);
            var body = (StackPanel)window.FindName("Body");
            var bar = new ProgressBar { Height = 6, BorderThickness = new Thickness(0), Margin = new Thickness(0, 0, 0, 14) };
            bar.SetResourceReference(Control.ForegroundProperty, "Accent");
            bar.SetResourceReference(Control.BackgroundProperty, SystemParameters.HighContrast ? "Paper" : "Line");
            window.RegisterName("Progress", bar);
            body.Children.Add(bar);
            body.Children.Add(new TextBlock { Text = "文件会自动解压并核对。取消启动会保留程序文件，不会打开 ChatGPT。" });
            SetProgress(window, -1);
            return window;
        }

        internal static void SetProgress(Window window, int value) {
            var bar = (ProgressBar)window.FindName("Progress");
            bar.IsIndeterminate = value < 0 && SystemParameters.ClientAreaAnimation;
            bar.Value = Math.Max(0, value);
            var phase = value < 0 ? "正在检查程序文件" : value < 90 ? "正在解压程序文件" : "正在核对程序文件";
            AutomationProperties.SetName(bar, phase);
            ((TextBlock)window.FindName("Footnote")).Text = phase;
        }

        // Only a completed preparation may advance automatically. Esc, X and
        // Cancel veto the launch even when the worker finishes just afterwards.
        static bool WaitForPreparation(Window window, Task task, Func<int> readProgress) {
            if (task.IsCompleted) {
                window.Close();
                return true;
            }
            var timer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(100) };
            timer.Tick += (s,e) => {
                if (task.IsCompleted) window.DialogResult = true;
                else SetProgress(window, readProgress());
            };
            timer.Start();
            try { return window.ShowDialog() == true; }
            finally { timer.Stop(); }
        }

        internal static string PrepareWithProgress(string local, Action<string> cancelled=null) {
            int progress = -1;
            var task = Task.Run(() => Prepare(local, n => Interlocked.Exchange(ref progress, n)));
            bool open = ((IAsyncResult)task).AsyncWaitHandle.WaitOne(350) ||
                WaitForPreparation(Preparation(false), task, () => Volatile.Read(ref progress));
            // Even on cancellation, finish atomic extraction before releasing the gate.
            var result = task.GetAwaiter().GetResult();
            if (!open && cancelled!=null) cancelled(result);
            return open ? result : null;
        }

        [STAThread]
        static int Main(string[] args) {
            return DesktopHost.Run(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),args);
        }

        internal static int RunWithGate(string name, Action<string,string> notify, Func<int> launch) {
            try {
                using (var gate = new Mutex(false, name)) {
                    // Other handles can outlive the launch that owned the mutex.
                    bool acquired;
                    try { acquired = gate.WaitOne(0); }
                    catch (AbandonedMutexException) { acquired = true; }
                    if (acquired) {
                        try { return launch(); }
                        finally { gate.ReleaseMutex(); }
                    }
                }
            } catch (Exception ex) {
                notify("叶脉启动未完成", ex.Message);
                return 1;
            }
            notify("叶脉正在打开", "请稍等，无需再次双击。\n按 Alt + Tab 可切回启动提示或 ChatGPT 窗口。");
            return 1;
        }
    }
}
