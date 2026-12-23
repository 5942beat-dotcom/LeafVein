using System;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Threading;
using System.Windows.Forms;

namespace LeafVein {
    public static class TrayMain {
        // Only these literal actions are accepted. Desktop.ps1 checks the
        // package, profile, port and original PID + start time again.
        static void RunAction(string engine, string key, string action) {
            try {
                var entry = Path.Combine(engine, "Desktop.ps1");
                if (!File.Exists(entry) || (File.GetAttributes(entry) & FileAttributes.ReparsePoint) != 0)
                    throw new IOException("未找到原目录的叶脉入口。");
                var start = new ProcessStartInfo {
                    FileName = Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe"),
                    Arguments = "-NoLogo -NoProfile -STA -WindowStyle Hidden -File \"" + entry +
                                "\" -Action " + action + " -ExpectedOwner " + key,
                    WorkingDirectory = engine, CreateNoWindow = true, UseShellExecute = false
                };
                using (Process child = Process.Start(start)) { }
            } catch (Exception e) {
                MessageBox.Show(e.Message, "叶脉", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
        }

        public static int Run(string key, string file, string engine) {
            int pid;
            var parts = key.Split('-');
            if (parts.Length != 2 || !Int32.TryParse(parts[0], out pid) || pid <= 0 ||
                !String.Equals(Path.GetFileName(file), "ChatGPT.exe", StringComparison.OrdinalIgnoreCase)) return 2;
            try {
                using (var client = Process.GetProcessById(pid)) {
                    var expected = String.Format(CultureInfo.InvariantCulture, "{0}-{1}", pid, client.StartTime.ToFileTimeUtc());
                    if (client.HasExited || key != expected ||
                        !String.Equals(client.MainModule.FileName, file, StringComparison.OrdinalIgnoreCase)) return 2;
                    var listeners = Listener.ForPort(9437);
                    if (listeners.Length == 0) return 2;
                    foreach (var listener in listeners)
                        if (listener.OwningProcess != pid || listener.LocalAddress != "127.0.0.1") return 2;

                    bool created;
                    using (var signal = new EventWaitHandle(false, EventResetMode.AutoReset,
                           @"Local\LeafVein-Tray-v1-" + key, out created)) {
                        if (!created || client.HasExited) return 0;
                        ShellHost.Run(client, file, "OpenAI.Codex_2p2nqsd0c76g0!App",
                            delegate { RunAction(engine, key, "Open"); },
                            delegate { RunAction(engine, key, "Restore"); }, signal);
                    }
                }
                return 0;
            } catch (ArgumentException) {
                return 2; // Already gone.
            } catch (Exception e) {
                MessageBox.Show(e.Message + Environment.NewLine +
                    "可以用桌面入口唤回窗口，或用 Restore.cmd 退出。", "叶脉托盘暂不可用",
                    MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return 1;
            }
        }

        [STAThread]
        static int Main(string[] args) {
            if (args.Length != 2) return 2;
            return Run(args[0], args[1], AppDomain.CurrentDomain.BaseDirectory);
        }
    }
}
