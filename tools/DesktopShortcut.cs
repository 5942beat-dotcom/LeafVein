using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Globalization;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Cryptography;
using System.Text;
using System.Web.Script.Serialization;
using Microsoft.Win32.SafeHandles;

namespace LeafVein {
    // Only the explicitly requested, separate desktop entry belongs here.
    // The shortcut manager owns replacement, restoration and removal.
    internal static partial class DesktopShortcut {
        const string Name = "ChatGPT · 叶脉.lnk";
        const string Description = "LeafVein · 叶脉主题";
        const string LegacyDescription = "LeafVein · 叶脉独立主题窗口";
        const int LinkLimit = 1048576;
        const int RecordLimit = 2097152;
        const string Changed = "入口已被改动，叶脉不会覆盖或删除它。";
        const string InvalidRecord = "无法核实快捷方式管理记录，已保留原记录和入口。";

        internal static void Create(string package, string home, string client) {
            CreateAt(package, home, client,
                Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),
                Environment.GetFolderPath(Environment.SpecialFolder.Startup,
                                          Environment.SpecialFolderOption.DoNotVerify));
        }

        static bool Same(string left, string right) {
            return String.Equals(left, right, StringComparison.OrdinalIgnoreCase);
        }

        static string FullPath(string path) {
            if (String.IsNullOrWhiteSpace(path) || path.Length < 3 || path[1] != ':' ||
                path[2] != '\\' || path.IndexOf(':', 2) >= 0)
                throw new IOException("无法确定本机目录，已停止创建桌面入口。");
            string full = Path.GetFullPath(path);
            return full.Length > 3 ? full.TrimEnd('\\') : full;
        }

        static byte[] ReadFile(string path, int limit) {
            Launcher.CheckPath(path);
            const FileAttributes blocked = FileAttributes.Directory | FileAttributes.ReparsePoint |
                FileAttributes.System | FileAttributes.Hidden | FileAttributes.Offline | FileAttributes.ReadOnly;
            if ((File.GetAttributes(path) & blocked) != 0)
                throw new IOException("文件不属于可管理的普通快捷方式或备份。");
            using (var file = File.OpenRead(path))
            using (var reader = new BinaryReader(file)) {
                long length = file.Length;
                if (length < 1 || length > limit)
                    throw new IOException("文件不属于可管理的普通快捷方式或备份。");
                byte[] bytes = reader.ReadBytes((int)length);
                if (bytes.Length != length) throw new EndOfStreamException(Changed);
                return bytes;
            }
        }

        static string Digest(string path) {
            byte[] bytes = ReadFile(path, LinkLimit);
            using (var sha = SHA256.Create())
                return BitConverter.ToString(sha.ComputeHash(bytes)).Replace("-", "");
        }

        // Late binding avoids a Windows Script Host interop assembly dependency.
        static object Member(object instance, string name, BindingFlags operation, params object[] values) {
            return instance.GetType().InvokeMember(name, operation, null, instance, values);
        }

        static string Get(object link, string name) {
            return Convert.ToString(Member(link, name, BindingFlags.GetProperty), CultureInfo.InvariantCulture);
        }

        static void WithLink(string path, Action<object> use) {
            object shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell", true));
            try {
                object link = Member(shell, "CreateShortcut", BindingFlags.InvokeMethod, path);
                try {
                    if (!Same(Get(link, "FullName"), path)) throw new IOException("快捷方式位置与预期不一致。");
                    use(link);
                } finally { Marshal.ReleaseComObject(link); }
            } finally { Marshal.ReleaseComObject(shell); }
        }

        // Match Get-LeafLinkType for an already digest-checked v1 entry. Historical
        // targets are recognized solely to leave an existing managed link alone.
        static bool Managed(object link, string launcher, string target) {
            string description = Get(link, "Description");
            if (description != Description && description != LegacyDescription) return false;
            string actual = Get(link, "TargetPath");
            string arguments = Get(link, "Arguments");
            if (String.IsNullOrEmpty(arguments))
                return Same(actual, launcher) || (File.Exists(target) && Same(actual, target));
            string entry = Path.Combine(Path.GetDirectoryName(launcher), @"engine\Desktop.ps1");
            Launcher.CheckPath(entry);
            string host = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System),
                                       @"WindowsPowerShell\v1.0\powershell.exe");
            return File.Exists(entry) && File.Exists(host) && Same(actual, host) &&
                arguments == "-NoLogo -NoProfile -STA -WindowStyle Hidden -File \"" + entry + "\"";
        }

        static void CheckExisting(string record, string path, string launcher, string target) {
            byte[] bytes = ReadFile(record, RecordLimit);
            Dictionary<string, object> saved;
            try {
                var json = new JavaScriptSerializer { MaxJsonLength = RecordLimit, RecursionLimit = 4 };
                saved = json.DeserializeObject(new UTF8Encoding(false, true).GetString(bytes))
                    as Dictionary<string, object>;
            } catch (ArgumentException error) { throw new InvalidDataException(InvalidRecord, error); }
              catch (InvalidOperationException error) { throw new InvalidDataException(InvalidRecord, error); }
            object version, savedPath, owner, digest;
            if (saved == null || !saved.TryGetValue("Version", out version) || !Object.Equals(version, 1) ||
                !saved.TryGetValue("Path", out savedPath) || !saved.TryGetValue("Launcher", out owner) ||
                !saved.TryGetValue("Digest", out digest)) throw new InvalidDataException(InvalidRecord);
            if (!Same(savedPath as string, path))
                throw new IOException("快捷方式位置与原记录不一致，已保留原记录。请回到原位置核对并移除。");
            if (!Same(owner as string, launcher))
                throw new IOException("此入口当前由其他叶脉目录管理，叶脉不会自动改写。请先回原目录运行 Shortcut.cmd 移除旧入口。");
            if (!File.Exists(path)) throw new IOException("入口已被移走或删除，原记录已保留。");
            if (Digest(path) != (digest as string)) throw new IOException(Changed);
            WithLink(path, link => {
                if (!Managed(link, launcher, target)) throw new IOException(Changed);
            });
        }

        static void VerifyNew(string path, string package, string target, string client) {
            WithLink(path, link => {
                string icon = Get(link, "IconLocation");
                int comma = icon.LastIndexOf(',');
                if (!Same(Get(link, "TargetPath"), target) || !String.IsNullOrEmpty(Get(link, "Arguments")) ||
                    Get(link, "WindowStyle") != "1" || !Same(Get(link, "WorkingDirectory"), package) ||
                    Get(link, "Description") != Description || comma <= 0 ||
                    !Same(icon.Substring(0, comma), client) || icon.Substring(comma + 1).Trim() != "0")
                    throw new IOException("无法校验新快捷方式。");
            });
        }

        // Roll back the exact file we created while its handle is still exclusive.
        // A pathname-based delete after closing could remove another writer's record.
        [DllImport("kernel32.dll", SetLastError = true)]
        static extern bool SetFileInformationByHandle(SafeFileHandle file, int infoClass,
                                                       ref int disposition, uint size);

        static void Publish(string record, byte[] bytes, string temp, string path, string digest) {
            Launcher.CheckPath(record);
            using (var file = new FileStream(record, FileMode.CreateNew,
                FileSystemRights.Write | FileSystemRights.Delete, FileShare.None, 4096, FileOptions.None)) {
                try {
                    file.Write(bytes, 0, bytes.Length);
                    file.Flush(true);
                    Launcher.CheckPath(path);
                    if (Digest(temp) != digest) throw new IOException("新的快捷方式已改变，已停止操作。");
                    File.Move(temp, path);
                } catch {
                    const int FileDispositionInfo = 4;
                    int remove = 1;
                    if (!SetFileInformationByHandle(file.SafeFileHandle, FileDispositionInfo, ref remove, sizeof(int)))
                        throw new IOException("创建入口失败，无法撤销本次管理记录，请保留现场。",
                                              new Win32Exception(Marshal.GetLastWin32Error()));
                    throw;
                }
            }
        }

        // Private so the package test can supply isolated folders through reflection.
        // No command line, preference or environment override selects a desktop.
        static void CreateAt(string package, string home, string client, string desktop, string startup) {
            package = FullPath(package);
            home = FullPath(home);
            desktop = FullPath(desktop);
            startup = FullPath(startup);
            string path = Path.Combine(desktop, Name);
            string store = Path.Combine(home, "shortcuts-v1");
            string record = Path.Combine(store, "Desktop-LeafVein.json");
            string launcher = Path.Combine(package, "Start.cmd");
            string target = Path.Combine(package, "LeafVein.exe");
            Launcher.CheckPath(path);
            Launcher.CheckPath(record);
            Launcher.CheckPath(launcher);
            Launcher.CheckPath(target);
            if (!Directory.Exists(desktop) || (desktop.TrimEnd('\\') + "\\").StartsWith(
                startup.TrimEnd('\\') + "\\", StringComparison.OrdinalIgnoreCase))
                throw new IOException("系统目录不可用，或指向登录启动目录。");
            if (File.Exists(record)) {
                CheckExisting(record, path, launcher, target);
                return;
            }
            if (Directory.Exists(record)) throw new IOException(InvalidRecord);
            if (File.Exists(path) || Directory.Exists(path))
                throw new IOException("已有同名文件，无法确认归属，叶脉不会覆盖它。");
            if (!File.Exists(launcher)) throw new IOException("找不到叶脉发行目录中的 Start.cmd。");
            if (!File.Exists(target)) throw new IOException("未找到叶脉启动器，请重新解压完整包。");
            // WorkspaceStore has verified the registered Store root, including any
            // registered volume junction. Its app directory and image must be direct.
            if (String.IsNullOrEmpty(client) || !client.EndsWith(@"\app\ChatGPT.exe", StringComparison.OrdinalIgnoreCase) ||
                !Same(FullPath(client), client) || !File.Exists(client) ||
                (File.GetAttributes(Path.GetDirectoryName(client)) & FileAttributes.ReparsePoint) != 0 ||
                (File.GetAttributes(client) & FileAttributes.ReparsePoint) != 0)
                throw new IOException("无法验证商店版 ChatGPT 的安装与签名。");

            string temp = Path.Combine(desktop, "LeafVein-" + Guid.NewGuid().ToString("N") + ".lnk");
            Launcher.CheckPath(temp);
            bool reserved = false;
            string digest = null;
            try {
                WithLink(temp, link => {
                    Member(link, "TargetPath", BindingFlags.SetProperty, target);
                    Member(link, "Arguments", BindingFlags.SetProperty, "");
                    Member(link, "WindowStyle", BindingFlags.SetProperty, 1);
                    Member(link, "WorkingDirectory", BindingFlags.SetProperty, package);
                    Member(link, "IconLocation", BindingFlags.SetProperty, client + ",0");
                    Member(link, "Description", BindingFlags.SetProperty, Description);
                    // WScript.Save overwrites its destination. Reserve a fresh name
                    // only after CreateShortcut has initialized the unsaved object.
                    using (File.Open(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None)) {
                        reserved = true;
                    }
                    Launcher.CheckPath(temp);
                    Member(link, "Save", BindingFlags.InvokeMethod);
                });
                digest = Digest(temp);
                VerifyNew(temp, package, target, client);
                var saved = new {
                    Version = 1, Path = path, Launcher = launcher, Digest = digest,
                    OriginalDigest = "", Original = ""
                };
                byte[] bytes = Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(saved));
                Launcher.CheckPath(record);
                Directory.CreateDirectory(store);
                Launcher.CheckPath(launcher);
                Launcher.CheckPath(target);
                if (!File.Exists(launcher) || !File.Exists(target))
                    throw new IOException("启动文件已改变，已停止创建桌面入口。");
                Publish(record, bytes, temp, path, digest);
                reserved = false;
            } finally {
                if (reserved) {
                    Launcher.CheckPath(temp);
                    if (File.Exists(temp) && (digest == null || Digest(temp) == digest)) File.Delete(temp);
                }
            }
        }
    }
}
