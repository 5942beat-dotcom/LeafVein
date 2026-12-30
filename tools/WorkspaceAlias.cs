using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32.SafeHandles;

namespace LeafVein {
    // Only the OS-created AppExecLink registered for this exact Store application.
    // Never search PATH, follow a generic link, or accept a path from a request.
    internal sealed class WorkspaceAlias : IDisposable {
        internal const string Family = "OpenAI.Codex_2p2nqsd0c76g0";
        internal const string App = Family + "!App";
        internal const string Name = "chatgpt-desktop.exe";
        internal readonly string FileName;
        readonly SafeFileHandle file, directory;
        const uint Reparse = 0x00200000, DirectoryFlag = 0x02000000;
        const uint AppExecLink = 0x8000001b, ReadReparse = 0x900a8;

        [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
        static extern SafeFileHandle CreateFile(string name, uint access, FileShare share,
            IntPtr attributes, FileMode mode, uint flags, IntPtr template);
        [DllImport("kernel32.dll", SetLastError=true)]
        static extern bool DeviceIoControl(SafeFileHandle handle, uint operation, IntPtr input,
            int inLength, [Out] byte[] output, int capacity, out int count, IntPtr overlapped);
        [DllImport("kernel32.dll", CharSet=CharSet.Unicode, ExactSpelling=true)]
        static extern int GetPackageFullName(SafeProcessHandle handle, ref uint length, StringBuilder value);
        [DllImport("kernel32.dll", CharSet=CharSet.Unicode, ExactSpelling=true)]
        static extern int GetApplicationUserModelId(SafeProcessHandle handle, ref uint length, StringBuilder value);

        internal const string RegistrationAdvice = "未能核实 ChatGPT 的商店入口。请检查系统的「应用执行别名」中是否启用了 " +
            Name + "，或先从开始菜单使用原版。";
        internal sealed class NotRegistered : IOException {
            internal NotRegistered() : base(RegistrationAdvice) {}
        }

        // Prefer package activation for features that require the main app's identity.
        // A disabled/missing link may use the previously verified direct route. An
        // invalid registration, linked parent or changed install must still stop us.
        internal static WorkspaceAlias Preferred(string exe) {
            try { return new WorkspaceAlias(exe); }
            catch (NotRegistered) { return null; }
        }

        static bool IsApp(string value) {
            // Only the family is case-insensitive. Keep the manifest's App ID exact.
            return String.Equals(value, App, StringComparison.OrdinalIgnoreCase) &&
                value.EndsWith("!App", StringComparison.Ordinal);
        }

        // The AppExecLink payload is version-dependent. Fail closed on unknown layouts.
        internal static bool Matches(byte[] data, int length, string exe) {
            if (length < 16 || length > data.Length || length % 2 != 0 ||
                BitConverter.ToUInt32(data, 0) != AppExecLink ||
                BitConverter.ToUInt16(data, 4) != length - 8 || BitConverter.ToUInt32(data, 8) != 3)
                return false;
            string[] fields = Encoding.Unicode.GetString(data, 12, length - 12).Split('\0');
            return fields.Length == 5 && String.Equals(fields[0], Family, StringComparison.OrdinalIgnoreCase) &&
                IsApp(fields[1]) &&
                String.Equals(fields[2], exe, StringComparison.OrdinalIgnoreCase) &&
                fields[3] == "0" && fields[4] == "";
        }

        internal WorkspaceAlias(string exe) {
            if (!WorkspaceStore.DeclaresAlias(exe)) throw new NotRegistered();
            string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            if (String.IsNullOrEmpty(local)) throw new NotRegistered();
            // Use the user-enabled alias. A package-specific entry must not
            // silently override a disabled or reassigned alias.
            var parent = Path.Combine(local, "Microsoft", "WindowsApps");
            Launcher.CheckPath(parent);
            FileName = Path.Combine(parent, Name);
            // Hold the folder and the reparse point during activation, not the destination image.
            directory = CreateFile(parent, 0x80, FileShare.ReadWrite, IntPtr.Zero, FileMode.Open,
                DirectoryFlag | Reparse, IntPtr.Zero);
            try {
                if (directory.IsInvalid) throw new NotRegistered();
                Launcher.CheckPath(parent);
                file = CreateFile(FileName, 0x80, FileShare.Read, IntPtr.Zero, FileMode.Open, Reparse, IntPtr.Zero);
                var data = new byte[16384];
                int count;
                if (file.IsInvalid || !DeviceIoControl(file, ReadReparse, IntPtr.Zero, 0, data,
                    data.Length, out count, IntPtr.Zero) || !Matches(data, count, exe))
                    throw new NotRegistered();
            } catch { Dispose(); throw; }
        }

        internal static bool HasIdentity(Process child, string exe) {
            uint n = 256, m = 256;
            var package = new StringBuilder((int)n);
            var id = new StringBuilder((int)m);
            var installed = Directory.GetParent(Path.GetDirectoryName(exe)).Name;
            using (var process = WorkspaceProcesses.OpenForQuery(child.Id)) {
                int result = GetPackageFullName(process, ref n, package);
                if (result == 15700) return false; // APPMODEL_ERROR_NO_PACKAGE
                if (result != 0 ||
                    !String.Equals(package.ToString(), installed, StringComparison.OrdinalIgnoreCase))
                    throw new IOException("商店程序包身份不符，未接管窗口。诊断码 LV-W-IDENTITY");
                result = GetApplicationUserModelId(process, ref m, id);
                if (result == 15703) return false; // APPMODEL_ERROR_NO_APPLICATION
                if (result != 0 || !IsApp(id.ToString()))
                    throw new IOException("无法核实商店主应用身份，未接管窗口。诊断码 LV-W-IDENTITY");
                return true;
            }
        }

        public void Dispose() {
            if (file != null) file.Dispose();
            if (directory != null) directory.Dispose();
        }
    }
}
