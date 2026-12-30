using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32.SafeHandles;

namespace LeafVein {
    internal sealed class LeafTray {
        const string Title = "叶脉 · 独立窗口";
        static readonly string Executable = typeof(LeafTray).Assembly.Location;
        static readonly string Folder = Path.GetDirectoryName(Executable);
        static readonly string Entry = Path.Combine(Folder, "Desktop.ps1");
        readonly string key;
        readonly int pid;
        readonly long started;
        bool launcherRequired;

        LeafTray(string value, int id, long fileTime) {
            key = value;
            pid = id;
            started = fileTime;
        }

        // Match the canonical decimal representation produced by Get-LeafOwnerKey.
        internal static LeafTray Parse(string[] args) {
            if (args == null || args.Length != 1 || String.IsNullOrEmpty(args[0]) || args[0].Length > 30)
                return null;
            var parts = args[0].Split('-');
            int id;
            long time;
            if (parts.Length != 2 ||
                !Int32.TryParse(parts[0], NumberStyles.None, CultureInfo.InvariantCulture, out id) || id <= 0 ||
                !Int64.TryParse(parts[1], NumberStyles.None, CultureInfo.InvariantCulture, out time) || time <= 0 ||
                args[0] != String.Format(CultureInfo.InvariantCulture, "{0}-{1}", id, time))
                return null;
            return new LeafTray(args[0], id, time);
        }

        internal bool MatchesOwner(int id, long fileTime, string name, int session, int traySession) {
            return id == pid && fileTime == started && session == traySession &&
                String.Equals(name, "ChatGPT", StringComparison.OrdinalIgnoreCase);
        }

        // Keep a wait-only handle to the original process across PID reuse.
        sealed class OwnerLifetime : WaitHandle {
            const uint Synchronize = 0x00100000;
            [DllImport("kernel32.dll", SetLastError = true)]
            static extern SafeWaitHandle OpenProcess(uint access, bool inherit, int processId);

            internal OwnerLifetime(int id) {
                var handle = OpenProcess(Synchronize, false, id);
                if (handle.IsInvalid) {
                    int error = Marshal.GetLastWin32Error();
                    handle.Dispose();
                    throw new Win32Exception(error);
                }
                SafeWaitHandle = handle;
            }
        }

        static void CheckFile(string path) {
            var root = Path.GetPathRoot(path);
            if (String.IsNullOrEmpty(root) || root.Length != 3 || new DriveInfo(root).DriveType != DriveType.Fixed)
                throw new IOException("请使用本机固定磁盘上的叶脉目录。");
            var current = root;
            var attributes = FileAttributes.Directory;
            foreach (var part in path.Substring(root.Length).Split(Path.DirectorySeparatorChar)) {
                current = Path.Combine(current, part);
                attributes = File.GetAttributes(current);
                if ((attributes & FileAttributes.ReparsePoint) != 0)
                    throw new IOException("叶脉启动路径包含链接。");
            }
            if ((attributes & (FileAttributes.Directory | FileAttributes.Device)) != 0)
                throw new IOException("叶脉启动文件无效。");
        }

        // Access errors and broken directory paths must never select source mode.
        static bool Present(string path) {
            try {
                File.GetAttributes(path);
                return true;
            } catch (FileNotFoundException) { return false; }
        }

        // Return null only for a verified source tree. Once a launcher has
        // been observed, losing it cannot change the running tray's route.
        string CheckEntry() {
            if (!String.Equals(Path.GetFileName(Folder), "engine", StringComparison.OrdinalIgnoreCase) ||
                !String.Equals(Path.GetFileName(Executable), "LeafVein.Tray.exe", StringComparison.OrdinalIgnoreCase))
                throw new IOException("叶脉托盘位置无效。");
            CheckFile(Executable);
            var parent = Path.GetDirectoryName(Folder);
            var launcher = Path.Combine(parent, "LeafVein.exe");
            if (launcherRequired || Present(launcher)) {
                launcherRequired = true;
                CheckFile(launcher);
                return launcher;
            }
            // The release manifest includes runtime and Desktop.ps1, but
            // excludes both the tray source and its build script.
            if (Present(Path.Combine(parent, "runtime")))
                throw new IOException("叶脉启动器缺失，请重新解压完整包。");
            CheckFile(Path.Combine(Folder, "LeafTray.cs"));
            CheckFile(Path.Combine(parent, "tools", "build-tray.ps1"));
            CheckFile(Entry);
            return null;
        }

        internal ProcessStartInfo StartInfo(bool restore) {
            var launcher = CheckEntry();
            var program = launcher ?? Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe");
            if (launcher == null) CheckFile(program);
            var arguments = launcher != null
                ? (restore ? "--restore-owner " : "--wake-owner ") + key
                : "-NoLogo -NoProfile -STA -WindowStyle Hidden -File \"" + Entry +
                    "\" -Action " + (restore ? "Restore" : "Open") + " -ExpectedOwner " + key;
            var info = new ProcessStartInfo(program, arguments) {
                WorkingDirectory = launcher != null ? Path.GetDirectoryName(launcher) : Folder,
                UseShellExecute = false,
                CreateNoWindow = true,
                WindowStyle = ProcessWindowStyle.Hidden
            };
            info.EnvironmentVariables.Remove("PSModulePath");
            info.EnvironmentVariables.Remove("NODE_OPTIONS");
            return info;
        }

        static void ShowFailure(NotifyIcon tray) {
            tray.ShowBalloonTip(4000, Title,
                "操作未完成，请检查叶脉程序文件和系统脚本策略。正常退出请使用 ChatGPT 原生托盘。",
                ToolTipIcon.Warning);
        }

        void Run(OwnerLifetime owner) {
            CheckEntry();
            Application.EnableVisualStyles();
            Application.SetUnhandledExceptionMode(UnhandledExceptionMode.ThrowException);
            using (var image = Icon.ExtractAssociatedIcon(Executable))
            using (var menu = new ContextMenuStrip())
            using (var tray = new NotifyIcon())
            using (var timer = new System.Windows.Forms.Timer { Interval = 500 }) {
                if (image == null) throw new IOException("无法读取托盘图标。");
                Process pending = null;
                Action<bool> launch = delegate(bool restore) {
                    if (pending != null || owner.WaitOne(0)) return;
                    try {
                        var info = StartInfo(restore);
                        if (owner.WaitOne(0)) return;
                        pending = Process.Start(info);
                        menu.Enabled = false;
                    } catch (Win32Exception) { ShowFailure(tray); }
                    catch (IOException) { ShowFailure(tray); }
                    catch (UnauthorizedAccessException) { ShowFailure(tray); }
                    catch (System.Security.SecurityException) { ShowFailure(tray); }
                    catch (InvalidOperationException) { ShowFailure(tray); }
                };
                EventHandler open = delegate { launch(false); };
                menu.Items.Add("唤回叶脉", null, open);
                menu.Items.Add(new ToolStripSeparator());
                menu.Items.Add("正常退出请使用 ChatGPT 原生托盘").Enabled = false;
                menu.Items.Add("退出选项…", null, delegate { launch(true); });
                tray.Text = Title;
                tray.Icon = image;
                tray.ContextMenuStrip = menu;
                tray.DoubleClick += open;
                timer.Tick += delegate {
                    if (owner.WaitOne(0)) {
                        timer.Stop();
                        tray.Visible = false;
                        Application.ExitThread();
                        return;
                    }
                    if (pending != null && pending.HasExited) {
                        int code = pending.ExitCode;
                        pending.Dispose();
                        pending = null;
                        menu.Enabled = true;
                        // The entry point reports its own warning for exit code 2.
                        if (code != 0 && code != 2) ShowFailure(tray);
                    }
                };
                if (owner.WaitOne(0)) return;
                try {
                    tray.Visible = true;
                    timer.Start();
                    Application.Run();
                } finally {
                    timer.Stop();
                    tray.Visible = false;
                    if (pending != null) pending.Dispose();
                }
            }
        }

        int Start() {
            using (var owner = new OwnerLifetime(pid)) {
                using (var client = Process.GetProcessById(pid))
                using (var self = Process.GetCurrentProcess()) {
                    if (!MatchesOwner(client.Id, client.StartTime.ToFileTimeUtc(), client.ProcessName,
                        client.SessionId, self.SessionId) || owner.WaitOne(0)) return 1;
                }
                bool first;
                // The named object lives exactly as long as its last open handle.
                using (var gate = new Mutex(false, @"Local\LeafVein.Tray." + key, out first)) {
                    if (!first) return 0;
                    Run(owner);
                    return 0;
                }
            }
        }

        [STAThread]
        static int Main(string[] args) {
            var instance = Parse(args);
            if (instance == null) return 2;
            try { return instance.Start(); }
            catch (ArgumentException) { return 1; }
            catch (InvalidOperationException) { return 1; }
            catch (Win32Exception) { return 1; }
            catch (UnauthorizedAccessException) { return 1; }
            catch (IOException) { return 1; }
            catch (System.Security.SecurityException) { return 1; }
        }
    }
}
