// A small STA message pump, scoped to one verified profile owner. No global hooks.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

namespace LeafVein {
    // Windows can still map the unpackaged process ID to a link under an older
    // WindowsApps directory. Use the installed Store identity on this HWND only.
    internal static class WindowIdentity {
        [StructLayout(LayoutKind.Sequential)]
        struct PropertyKey { internal Guid fmtid; internal int id; }
        [StructLayout(LayoutKind.Explicit, Size=24)] // PROPVARIANT, Windows x64
        struct Value {
            [FieldOffset(0)] internal ushort type;
            [FieldOffset(8)] internal IntPtr text;
        }
        [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface IPropertyStore {
            void GetCount(out int count);
            void GetAt(int index, out PropertyKey key);
            void GetValue(ref PropertyKey key, out Value value);
            void SetValue(ref PropertyKey key, ref Value value);
            void Commit();
        }
        [DllImport("shell32")] static extern int SHGetPropertyStoreForWindow(IntPtr hwnd, ref Guid iid, out IPropertyStore store);
        [DllImport("ole32")] static extern int PropVariantClear(ref Value value);

        internal static bool Change(IntPtr hwnd, string id, bool remove) {
            var iid = typeof(IPropertyStore).GUID;
            IPropertyStore store;
            if (SHGetPropertyStoreForWindow(hwnd, ref iid, out store) < 0) return false;
            var key = new PropertyKey { fmtid = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), id = 5 };
            Value old = new Value(), next = new Value();
            try {
                store.GetValue(ref key, out old);
                if (remove) {
                    if (old.type != 31 || Marshal.PtrToStringUni(old.text) != id) return false;
                } else {
                    if (old.type != 0) return false; // Never replace an explicit ID set by the app.
                    next.type = 31; // VT_LPWSTR
                    next.text = Marshal.StringToCoTaskMemUni(id);
                }
                store.SetValue(ref key, ref next);
                return true;
            } catch (COMException) {
                // A window can disappear between the owner check and GetValue.
                return false;
            } finally {
                PropVariantClear(ref old);
                PropVariantClear(ref next);
                Marshal.ReleaseComObject(store);
            }
        }
    }

    internal sealed class TrialWindow : IDisposable {
        [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr h, out int pid);
        [DllImport("user32")] static extern bool IsWindowVisible(IntPtr h);
        [DllImport("user32")] static extern bool IsWindowEnabled(IntPtr h);
        [DllImport("user32")] static extern bool IsIconic(IntPtr h);
        [DllImport("user32")] static extern bool IsZoomed(IntPtr h);
        [DllImport("user32")] static extern bool ShowWindowAsync(IntPtr h, int cmd);
        [DllImport("user32")] static extern bool SetForegroundWindow(IntPtr h);
        readonly Process owner;
        readonly string appId;
        IntPtr window;
        bool hidden, zoomed, applied;

        internal TrialWindow(Process owner, string appId) {
            this.owner = owner;
            this.appId = appId;
        }
        bool Matches() {
            int pid;
            return window != IntPtr.Zero && !owner.HasExited &&
                GetWindowThreadProcessId(window, out pid) != 0 && pid == owner.Id;
        }
        internal void Refresh() {
            if (Matches() || owner.HasExited) return;
            hidden = applied = false;
            owner.Refresh();
            window = owner.MainWindowHandle;
            if (Matches()) applied = WindowIdentity.Change(window, appId, false);
        }
        internal bool Visible { get { return Matches() && IsWindowVisible(window); } }
        internal bool CanHide { get { return Visible && IsWindowEnabled(window); } }
        internal string State {
            get { return !Visible ? "后台运行" : IsIconic(window) ? "已最小化" : "窗口已打开"; }
        }
        internal void Hide() {
            if (!CanHide) return;
            zoomed = IsZoomed(window);
            hidden = ShowWindowAsync(window, 0);
        }
        internal bool Show() {
            if (!Matches() || (!hidden && !IsWindowVisible(window))) return false;
            if (IsIconic(window)) ShowWindowAsync(window, 9);
            else if (hidden) ShowWindowAsync(window, zoomed ? 3 : 5);
            hidden = false;
            SetForegroundWindow(window);
            return true;
        }
        public void Dispose() {
            if (hidden) Show();
            if (applied && Matches()) WindowIdentity.Change(window, appId, true);
        }
    }

    public sealed class ShellHost : NativeWindow, IDisposable {
        [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
        struct NotifyData {
            public int size;
            public IntPtr hwnd;
            public int id, flags, callback;
            public IntPtr icon;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst=128)] public string tip;
            public int state, stateMask;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst=256)] public string info;
            public int version;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst=64)] public string title;
            public int infoFlags;
            public Guid guid;
            public IntPtr balloon;
        }
        [DllImport("shell32", CharSet=CharSet.Unicode)] static extern int SHDefExtractIcon(string path, int index, int flags, out IntPtr large, IntPtr small, int size);
        [DllImport("user32")] static extern bool DestroyIcon(IntPtr icon);
        [DllImport("shell32", CharSet=CharSet.Unicode)] static extern bool Shell_NotifyIcon(int op, ref NotifyData data);
        [DllImport("user32", CharSet=CharSet.Unicode)] static extern int RegisterWindowMessage(string name);
        [DllImport("user32")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr ctx);
        [DllImport("user32")] static extern IntPtr CreatePopupMenu();
        [DllImport("user32", CharSet=CharSet.Unicode)] static extern bool AppendMenu(IntPtr menu, int flags, int id, string label);
        [DllImport("user32")] static extern bool SetMenuDefaultItem(IntPtr menu, int item, bool byPosition);
        [DllImport("user32")] static extern int TrackPopupMenuEx(IntPtr menu, int flags, int x, int y, IntPtr hwnd, IntPtr extra);
        [DllImport("user32")] static extern bool DestroyMenu(IntPtr menu);
        [DllImport("user32")] static extern bool SetForegroundWindow(IntPtr hwnd);
        [DllImport("user32")] static extern bool PostMessage(IntPtr hwnd, int msg, IntPtr w, IntPtr l);
        const int Notify = 0x8001, Wake = 0x8002, End = 0x8003;
        const int Add = 0, Modify = 1, Delete = 2, SetVersion = 4;
        readonly int taskbarCreated = RegisterWindowMessage("TaskbarCreated");
        readonly System.Windows.Forms.Timer timer = new System.Windows.Forms.Timer();
        readonly Process owner;
        readonly TrialWindow window;
        readonly Action reopen, quit;
        NotifyData data;
        RegisteredWaitHandle wake;
        bool registered, menuOpen;
        int failures;

        readonly string file;
        // The ZIP can move. Use HWND + uID rather than binding a notification
        // GUID to the executable's first installation directory.
        internal const int TrayId = 0x4c56;
        static IntPtr LoadTrayIcon(string file) {
            int size = SystemInformation.SmallIconSize.Width;
            // Use ChatGPT's own unplated light/dark glyph, as in the taskbar.
            // Older packages may only have the default executable resource.
            try {
                var root = Directory.GetParent(Path.GetDirectoryName(file));
                bool light = Object.Equals(1, Microsoft.Win32.Registry.GetValue(
                    @"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize", "SystemUsesLightTheme", 1));
                string variant = light ? "lightunplated" : "unplated";
                foreach (int px in new int[] {16,20,24,30,32,36,40,44,48,60,64,80,96,256}) {
                    if (px < size || root == null) continue;
                    string path = Path.Combine(root.FullName, "assets", "Square44x44Logo.targetsize-" + px + "_altform-" + variant + ".png");
                    if (!File.Exists(path)) continue;
                    using (var glyph = new Bitmap(path)) return glyph.GetHicon();
                }
            } catch (IOException) { }
              catch (UnauthorizedAccessException) { }
              catch (ArgumentException) { }
            IntPtr icon;
            if (SHDefExtractIcon(file, 0, 0, out icon, IntPtr.Zero, size) != 0 || icon == IntPtr.Zero)
                throw new InvalidOperationException("无法读取 ChatGPT 原版应用图标。");
            return icon;
        }
        internal ShellHost(Process owner, string file, string appId, Action reopen, Action quit) {
            this.owner = owner;
            this.file = file;
            this.reopen = reopen;
            this.quit = quit;
            window = new TrialWindow(owner, appId);
            data = new NotifyData { size = Marshal.SizeOf(typeof(NotifyData)), id = TrayId,
                flags = 0x01 | 0x02 | 0x04 | 0x80, callback = Notify,
                icon = LoadTrayIcon(file), version = 4 };
        }
        void UpdateTray() {
            string status = "叶脉 · " + window.State + "\n单击显示窗口，右键打开菜单";
            if (registered && data.tip == status) return;
            data.tip = status;
            if (registered && Shell_NotifyIcon(Modify, ref data)) return;
            registered = Shell_NotifyIcon(Add, ref data);
            if (registered && !Shell_NotifyIcon(SetVersion, ref data)) {
                Shell_NotifyIcon(Delete, ref data);
                registered = false;
            }
            if (registered) failures = 0;
            else if (++failures >= 6) Application.ExitThread();
        }
        void Tick(object sender, EventArgs e) {
            if (owner.HasExited) { Application.ExitThread(); return; }
            window.Refresh();
            UpdateTray();
            timer.Interval = registered ? 2000 : 1000;
        }
        void Popup(IntPtr point) {
            if (menuOpen || owner.HasExited) return;
            int x = unchecked((short)point.ToInt64()), y = unchecked((short)(point.ToInt64() >> 16));
            if (x == -1 && y == -1) { var mouse = Cursor.Position; x = mouse.X; y = mouse.Y; }
            IntPtr menu = CreatePopupMenu();
            if (menu == IntPtr.Zero) return;
            menuOpen = true;
            int selected;
            try {
                AppendMenu(menu, 1, 0, "叶脉   ·   " + window.State);
                AppendMenu(menu, 0x800, 0, null);
                AppendMenu(menu, 0, 1, "显示叶脉(&O)");
                AppendMenu(menu, window.CanHide ? 0 : 1, 2, "收起到托盘(&H)");
                AppendMenu(menu, 0x800, 0, null);
                AppendMenu(menu, 0, 3, "退出叶脉(&X)…");
                SetMenuDefaultItem(menu, 1, false);
                SetForegroundWindow(Handle);
                // TPM_RETURNCMD | TPM_RIGHTBUTTON | TPM_BOTTOMALIGN | TPM_RIGHTALIGN
                selected = TrackPopupMenuEx(menu, 0x12a, x, y, Handle, IntPtr.Zero);
                PostMessage(Handle, 0, IntPtr.Zero, IntPtr.Zero);
            } finally {
                menuOpen = false;
                DestroyMenu(menu);
            }
            Choose(selected);
        }
        internal void Choose(int action) {
            if (owner.HasExited) return;
            if (action == 1 && !window.Show()) reopen();
            if (action == 2) window.Hide();
            if (action == 3) quit();
            timer.Interval = 200;
        }
        protected override void WndProc(ref Message m) {
            if (m.Msg == Notify) {
                int code = (int)(m.LParam.ToInt64() & 0xffff);
                if (code == 0x400 || code == 0x401) Choose(1); // NIN_SELECT / NIN_KEYSELECT
                if (code == 0x7b) Popup(m.WParam); // WM_CONTEXTMENU
                return;
            }
            if (m.Msg == Wake) { window.Show(); return; }
            if (m.Msg == End || m.Msg == 0x10) {
                if (menuOpen) PostMessage(Handle, 0x1f, IntPtr.Zero, IntPtr.Zero);
                Application.ExitThread();
                return;
            }
            if (m.Msg == 0x031a && registered && File.Exists(file)) { // WM_THEMECHANGED
                IntPtr previous = data.icon;
                data.icon = LoadTrayIcon(file);
                data.tip = null;
                UpdateTray();
                DestroyIcon(previous);
            }
            if (m.Msg == taskbarCreated) {
                registered = false;
                failures = 0;
                UpdateTray();
                return;
            }
            base.WndProc(ref m);
        }
        void OwnerExited(object sender, EventArgs e) {
            PostMessage(Handle, End, IntPtr.Zero, IntPtr.Zero);
        }
        internal void Start(EventWaitHandle signal) {
            CreateHandle(new CreateParams { Caption = "LeafVein.Tray." + owner.Id, Style = unchecked((int)0x80000000), ExStyle = 0x80 });
            data.hwnd = Handle;
            owner.Exited += OwnerExited;
            owner.EnableRaisingEvents = true;
            if (owner.HasExited) return;
            wake = ThreadPool.RegisterWaitForSingleObject(signal, delegate {
                PostMessage(Handle, Wake, IntPtr.Zero, IntPtr.Zero);
            }, null, Timeout.Infinite, false);
            window.Refresh();
            UpdateTray();
            timer.Tick += Tick;
            timer.Interval = 300;
            timer.Start();
        }
        public void Dispose() {
            owner.Exited -= OwnerExited;
            if (wake != null) wake.Unregister(null);
            timer.Dispose();
            if (registered) Shell_NotifyIcon(Delete, ref data);
            window.Dispose();
            DestroyIcon(data.icon);
            if (Handle != IntPtr.Zero) DestroyHandle();
        }
        public static void Run(Process owner, string file, string appId, Action reopen, Action quit, EventWaitHandle signal) {
            var old = SetThreadDpiAwarenessContext((IntPtr)(-4));
            try {
                using (var host = new ShellHost(owner, file, appId, reopen, quit)) {
                    host.Start(signal);
                    if (!owner.HasExited) Application.Run();
                    if (host.failures >= 6) throw new InvalidOperationException("Windows 未能创建叶脉托盘图标。");
                }
            } finally { if (old != IntPtr.Zero) SetThreadDpiAwarenessContext(old); }
        }
    }
}
