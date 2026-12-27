using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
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

        static bool AccessDenied(Exception error) {
            for (var cause = error; cause != null; cause = cause.InnerException) {
                var native = cause as System.ComponentModel.Win32Exception;
                if (cause is UnauthorizedAccessException || cause is System.Security.SecurityException ||
                    cause.HResult == AccessDeniedHResult || (native != null && DeniedStatus(native.NativeErrorCode)))
                    return true;
            }
            return false;
        }

        // Only fixed stage names reach the launcher. Native errors can contain private paths.
        static InvalidOperationException Failure(string stage, bool denied) {
            return new InvalidOperationException(stage + "验证失败。" + (denied ? "读取权限不足，" : "") + "已停止操作。");
        }

        static T MainPackage<T>(Func<IEnumerable<T>> find) {
            T[] candidates;
            try {
                // Include deferred enumeration in the error boundary. Two matches already rule out uniqueness.
                candidates = find().Take(2).ToArray();
            } catch (Exception error) {
                throw Failure("商店版 ChatGPT 注册信息", AccessDenied(error));
            }
            if (candidates.Length == 0)
                throw new InvalidOperationException("未找到为当前用户注册的商店版 ChatGPT 主包。请通过 Microsoft Store 安装或更新 x64 版 ChatGPT 后重试。");
            if (candidates.Length != 1)
                throw new InvalidOperationException("商店版 ChatGPT 验证失败。当前用户有多个主包，无法确定唯一入口，已停止操作。");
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
                throw new InvalidOperationException(prefix + (AccessDenied(error) ? "读取权限不足。" : "") +
                    "\n" + field + " 读取异常（" + cause.GetType().Name + "，HRESULT 0x" +
                    cause.HResult.ToString("X8") + "）。已停止操作。");
            }
            if (!valid(value)) throw new InvalidOperationException(prefix + "\n" + reason + "（" + field + "）。已停止操作。");
            return value;
        }

        static XElement RegisteredApp(out string exe) {
            // An empty SID selects the current user. Never choose between competing main packages.
            var package = MainPackage(() => new PackageManager().FindPackagesForUser(String.Empty, Family)
                .Where(p => !p.IsBundle && !p.IsFramework && !p.IsResourcePackage && !p.IsOptional));
            var id = IdentityField("Package.Id", () => package.Id, x => x != null, "没有返回包标识");
            var name = IdentityField("Name", () => id.Name, x => Same(x, "OpenAI.Codex"), "包名不符");
            IdentityField("FamilyName", () => id.FamilyName, x => Same(x, Family), "包系列名不符");
            IdentityField("FullName", () => id.FullName, x => !String.IsNullOrWhiteSpace(x), "缺少包全名");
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
            try {
                var root = package.InstalledLocation.Path;
                exe = Path.Combine(root, Client);
                manifest = Path.Combine(root, "AppxManifest.xml");
                if (!LocalFile(manifest) || !LocalFile(exe) ||
                    ((File.GetAttributes(root) | File.GetAttributes(Path.GetDirectoryName(exe))) & FileAttributes.ReparsePoint) != 0)
                    throw new InvalidDataException();
            } catch (Exception error) {
                throw Failure("商店版 ChatGPT 应用文件", AccessDenied(error));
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
                throw Failure("商店版 ChatGPT 应用清单", AccessDenied(error));
            }
        }

        internal static string Resolve() {
            string exe;
            RegisteredApp(out exe);
            VerifySignature(exe);
            return exe;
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
            if (status != 0) throw Failure(SignatureStage, DeniedStatus(status));
        }

        internal static void VerifySignature(string path) {
            int status;
            try {
                if (!LocalFile(path)) throw new InvalidDataException();
                status = SignatureStatus(path);
            } catch (Exception error) {
                throw Failure(SignatureStage, AccessDenied(error));
            }
            RequireTrustedSignature(status);
        }
    }
}
