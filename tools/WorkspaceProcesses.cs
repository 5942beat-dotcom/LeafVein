using System;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Management;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;
using System.Text;
using System.Text.RegularExpressions;

namespace LeafVein {
    internal static class WorkspaceProcesses {
        const string Hint = "如有 ChatGPT 正在运行，请先保存工作，再从 ChatGPT 原生托盘退出后重试。";
        const string Foreign = "无法确认原版工作区归属，ChatGPT 可能已从另一个入口运行。";
        static readonly object Gate = new object();
        static Instance observedApp, observedWatcher;

        sealed class Refusal : InvalidOperationException {
            internal Refusal(string reason) : base(reason + Hint) {}
        }

        sealed class Instance {
            internal int Id, Parent, Session;
            internal DateTime Created;
            internal string Command;

            internal bool SameAs(Instance other) {
                return other != null && Id == other.Id && Parent == other.Parent &&
                    Session == other.Session && Created == other.Created && Command == other.Command;
            }
        }

        // Only whole arguments may be quoted. Reject leading or trailing whitespace,
        // partial quoting, extra arguments and changes to switches or launch IDs.
        static readonly Regex Argument = new Regex(
            @"\G(?:""(?<value>[^""]+)""|(?<value>[^\s""]+))(?:[ \t]+(?=\S)|\z)");

        static bool Matches(string line, int pathCount, params string[] expected) {
            if (String.IsNullOrWhiteSpace(line) || line.IndexOf('\0') >= 0) return false;
            int offset = 0;
            for (int i = 0; i < expected.Length; ++i) {
                var match = Argument.Match(line, offset);
                var comparison = i < pathCount ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal;
                if (!match.Success || String.IsNullOrWhiteSpace(expected[i]) ||
                    !String.Equals(match.Groups["value"].Value, expected[i], comparison)) return false;
                offset += match.Length;
            }
            return offset == line.Length;
        }

        // argv[0] has separate Windows quoting rules. An ambiguous command must
        // never hide a possible main process, even after a valid --type switch.
        static bool IsChild(string line) {
            const string invalid = "无法识别 ChatGPT 进程的命令行。";
            if (String.IsNullOrWhiteSpace(line) || line.IndexOf('\0') >= 0) throw new Refusal(invalid);
            var image = Regex.Match(line, @"\A(?:""[^""]+""|[^"" \t]+)(?=[ \t]|\z)");
            if (!image.Success || !Regex.IsMatch(image.Value.Trim('"'), @"(?:\A|[\\/])ChatGPT\.exe\z",
                RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)) throw new Refusal(invalid);

            var word = new StringBuilder();
            bool quoted = false, switches = true, child = false;
            string tail = line.Substring(image.Length) + " ";
            foreach (Match part in Regex.Matches(tail, @"[ \t]+|\\+""*|""+|[^ \t""\\]+")) {
                string s = part.Value;
                if (s[s.Length - 1] == '"') {
                    // A pair of backslashes yields one slash. An odd slash escapes
                    // the first quote. Count an opening quote already in effect.
                    int slashes = s.LastIndexOf('\\') + 1;
                    word.Append('\\', slashes / 2);
                    int quotes = s.Length - slashes;
                    if ((slashes & 1) != 0) { word.Append('"'); --quotes; }
                    if (quoted) ++quotes;
                    word.Append('"', quotes / 3);
                    quoted = quotes % 3 == 1;
                } else if (!quoted && (s[0] == ' ' || s[0] == '\t')) {
                    string value = word.ToString();
                    word.Clear();
                    if (value == "--") switches = false;
                    if (switches && value.StartsWith("--type=", StringComparison.OrdinalIgnoreCase)) {
                        if (value.Length == 7 || Regex.IsMatch(value, @"[\s""]")) throw new Refusal(invalid);
                        child = true;
                    }
                } else {
                    word.Append(s);
                }
            }
            if (quoted) throw new Refusal(invalid);
            return child;
        }

        static string ImagePath(string path) {
            if (String.IsNullOrWhiteSpace(path) || !Regex.IsMatch(path, @"\A[A-Za-z]:[\\/]"))
                throw new Refusal("无法核验工作区进程的映像路径。");
            return Path.GetFullPath(path);
        }

        [DllImport("kernel32.dll", SetLastError=true)]
        static extern SafeProcessHandle OpenProcess(uint access, bool inherit, int id);
        [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
        static extern bool QueryFullProcessImageName(SafeProcessHandle process, uint flags, StringBuilder image, ref int size);
        [DllImport("kernel32.dll", SetLastError=true)]
        static extern bool GetProcessTimes(SafeProcessHandle process, out long created, out long exited, out long kernel, out long user);

        internal static SafeProcessHandle OpenForQuery(int id) {
            var process = OpenProcess(0x1000, false, id); // PROCESS_QUERY_LIMITED_INFORMATION
            if (!process.IsInvalid) return process;
            process.Dispose();
            throw new Refusal("无法查询工作区进程的身份。");
        }

        // WMI's ExecutablePath can be absent on cold startup and for a standard
        // account. Ask Windows for the image of this exact process, matching
        // creation timestamps at the microsecond resolution of CreationDate.
        static string LiveImage(int id, DateTime created) {
            using (var process = OpenForQuery(id)) {
                int length = 32768;
                var image = new StringBuilder(length);
                long birth, end, kernel, user;
                if (!GetProcessTimes(process, out birth, out end, out kernel, out user) ||
                    DateTime.FromFileTimeUtc(birth).Ticks / 10 != created.Ticks / 10 ||
                    !QueryFullProcessImageName(process, 0, image, ref length) || length <= 0)
                    throw new Refusal("无法核实工作区进程的路径和创建时间。");
                return ImagePath(image.ToString());
            }
        }

        static DateTime CreationTime(string value) {
            // Reject unknown DMTF fields and retain the full microsecond precision.
            if (value == null || !Regex.IsMatch(value, @"\A[0-9]{14}\.[0-9]{6}[+-][0-9]{3}\z"))
                throw new Refusal("无法读取工作区进程的创建时间。");
            var date = DateTime.ParseExact(value.Substring(0, 21), "yyyyMMddHHmmss.ffffff", CultureInfo.InvariantCulture);
            int offset = Int32.Parse(value.Substring(21), NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture);
            return new DateTimeOffset(date, TimeSpan.FromMinutes(offset)).UtcDateTime;
        }

        // PID zero selects all ChatGPT candidates in this session. A positive
        // PID selects only the previously identified parent in the same session.
        static Instance Read(string image, int pid) {
            try {
                bool app = pid == 0;
                string expected = ImagePath(image);
                if (app && !expected.EndsWith(@"\app\ChatGPT.exe", StringComparison.OrdinalIgnoreCase))
                    throw new Refusal("缺少已核验的 ChatGPT 商店路径。");
                int session;
                using (var self = Process.GetCurrentProcess()) session = self.SessionId;
                if (session < 0) throw new Refusal("无法确认当前 Windows 会话。");
                string filter = app ? "Name = 'ChatGPT.exe'" : "ProcessId = " + pid.ToString(CultureInfo.InvariantCulture);
                string query = "SELECT ProcessId, ParentProcessId, SessionId, CreationDate, CommandLine " +
                    "FROM Win32_Process WHERE " + filter + " AND SessionId = " + session.ToString(CultureInfo.InvariantCulture);
                Instance result = null;
                using (var searcher = new ManagementObjectSearcher(query)) {
                    searcher.Options.Rewindable = false;
                    searcher.Options.Timeout = TimeSpan.FromSeconds(5);
                    using (var rows = searcher.Get()) {
                        foreach (ManagementObject row in rows) {
                            using (row) {
                                if ((uint)row["SessionId"] != session) throw new Refusal("工作区进程的会话不符。");
                                string command = row["CommandLine"] as string;
                                if (app && IsChild(command)) continue;
                                int id = checked((int)(uint)row["ProcessId"]);
                                if (id <= 0 || (!app && id != pid) || String.IsNullOrWhiteSpace(command))
                                    throw new Refusal("无法读取工作区进程的完整身份。");
                                var created = CreationTime(row["CreationDate"] as string);
                                if (!String.Equals(LiveImage(id, created), expected, StringComparison.OrdinalIgnoreCase))
                                    throw new Refusal(app ? "ChatGPT 主实例与已核验的商店路径不符。" : Foreign);
                                if (result != null) throw new Refusal(app ? "当前会话中有多个 ChatGPT 主实例。" : Foreign);
                                result = new Instance {
                                    Id = id, Parent = checked((int)(uint)row["ParentProcessId"]), Session = session,
                                    Created = created, Command = command
                                };
                            }
                        }
                    }
                }
                return result;
            } catch (Refusal) { throw; }
            catch (Exception) {
                // Provider and path exceptions can contain private command lines.
                throw new Refusal("无法读取当前会话中的工作区进程。");
            }
        }

        static Instance ReadRoot(string exe) {
            var root = Read(exe, 0);
            if (root != null && !Matches(root.Command, 1, exe, "--remote-debugging-pipe"))
                throw new Refusal(Foreign);
            return root;
        }

        internal static int FindRoot(string exe) {
            lock (Gate) {
                observedApp = ReadRoot(exe);
                observedWatcher = null;
                return observedApp == null ? 0 : observedApp.Id;
            }
        }

        internal static void VerifyOwner(string exe, string node, string entry, string launch, int app, int watcher, bool alias, bool limited) {
            if (app <= 0 || watcher <= 0 || app == watcher || launch == null ||
                !Regex.IsMatch(launch, @"\A[0-9a-f]{32}\z")) throw new Refusal("工作区状态异常。");
            lock (Gate) {
                // Keep the original creation time across discovery and subsequent
                // checks. Cold starts establish their first snapshot here.
                var root = observedApp ?? ReadRoot(exe);
                if (root == null) throw new Refusal("原来的 ChatGPT 主实例已退出。");
                if (root.Id != app || root.Parent != watcher ||
                    !Matches(root.Command, 1, exe, "--remote-debugging-pipe")) throw new Refusal(Foreign);
                var owner = Read(node, watcher);
                var args = alias ? new[] { node, entry, exe, launch, "--store-alias" }
                                 : new[] { node, entry, exe, launch };
                if (limited) {
                    Array.Resize(ref args,args.Length+1);
                    args[args.Length-1]="--limited";
                }
                if (owner == null || owner.Id != root.Parent || owner.Session != root.Session ||
                    owner.Created > root.Created || !Matches(owner.Command, 3, args)) throw new Refusal(Foreign);
                if ((observedWatcher != null && !observedWatcher.SameAs(owner)) || !root.SameAs(ReadRoot(exe)))
                    throw new Refusal("原版工作区的进程身份已变化。");
                observedApp = root;
                observedWatcher = owner;
            }
        }
    }
}
