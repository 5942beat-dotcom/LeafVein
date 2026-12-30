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
        static Instance observedApp, observedWatcher, observedIsolated;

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

        // Permit only trailing horizontal separators, never a leading separator,
        // partial quoting, extra arguments or changes to switches or launch IDs.
        static readonly Regex Argument = new Regex(
            @"\G(?:""(?<value>[^""]+)""|(?<value>[^\s""]+))(?:[ \t]+(?=\S)|[ \t]*\z)");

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
        static bool SameCreation(DateTime created, DateTime started) {
            return created.Ticks / 10 == started.Ticks / 10;
        }

        static string LiveImage(int id, DateTime created) {
            using (var process = OpenForQuery(id)) {
                int length = 32768;
                var image = new StringBuilder(length);
                long birth, end, kernel, user;
                if (!GetProcessTimes(process, out birth, out end, out kernel, out user) ||
                    !SameCreation(created, DateTime.FromFileTimeUtc(birth)) ||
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

        static Instance Read(string image, int pid) {
            Instance unused;
            return Inspect(image, pid, null, out unused);
        }

        // One bounded provider call can observe the candidate roots and their
        // known parent together. Do not re-use a snapshot across a control request.
        static Instance Inspect(string image, int pid, string companion, out Instance watcher) {
            for (int attempt = 0; ; ++attempt) {
                bool pending;
                var result = Snapshot(image, pid, companion, out watcher, out pending);
                if (!pending) return result;
                if (attempt >= 8) throw new Refusal("无法识别工作区进程的命令行。");
                System.Threading.Thread.Sleep(200);
            }
        }

        static Instance Snapshot(string image, int pid, string companion, out Instance watcher, out bool pending) {
            pending = false;
            watcher = null;
            try {
                bool roots = pid == 0 || companion != null;
                string expected = ImagePath(image);
                if (roots && !expected.EndsWith(@"\app\ChatGPT.exe", StringComparison.OrdinalIgnoreCase))
                    throw new Refusal("缺少已核验的 ChatGPT 商店路径。");
                int session;
                using (var self = Process.GetCurrentProcess()) session = self.SessionId;
                if (session < 0) throw new Refusal("无法确认当前 Windows 会话。");
                const string client = "Name = 'ChatGPT.exe'";
                string parent = "ProcessId = " + pid.ToString(CultureInfo.InvariantCulture);
                string filter = companion != null ? "(" + client + " OR " + parent + ")" : roots ? client : parent;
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
                                int id = checked((int)(uint)row["ProcessId"]);
                                bool app = roots && id != pid;
                                if (id <= 0 || (!app && id != pid))
                                    throw new Refusal("无法读取工作区进程的完整身份。");
                                string command = row["CommandLine"] as string;
                                // A missing command invalidates the entire snapshot. An app
                                // cannot be classified yet, but a known watcher must still
                                // pass the image, creation time and duplicate checks below.
                                if (String.IsNullOrWhiteSpace(command)) {
                                    pending = true;
                                    if (app) continue;
                                } else if (app && IsChild(command)) continue;
                                var created = CreationTime(row["CreationDate"] as string);
                                var imagePath = LiveImage(id, created);
                                if (app ? !WorkspaceStore.IsClientImage(expected, imagePath)
                                        : !String.Equals(imagePath, companion ?? expected, StringComparison.OrdinalIgnoreCase))
                                    throw new Refusal(app ? "ChatGPT 主实例与已核验的商店路径不符。" : Foreign);
                                var instance = new Instance {
                                    Id = id, Parent = checked((int)(uint)row["ParentProcessId"]), Session = session,
                                    Created = created, Command = command
                                };
                                if (!app && companion != null) {
                                    if (watcher != null) throw new Refusal(Foreign);
                                    watcher = instance;
                                } else {
                                    if (result != null) throw new Refusal(app ? "当前会话中有多个 ChatGPT 主实例。" : Foreign);
                                    result = instance;
                                }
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

        delegate bool WindowVisitor(IntPtr hwnd,IntPtr state);
        [DllImport("user32.dll",SetLastError=true)] static extern bool EnumWindows(WindowVisitor visit,IntPtr state);
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd,out int pid);
        [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr hwnd,uint command);
        [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
        [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd,StringBuilder name,int max);
        [DllImport("user32.dll",EntryPoint="GetWindowLongW")] static extern int GetWindowLong(IntPtr hwnd,int index);

        // Process.MainWindowHandle may be the system input indicator. Select
        // from this desktop in z-order, examining only the verified process.
        // Do not inspect titles (they may contain conversation or project names).
        static bool WorkWindow(IntPtr hwnd,int pid) {
            const int Tool=0x80, NoActivate=0x08000000;
            int owner;
            if (hwnd==IntPtr.Zero || GetWindowThreadProcessId(hwnd,out owner)==0 || owner!=pid ||
                !IsWindowVisible(hwnd) || GetWindow(hwnd,4)!=IntPtr.Zero ||
                (GetWindowLong(hwnd,-20)&(Tool|NoActivate))!=0) return false;
            var name=new StringBuilder(256);
            if (GetClassName(hwnd,name,name.Capacity)<=0) return false;
            string type=name.ToString();
            return type!="UAC_InputIndicatorOverlayWnd" && type!="IME" && type!="MSCTFIME UI";
        }

        internal static IntPtr WindowOf(Process app) {
            if (app.HasExited) throw new Refusal("原窗口已退出。");
            int pid=app.Id;
            IntPtr found=IntPtr.Zero;
            bool enumerated=EnumWindows((hwnd,state) => {
                if (!WorkWindow(hwnd,pid)) return true;
                found=hwnd;
                return false;
            },IntPtr.Zero);
            if ((!enumerated && found==IntPtr.Zero) || app.HasExited ||
                (found!=IntPtr.Zero && !WorkWindow(found,pid))) throw new Refusal("无法确认原窗口。");
            return found;
        }

        // Never use a PID as a saved window identity. A property stays on the
        // same HWND across launcher processes and disappears when it is destroyed.
        const string WindowMarker = "LeafVein.WorkWindow.v1";
        const uint Owner = 4;
        const int Style = -16, Extended = -20;
        [StructLayout(LayoutKind.Sequential)]
        struct Rect { internal int Left, Top, Right, Bottom; }
        [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr hwnd, out Rect rect);
        [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
        [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr hwnd, int command);
        [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hwnd);
        [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern bool SetProp(IntPtr hwnd, string name, IntPtr value);
        [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern IntPtr GetProp(IntPtr hwnd, string name);

        internal sealed class WindowUnavailable : IOException {
            internal const string Advice="暂时无法唤回原窗口。请从 ChatGPT 托盘打开原窗口。未启动第二个客户端。";
            internal WindowUnavailable() : base(Advice) {}
        }

        // WindowOf is also used as a read-only visibility probe. A window
        // that we are about to show must pass additional checks.
        static uint FrameThread(IntPtr hwnd, int pid) {
            int owner;
            uint thread=GetWindowThreadProcessId(hwnd,out owner);
            if (thread==0 || owner!=pid || GetWindow(hwnd,Owner)!=IntPtr.Zero) return 0;
            const uint Popup=0x80000000, Child=0x40000000, Disabled=0x08000000;
            const uint Tool=0x80, NoActivate=0x08000000, ModalFrame=1, Transparent=0x20;
            const uint Sizable=0x40000, MinimizeBox=0x20000, MaximizeBox=0x10000;
            uint style=unchecked((uint)GetWindowLong(hwnd,Style)), ex=unchecked((uint)GetWindowLong(hwnd,Extended));
            if ((style & (Popup|Child|Disabled))!=0 || (ex & (Tool|NoActivate|ModalFrame|Transparent))!=0 ||
                (style & (Sizable|MinimizeBox))!=(Sizable|MinimizeBox)) return 0;
            // A minimized window can have an empty client area. A frameless
            // Electron window can have both caption buttons but no WS_SYSMENU.
            Rect area;
            if (!IsIconic(hwnd) && (!GetClientRect(hwnd,out area) || area.Right<=area.Left || area.Bottom<=area.Top)) return 0;
            var name=new StringBuilder(256);
            if (GetClassName(hwnd,name,name.Capacity)<=0) return 0;
            return name.ToString()=="Chrome_WidgetWin_1" && (style & MaximizeBox)!=0 ? thread : 0;
        }

        static IntPtr FindFrame(int pid, bool includeMarked, out uint thread) {
            IntPtr match=IntPtr.Zero;
            uint id=0;
            bool complete=EnumWindows((hwnd,state)=>{
                uint current=FrameThread(hwnd,pid);
                if (current==0 || (!IsWindowVisible(hwnd) && (!includeMarked || GetProp(hwnd,WindowMarker)!=hwnd))) return true;
                if (match!=IntPtr.Zero) return false; // never guess between two work windows
                match=hwnd;
                id=current;
                return true;
            },IntPtr.Zero);
            thread=id;
            return complete ? match : IntPtr.Zero;
        }

        static bool UseFrame(Process app, Action reveal) {
            if (app.HasExited) return false;
            int pid=app.Id;
            uint thread;
            var hwnd=FindFrame(pid,reveal!=null,out thread);
            if (hwnd==IntPtr.Zero || app.HasExited || FrameThread(hwnd,pid)!=thread) return false;
            if (GetProp(hwnd,WindowMarker)==IntPtr.Zero &&
                (!IsWindowVisible(hwnd) || !SetProp(hwnd,WindowMarker,hwnd))) return false;
            Func<bool> original=()=>!app.HasExited && FrameThread(hwnd,pid)==thread && GetProp(hwnd,WindowMarker)==hwnd;
            if (!original()) return false;
            if (reveal==null) return true;

            if (!IsWindowVisible(hwnd)) {
                // Electron must show its own page. The verified callback returns
                // after it was visible. If the user has since closed/minimized
                // it again, never override that later action with SW_SHOW.
                reveal();
                if (!original()) return false;
                if (!IsWindowVisible(hwnd) || IsIconic(hwnd)) return true;
            } else if (IsIconic(hwnd)) {
                const int Restore=9;
                if (!original() || !ShowWindowAsync(hwnd,Restore)) return false;
                var elapsed=Stopwatch.StartNew();
                while (!IsWindowVisible(hwnd) || IsIconic(hwnd)) {
                    if (elapsed.ElapsedMilliseconds>=2000 || app.WaitForExit(40) || !original()) return false;
                }
            }
            uint again;
            if (FindFrame(pid,true,out again)!=hwnd || again!=thread || !original() ||
                !IsWindowVisible(hwnd) || IsIconic(hwnd)) return false;
            SetForegroundWindow(hwnd); // Windows decides whether this user launch may take focus.
            return true;
        }

        static bool WithWindow(Process app, Action reveal) {
            if (app==null || app.HasExited) return false;
            // Pin the original process while its thread handles the request.
            using (var process=OpenForQuery(app.Id)) {
                long birth, end, kernel, user;
                if (!GetProcessTimes(process,out birth,out end,out kernel,out user) ||
                    birth!=app.StartTime.ToFileTimeUtc() || app.HasExited) return false;
                return UseFrame(app,reveal);
            }
        }

        internal static void RememberWorkWindow(Process app) {
            // A slow or already closed app must not invalidate its startup receipt.
            try { WithWindow(app,null); }
            catch (InvalidOperationException) {}
            catch (System.ComponentModel.Win32Exception) {}
        }

        internal static void WakeWorkWindow(Process app, Action reveal) {
            if (reveal==null) throw new ArgumentNullException("reveal");
            if (!WithWindow(app,reveal)) throw new WindowUnavailable();
        }

        static bool ArgumentPath(string path) {
            if (String.IsNullOrWhiteSpace(path) || path.EndsWith(@"\", StringComparison.Ordinal) ||
                path.IndexOfAny(new[] { '"', '\r', '\n', '\0' }) >= 0) return false;
            try {
                return String.Equals(path, ImagePath(path), StringComparison.OrdinalIgnoreCase);
            } catch (Refusal) { return false; }
            catch (ArgumentException) { return false; }
            catch (NotSupportedException) { return false; }
            catch (PathTooLongException) { return false; }
        }

        internal static bool ValidBrowserId(string value) {
            return value != null && value != "." && value != ".." &&
                Regex.IsMatch(value, @"\A[A-Za-z0-9._-]{1,200}\z");
        }

        static bool IsolatedCommand(string line, string exe, string profile) {
            return ArgumentPath(profile) && Matches(line, 1, exe,
                "--remote-debugging-address=127.0.0.1", "--remote-debugging-port=9437",
                "--user-data-dir=" + profile);
        }

        static Instance ReadIsolated(string exe, string profile) {
            var root = Read(exe, 0);
            if (root != null && !IsolatedCommand(root.Command, exe, profile))
                throw new Refusal("当前 ChatGPT 主实例不属于指定的独立窗口。");
            return root;
        }

        internal static void RequireNone(string exe) {
            lock (Gate) {
                if (Read(exe, 0) != null) throw new Refusal("当前会话中已有 ChatGPT 主实例。");
                observedIsolated = null;
            }
        }

        internal static int FindIsolated(string exe, string profile) {
            lock (Gate) {
                observedIsolated = ReadIsolated(exe, profile);
                return observedIsolated == null ? 0 : observedIsolated.Id;
            }
        }

        static bool SameIsolated(Instance original, Instance current, int pid, int session, DateTime started) {
            return current != null && pid > 0 && current.Id == pid && current.Session == session &&
                SameCreation(current.Created, started) && (original == null || original.SameAs(current));
        }

        internal static void VerifyIsolated(string exe, string profile, Process app) {
            lock (Gate) {
                if (app == null || app.HasExited) throw new Refusal("原来的独立窗口已退出。");
                var started = app.StartTime.ToUniversalTime();
                int pid = app.Id, session = app.SessionId;
                var current = ReadIsolated(exe, profile);
                if (!SameIsolated(observedIsolated, current, pid, session, started) || app.HasExited)
                    throw new Refusal("独立窗口的进程身份已变化。");
                observedIsolated = current;
            }
        }

        static bool WatcherCommand(string line, string node, string injector, string active, string browserId) {
            if (!ValidBrowserId(browserId) || !ArgumentPath(node) || !ArgumentPath(injector) ||
                !ArgumentPath(active) || !node.EndsWith(@"\node.exe", StringComparison.OrdinalIgnoreCase) ||
                !injector.EndsWith(@"\injector.mjs", StringComparison.OrdinalIgnoreCase)) return false;
            var args = new[] { node, injector, "--watch", "--port", "9437", "--browser-id", browserId,
                "--theme-dir", active };
            if (Matches(line, 2, args)) return true;
            Array.Resize(ref args, args.Length + 1);
            args[args.Length - 1] = "--cold-opening";
            return Matches(line, 2, args);
        }

        static bool WatcherStart(DateTime created, DateTime started, string startedAt) {
            // WMI retains microseconds, while running.json retains every UTC tick.
            return started.Kind == DateTimeKind.Utc && SameCreation(created, started) &&
                started.ToString("o", CultureInfo.InvariantCulture) == startedAt;
        }

        internal static bool MatchesWatcher(string node, string injector, string active, string browserId, int pid, string startedAt) {
            if (pid <= 0 || !ValidBrowserId(browserId) || String.IsNullOrEmpty(startedAt)) return false;
            try {
                using (var watcher = Process.GetProcessById(pid)) {
                    if (watcher.HasExited) return false;
                    var started = watcher.StartTime.ToUniversalTime();
                    var row = Read(node, pid);
                    return row != null && row.Id == pid && row.Session == watcher.SessionId &&
                        WatcherStart(row.Created, started, startedAt) &&
                        WatcherCommand(row.Command, node, injector, active, browserId) && !watcher.HasExited;
                }
            } catch (InvalidOperationException) { return false; }
            catch (ArgumentException) { return false; }
            catch (System.ComponentModel.Win32Exception) { return false; }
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
                Instance owner;
                var root = Inspect(exe, watcher, ImagePath(node), out owner);
                if (root == null) throw new Refusal("原来的 ChatGPT 主实例已退出。");
                if (root.Id != app || root.Parent != watcher ||
                    !Matches(root.Command, 1, exe, "--remote-debugging-pipe")) throw new Refusal(Foreign);
                var args = alias ? new[] { node, entry, exe, launch, "--store-alias" }
                                 : new[] { node, entry, exe, launch };
                if (limited) {
                    Array.Resize(ref args,args.Length+1);
                    args[args.Length-1]="--limited";
                }
                if (owner == null || owner.Id != root.Parent || owner.Session != root.Session ||
                    owner.Created > root.Created || !Matches(owner.Command, 3, args)) throw new Refusal(Foreign);
                if ((observedWatcher != null && !observedWatcher.SameAs(owner)) ||
                    (observedApp != null && !observedApp.SameAs(root)))
                    throw new Refusal("原版工作区的进程身份已变化。");
                observedApp = root;
                observedWatcher = owner;
            }
        }
    }
}
