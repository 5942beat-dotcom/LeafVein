using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Text;
using Microsoft.Win32.SafeHandles;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Security.Cryptography.X509Certificates;
using System.Xml;
using System.Xml.Linq;
using Windows.ApplicationModel;
using Windows.Management.Deployment;

namespace LeafVein {
    internal static class WorkspaceStore {
        const string Family = "OpenAI.Codex_2p2nqsd0c76g0";
        const string Client = @"app\ChatGPT.exe";
        const string EntryPoint = "Windows.FullTrustApplication";
        const string Alias = "chatgpt-desktop.exe";
        static readonly XNamespace Foundation = "http://schemas.microsoft.com/appx/manifest/foundation/windows10";
        static readonly XNamespace Uap = "http://schemas.microsoft.com/appx/manifest/uap/windows10";
        static readonly XNamespace Uap3 = Uap.NamespaceName + "/3";
        static readonly XNamespace Uap5 = Uap.NamespaceName + "/5";
        static readonly XNamespace Desktop = "http://schemas.microsoft.com/appx/manifest/desktop/windows10";

        static bool Same(string left, string right) {
            return String.Equals(left, right, StringComparison.OrdinalIgnoreCase);
        }

        static bool LocalFile(string path) {
            return path != null && path.Length > 3 && path[1] == ':' && path[2] == '\\' &&
                path.IndexOf(':', 2) < 0 && path.IndexOf('\0') < 0 && Same(path, Path.GetFullPath(path)) &&
                (File.GetAttributes(path) & (FileAttributes.Directory | FileAttributes.ReparsePoint)) == 0;
        }

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern SafeFileHandle CreateFile(string name, uint access, FileShare share,
            IntPtr security, FileMode mode, uint flags, IntPtr template);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern uint GetFinalPathNameByHandle(SafeFileHandle handle, StringBuilder path, uint size, uint flags);

        static string FinalPath(string path) {
            // Metadata only. Follow the registered root so Windows resolves its
            // real target. Never accept a UNC, device or unmapped volume path.
            using (var handle = CreateFile(path, 0, FileShare.ReadWrite | FileShare.Delete, IntPtr.Zero,
                                            FileMode.Open, 0x02000000, IntPtr.Zero)) {
                if (handle.IsInvalid) throw new Win32Exception(Marshal.GetLastWin32Error());
                return HandlePath(handle);
            }
        }

        static string HandlePath(SafeFileHandle handle) {
            var text = new StringBuilder(32768);
            uint length = GetFinalPathNameByHandle(handle, text, (uint)text.Capacity, 0);
            if (length == 0) throw new Win32Exception(Marshal.GetLastWin32Error());
            if (length >= text.Capacity || !text.ToString().StartsWith(@"\\?\", StringComparison.Ordinal))
                throw new InvalidDataException();
            string result = text.ToString(4, (int)length - 4);
            if (result.Length < 4 || result[1] != ':' || result[2] != '\\' || result.IndexOf(':', 2) >= 0 ||
                !Same(Path.GetFullPath(result), result) || new DriveInfo(result.Substring(0,3)).DriveType != DriveType.Fixed)
                throw new InvalidDataException();
            return result;
        }

        internal enum RootCheck { None, Target, Volume, Registration, Contents }

        static string VerifyStoreRoot(string root, string fullName, out RootCheck check) {
            // A directory named WindowsApps is not proof. The final directory
            // must be the precise package on an online volume where Windows
            // also registers that package for the current user.
            check = RootCheck.Target;
            string resolved = FinalPath(root);
            if (!Same(Path.GetFileName(root), fullName) || !Same(Path.GetFileName(resolved), fullName))
                throw new InvalidDataException();
            check = RootCheck.Volume;
            foreach (var volume in new PackageManager().FindPackageVolumes()) {
                if (volume.IsOffline) continue;
                var store = volume.PackageStorePath;
                if (String.IsNullOrEmpty(store) || !Same(Path.GetFileName(store.TrimEnd('\\')), "WindowsApps") ||
                    !Same(Path.Combine(store, fullName), resolved)) continue;
                check = RootCheck.Registration;
                var installed = volume.FindPackageForUser(String.Empty, fullName).SingleOrDefault();
                if (installed == null || !Same(installed.Id.FullName, fullName) ||
                    !Same(installed.InstalledLocation.Path, root)) continue;
                check = RootCheck.Contents;
                if (!Same(FinalPath(Path.Combine(root, "app")), Path.Combine(resolved, "app")) ||
                    !Same(FinalPath(Path.Combine(root, Client)), Path.Combine(resolved, Client)) ||
                    !Same(FinalPath(Path.Combine(root, "AppxManifest.xml")), Path.Combine(resolved, "AppxManifest.xml")))
                    throw new InvalidDataException();
                check = RootCheck.None;
                return resolved;
            }
            throw new InvalidDataException();
        }

        // A Store junction may cause Windows to report a resolved image path.
        // Only the freshly verified registration may supply that second name.
        internal static bool IsClientImage(string expected, string image) {
            if (Same(image, expected)) return true;
            try {
                return (File.GetAttributes(Path.GetDirectoryName(Path.GetDirectoryName(expected))) &
                        FileAttributes.ReparsePoint) != 0 && Same(Resolve(), expected) && Same(FinalPath(expected), image);
            } catch (Exception) { return false; }
        }

        static bool TargetsClient(XElement element) {
            var value = (string)element.Attribute("Executable");
            return value != null && Same(value.Replace('/', '\\'), Client);
        }

        static bool Matches(XElement app, string id, string name) {
            return (string)app.Attribute("Id") == id && TargetsClient(app) &&
                (string)app.Attribute("EntryPoint") == EntryPoint &&
                (string)app.Elements(Uap + "VisualElements").Single().Attribute("DisplayName") == name;
        }

        const int AccessDeniedHResult = unchecked((int)0x80070005);
        const string SignatureStage = "文件的嵌入式 Authenticode 签名";

        static bool DeniedStatus(int status) {
            return status == 5 || status == AccessDeniedHResult;
        }

        internal static bool AccessDenied(Exception error) {
            for (var cause = error; cause != null; cause = cause.InnerException) {
                var native = cause as System.ComponentModel.Win32Exception;
                if (Object.Equals(cause.Data["AccessDenied"], true) ||
                    cause is UnauthorizedAccessException || cause is System.Security.SecurityException ||
                    cause.HResult == AccessDeniedHResult || (native != null && DeniedStatus(native.NativeErrorCode)))
                    return true;
            }
            return false;
        }

        // Only fixed stage names reach the launcher. Native errors can contain private paths.
        static InvalidOperationException Problem(string text, string code, Exception cause = null, bool denied = false) {
            var error = new InvalidOperationException(text);
            error.Data["StoreCode"] = "LV-STORE-" + code;
            if (denied) error.Data["AccessDenied"] = true;
            if (cause != null) error.Data["SystemResult"] = cause.GetBaseException().HResult;
            return error;
        }

        static InvalidOperationException Failure(string stage, bool denied, Exception cause = null) {
            string code = stage == SignatureStage ? "SIGNATURE" :
                stage == "商店版 ChatGPT 注册信息" ? "REGISTRATION" :
                stage == "商店版 ChatGPT 应用清单" ? "MANIFEST" :
                stage == "商店版 ChatGPT 应用文件" ? "FILES" : "ROOT";
            return Problem(stage + "验证失败。" + (denied ? "读取权限不足，" : "") + "已停止操作。",
                code, cause, denied);
        }

        static string FieldCode(string field) {
            switch (field) {
                case "Name": return "NAME";
                case "FamilyName": return "FAMILY";
                case "FullName": return "FULLNAME";
                case "Architecture": return "ARCH";
                case "IsDevelopmentMode": return "DEVELOPMENT";
                case "SignatureKind": return "KIND";
                case "Status": return "STATUS";
                case "Status.VerifyIsOK()": return "HEALTH";
                case "Publisher": return "PUBLISHER";
                case "Version": return "VERSION";
                default: return "IDENTITY";
            }
        }

        static T MainPackage<T>(Func<IEnumerable<T>> find) {
            T[] candidates;
            try {
                // Include deferred enumeration in the error boundary. Two matches already rule out uniqueness.
                candidates = find().Take(2).ToArray();
            } catch (Exception error) {
                throw Failure("商店版 ChatGPT 注册信息", AccessDenied(error), error);
            }
            if (candidates.Length == 0)
                throw Problem("未找到为当前用户注册的商店版 ChatGPT 主包。请通过 Microsoft Store 安装或更新 x64 版 ChatGPT 后重试。", "ABSENT");
            if (candidates.Length != 1)
                throw Problem("商店版 ChatGPT 验证失败。当前用户有多个主包，无法确定唯一入口，已停止操作。", "AMBIGUOUS");
            return candidates[0];
        }

        // No registry values, paths or native exception messages reach the notice.
        // A value mismatch is not an OS failure and has no HRESULT.
        static T IdentityField<T>(string field, Func<T> read, Predicate<T> valid, string reason) {
            const string prefix = "商店版 ChatGPT 主包身份验证失败。";
            T value;
            try {
                value = read();
            } catch (Exception error) {
                var cause = error.GetBaseException();
                throw Problem(prefix + (AccessDenied(error) ? "读取权限不足。" : "") +
                    "\n" + field + " 读取异常（" + cause.GetType().Name + "，HRESULT 0x" +
                    cause.HResult.ToString("X8") + "）。已停止操作。", FieldCode(field), cause, AccessDenied(error));
            }
            if (!valid(value)) throw Problem(prefix + "\n" + reason + "（" + field + "）。已停止操作。", FieldCode(field));
            return value;
        }

        static XElement RegisteredApp(out string exe) {
            string physicalRoot;
            return ReadRegistration(out exe, out physicalRoot);
        }

        static XElement ReadRegistration(out string exe, out string physicalRoot) {
            // An empty SID selects the current user. Never choose between competing main packages.
            var package = MainPackage(() => new PackageManager().FindPackagesForUser(String.Empty, Family)
                .Where(p => !p.IsBundle && !p.IsFramework && !p.IsResourcePackage && !p.IsOptional));
            var id = IdentityField("Package.Id", () => package.Id, x => x != null, "没有返回包标识");
            var name = IdentityField("Name", () => id.Name, x => Same(x, "OpenAI.Codex"), "包名不符");
            IdentityField("FamilyName", () => id.FamilyName, x => Same(x, Family), "包系列名不符");
            var fullName = IdentityField("FullName", () => id.FullName, x => !String.IsNullOrWhiteSpace(x), "缺少包全名");
            IdentityField("Architecture", () => id.Architecture,
                x => x == Windows.System.ProcessorArchitecture.X64, "需要 x64 版应用");
            IdentityField("IsDevelopmentMode", () => package.IsDevelopmentMode, x => !x, "检测到开发模式包");
            IdentityField("SignatureKind", () => package.SignatureKind, x => x == PackageSignatureKind.Store,
                "未通过 Microsoft Store 签名类型检查");
            var status = IdentityField("Status", () => package.Status, x => x != null, "没有返回应用状态");
            IdentityField("Status.VerifyIsOK()", () => status.VerifyIsOK(), x => x, "Windows 未确认应用可用");
            var publisher = IdentityField("Publisher", () => id.Publisher,
                x => !String.IsNullOrWhiteSpace(x), "缺少发布者");
            var version = IdentityField("Version", () => {
                var v = id.Version;
                return new Version(v.Major, v.Minor, v.Build, v.Revision);
            }, x => x != null, "缺少版本号");

            string manifest;
            RootCheck check = RootCheck.None;
            try {
                var root = package.InstalledLocation.Path;
                physicalRoot = root;
                var attributes = File.GetAttributes(root);
                if ((attributes & FileAttributes.Directory) == 0) throw new InvalidDataException();
                if ((attributes & FileAttributes.ReparsePoint) != 0) {
                    physicalRoot = VerifyStoreRoot(root, fullName, out check);
                }
                exe = Path.Combine(root, Client);
                manifest = Path.Combine(root, "AppxManifest.xml");
                if ((File.GetAttributes(Path.GetDirectoryName(exe)) & FileAttributes.ReparsePoint) != 0 ||
                    !LocalFile(manifest) || !LocalFile(exe))
                    throw new InvalidDataException();
            } catch (Exception error) {
                // Preserve the old script hint. The desktop only receives a fixed
                // checkpoint and the validated numeric version, never a path.
                var failure = Failure(check == RootCheck.None ? "商店版 ChatGPT 应用文件" :
                    "商店版 ChatGPT 安装目录归属（LV-W-STORE-ROOT）", AccessDenied(error), error);
                failure.Data["StoreVersion"] = version;
                if (check != RootCheck.None) failure.Data["RootCheck"] = check;
                throw failure;
            }
            return ReadManifest(() => File.OpenRead(manifest), name, publisher, version);
        }

        static XElement ReadManifest(Func<Stream> open, string name, string publisher, Version version) {
            try {
                var settings = new XmlReaderSettings {
                    DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null, MaxCharactersInDocument = 4194304
                };
                XDocument document;
                using (var stream = open())
                using (var reader = XmlReader.Create(stream, settings))
                    document = XDocument.Load(reader);
                var body = document.Elements(Foundation + "Package").Single();
                var identity = body.Elements(Foundation + "Identity").Single();
                if (!Same((string)identity.Attribute("Name"), name) || (string)identity.Attribute("Publisher") != publisher ||
                    (string)identity.Attribute("ProcessorArchitecture") != "x64" ||
                    (string)identity.Attribute("Version") != version.ToString())
                    throw new InvalidDataException();

                var apps = body.Elements(Foundation + "Applications").Single().Elements(Foundation + "Application").ToArray();
                var app = apps.Single(a => Same((string)a.Attribute("Id"), "App"));
                // Some Store versions register exactly one Skydive companion against the same executable.
                var companion = apps.SingleOrDefault(a => a != app && TargetsClient(a));
                if (!Matches(app, "App", "ChatGPT") || (companion != null && !Matches(companion, "Skydive", "Skydive")))
                    throw new InvalidDataException();
                return app;
            } catch (Exception error) {
                throw Failure("商店版 ChatGPT 应用清单", AccessDenied(error), error);
            }
        }

        internal static string Resolve() {
            string exe;
            RegisteredApp(out exe);
            VerifySignature(exe);
            return exe;
        }

        [StructLayout(LayoutKind.Explicit, Size = 52)]
        struct FileIdentity {
            [FieldOffset(0)] public FileAttributes Attributes;
            [FieldOffset(28)] public uint Volume;
            [FieldOffset(40)] public uint Links;
            [FieldOffset(44)] public uint IndexHigh;
            [FieldOffset(48)] public uint IndexLow;
        }

        [DllImport("kernel32.dll", SetLastError = true)]
        static extern bool GetFileInformationByHandle(SafeFileHandle file, out FileIdentity identity);

        // Keep both names bound to the same installation throughout verification.
        // Only ReadRegistration can authorize a redirect at the package root.
        internal sealed class UsageFiles : IDisposable {
            const string Relative = @"app\resources\codex.exe";
            const uint OpenReparsePoint = 0x00200000, BackupSemantics = 0x02000000;
            const uint Traverse = 0x20, ListDirectory = 0x01, ReadAttributes = 0x80;
            readonly List<SafeFileHandle> held = new List<SafeFileHandle>();
            string registeredClient, registeredCli, physicalRoot;
            FileIdentity identity;
            internal string PhysicalCli { get; private set; }
            internal string PhysicalClient { get { return Path.Combine(physicalRoot, Client); } }

            FileIdentity Hold(string path, FileAttributes kind, string finalName = null, string registeredRoot = null) {
                // FILE_TRAVERSE and FILE_READ_ATTRIBUTES avoid enumerating protected
                // directories. Deny rename and hold the actual reparse object itself.
                bool directory = (kind & FileAttributes.Directory) != 0;
                var handle = CreateFile(path, directory ? Traverse | ReadAttributes : 0x80000000u,
                    kind == FileAttributes.Directory ? FileShare.ReadWrite : FileShare.Read,
                    IntPtr.Zero, FileMode.Open, OpenReparsePoint | BackupSemantics, IntPtr.Zero);
                int openError = handle.IsInvalid ? Marshal.GetLastWin32Error() : 0;
                // Some Store ACLs grant list access but deny a traverse handle.
                // Retry only inside the package resolved by ReadRegistration.
                // Keep the same no-delete share and validate the opened object below.
                if (openError == 5 && kind == FileAttributes.Directory &&
                    (Same(path, physicalRoot) || path.StartsWith(physicalRoot + "\\", StringComparison.OrdinalIgnoreCase))) {
                    handle.Dispose();
                    handle = CreateFile(path, ListDirectory | ReadAttributes, FileShare.ReadWrite,
                        IntPtr.Zero, FileMode.Open, OpenReparsePoint | BackupSemantics, IntPtr.Zero);
                    openError = handle.IsInvalid ? Marshal.GetLastWin32Error() : 0;
                }
                held.Add(handle);
                FileIdentity info;
                const FileAttributes mask = FileAttributes.Directory | FileAttributes.ReparsePoint | FileAttributes.Device;
                // 商店目录可能拒绝打开目录句柄。仅对系统登记的商店目录使用注册信息和路径复核，包内目录与文件仍持有句柄。
                RootCheck rootCheck;
                if (openError == 5 && registeredRoot != null &&
                    (File.GetAttributes(path) & mask) == FileAttributes.Directory &&
                    Same(VerifyStoreRoot(registeredRoot, Path.GetFileName(registeredRoot), out rootCheck), physicalRoot))
                    return default(FileIdentity);
                if (openError == 5) throw new UnauthorizedAccessException();
                if (handle.IsInvalid) throw new InvalidDataException();
                if (!GetFileInformationByHandle(handle, out info)) throw new Win32Exception(Marshal.GetLastWin32Error());
                if ((info.Attributes & mask) != kind) throw new InvalidDataException();
                if (!directory && !Same(HandlePath(handle), finalName ?? path))
                    throw new InvalidDataException();
                return info;
            }

            void HoldParents(string path, string registeredRoot = null) {
                string store = Path.GetDirectoryName(physicalRoot);
                for (int i = 3; i < path.Length; i++) {
                    if (path[i] != '\\') continue;
                    string parent = path.Substring(0, i);
                    Hold(parent, FileAttributes.Directory, registeredRoot: Same(parent, store) ? registeredRoot : null);
                }
            }

            internal void Open(string expected) {
                ReadRegistration(out registeredClient, out physicalRoot);
                if (!Same(expected, registeredClient)) throw new InvalidDataException();
                string root = Path.GetDirectoryName(Path.GetDirectoryName(registeredClient));
                registeredCli = Path.Combine(root, Relative);
                PhysicalCli = Path.Combine(physicalRoot, Relative);
                if (registeredCli.Length > 245 || PhysicalCli.Length > 245 ||
                    new DriveInfo(Path.GetPathRoot(root)).DriveType != DriveType.Fixed)
                    throw new InvalidDataException();

                if (!Same(root, physicalRoot)) {
                    HoldParents(root);
                    Hold(root, FileAttributes.Directory | FileAttributes.ReparsePoint);
                }
                HoldParents(PhysicalCli, root);
                if (!Same(FinalPath(root), physicalRoot)) throw new InvalidDataException();
                Hold(Path.Combine(physicalRoot, "AppxManifest.xml"), 0);
                Hold(PhysicalClient, 0);
                identity = Hold(PhysicalCli, 0);
                if (identity.Links != 1 || (identity.IndexHigh == 0 && identity.IndexLow == 0))
                    throw new InvalidDataException();
            }

            internal string Confirm() {
                // WorkspaceEntry.VerifyUsageAsync requires the registered spelling.
                // Re-read the registration and compare the actual file before hand-off.
                string current, target;
                ReadRegistration(out current, out target);
                if (!Same(current, registeredClient) || !Same(target, physicalRoot))
                    throw new InvalidDataException();
                var actual = Hold(registeredCli, 0, PhysicalCli);
                if (actual.Links != 1 || actual.Volume != identity.Volume ||
                    actual.IndexHigh != identity.IndexHigh || actual.IndexLow != identity.IndexLow)
                    throw new InvalidDataException();
                return registeredCli;
            }

            public void Dispose() {
                for (int i = held.Count - 1; i >= 0; i--) held[i].Dispose();
                held.Clear();
            }
        }

        internal static bool UsagePublisher(string cn) {
            return cn == "OpenAI" || cn == "OpenAI OpCo" || cn == "OpenAI, L.L.C." ||
                cn == "OpenAI OpCo, LLC" || cn == "OpenAI, LLC";
        }

        internal static string UsageCli(string expected, bool consent, Action<string> checkPath, Action denied) {
            if (!consent || String.IsNullOrWhiteSpace(expected)) return null;
            try {
                using (var files = new UsageFiles()) {
                    files.Open(expected);
                    checkPath(files.PhysicalCli);
                    VerifySignature(files.PhysicalClient);
                    VerifySignature(files.PhysicalCli);
                    using (var signer = X509Certificate.CreateFromSignedFile(files.PhysicalCli))
                    using (var cert = new X509Certificate2(signer)) {
                        if (!UsagePublisher(cert.GetNameInfo(X509NameType.SimpleName, false))) return null;
                    }
                    return files.Confirm();
                }
            } catch (Exception error) {
                // Registration, native I/O and trust failures disable only this optional reader.
                if (AccessDenied(error)) denied();
                return null;
            }
        }

        internal static bool DeclaresAlias(string exe) {
            if (String.IsNullOrWhiteSpace(exe)) return false;
            // Preserve a failed registration re-check. It must not be reported
            // as a disabled alias when Windows actually refused access.
            string expected;
            var app = RegisteredApp(out expected);
            if (!Same(exe, expected)) return false;
            try {
                // Count across all applications before checking ownership of the declaration.
                var alias = app.Document.Descendants().SingleOrDefault(e =>
                    e.Name.LocalName == "ExecutionAlias" && Same((string)e.Attribute("Alias"), Alias));
                if (alias == null || alias.Parent == null || alias.Parent.Parent == null) return false;
                var group = alias.Parent;
                var extension = group.Parent;
                var ns = extension.Name.Namespace;
                return extension.Parent != null && extension.Parent.Parent == app &&
                    extension.Parent.Name == Foundation + "Extensions" && extension.Name == ns + "Extension" &&
                    (string)extension.Attribute("Category") == "windows.appExecutionAlias" &&
                    group.Name == ns + "AppExecutionAlias" &&
                    ((ns == Uap5 && alias.Name == Uap5 + "ExecutionAlias") ||
                     (ns == Uap3 && alias.Name == Desktop + "ExecutionAlias")) &&
                    (extension.Attribute("Executable") == null || TargetsClient(extension)) &&
                    (extension.Attribute("EntryPoint") == null || (string)extension.Attribute("EntryPoint") == EntryPoint);
            } catch (Exception) {
                return false;
            }
        }

        [StructLayout(LayoutKind.Sequential)]
        struct WinTrustFileInfo {
            public int cbStruct;
            public IntPtr pcwszFilePath, hFile, pgKnownSubject;
        }

        [StructLayout(LayoutKind.Sequential)]
        struct WinTrustData {
            public int cbStruct;
            public IntPtr pPolicyCallbackData, pSIPClientData;
            public int dwUIChoice, fdwRevocationChecks, dwUnionChoice;
            public IntPtr pFile;
            public int dwStateAction;
            public IntPtr hWVTStateData, pwszURLReference;
            public int dwProvFlags, dwUIContext;
            public IntPtr pSignatureSettings;
        }

        [DllImport("wintrust.dll", ExactSpelling = true)]
        [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
        static extern int WinVerifyTrust(IntPtr hwnd, ref Guid action, ref WinTrustData data);

        static int SignatureStatus(string path) {
            var action = new Guid("00AAC56B-CD44-11D0-8CC2-00C04FC295EE");
            var file = new WinTrustFileInfo { cbStruct = Marshal.SizeOf(typeof(WinTrustFileInfo)) };
            var data = new WinTrustData {
                cbStruct = Marshal.SizeOf(typeof(WinTrustData)),
                dwUIChoice = 2,       // WTD_UI_NONE
                dwUnionChoice = 1,    // WTD_CHOICE_FILE, embedded signature
                dwStateAction = 1,    // WTD_STATEACTION_VERIFY
                dwProvFlags = 0x1000, // WTD_CACHE_ONLY_URL_RETRIEVAL
                pFile = Marshal.AllocHGlobal(file.cbStruct)
            };
            try {
                file.pcwszFilePath = Marshal.StringToHGlobalUni(path);
                Marshal.StructureToPtr(file, data.pFile, false);
                try {
                    return WinVerifyTrust(new IntPtr(-1), ref action, ref data);
                } finally {
                    data.dwStateAction = 2; // WTD_STATEACTION_CLOSE
                    WinVerifyTrust(new IntPtr(-1), ref action, ref data);
                }
            } finally {
                Marshal.FreeHGlobal(file.pcwszFilePath);
                Marshal.FreeHGlobal(data.pFile);
            }
        }

        static void RequireTrustedSignature(int status) {
            if (status == 0) return;
            var error = Failure(SignatureStage, DeniedStatus(status));
            error.Data[status < 0 ? "SystemResult" : "Win32"] = status;
            throw error;
        }

        internal static void VerifySignature(string path) {
            int status;
            try {
                if (!LocalFile(path)) throw new InvalidDataException();
                status = SignatureStatus(path);
            } catch (Exception error) {
                throw Failure(SignatureStage, AccessDenied(error), error);
            }
            RequireTrustedSignature(status);
        }
    }
}
