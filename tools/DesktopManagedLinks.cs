using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Web.Script.Serialization;
using IStream = System.Runtime.InteropServices.ComTypes.IStream;
using StreamStat = System.Runtime.InteropServices.ComTypes.STATSTG;

namespace LeafVein {
    internal static partial class DesktopShortcut {
        const string StoreFamily = "OpenAI.Codex_2p2nqsd0c76g0";
        const string StorePrefix = "shell:AppsFolder\\";
        const string StoreEntry = StorePrefix + StoreFamily + "!App";
        const string UnknownTarget = "无法核实快捷方式的原始目标或参数，已保留入口和备份。";
        const string CheckAgain = "入口或备份已改变，请重新打开快捷方式设置。";

        // Inspect the serialized link itself. In particular, enumerating choices
        // must not materialize a backup on the desktop or resolve a missing target.
        [ComImport, Guid("00021401-0000-0000-C000-000000000046")]
        class ShellLinkObject { }

        [ComImport, Guid("00000109-0000-0000-C000-000000000046"),
            InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface ILinkPersistence {
            void GetClassID(out Guid id);
            [PreserveSig] int IsDirty();
            void Load(IStream stream);
            void Save(IStream stream, [MarshalAs(UnmanagedType.Bool)] bool clearDirty);
        }

        [ComImport, Guid("000214F9-0000-0000-C000-000000000046"),
            InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface IShellLinkW {
            void GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder path, int size,
                         IntPtr findData, uint flags);
            void GetIDList(out IntPtr list);
            void SetIDList(IntPtr list);
            void GetDescription([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder text, int size);
            void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string text);
            void GetWorkingDirectory([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder path, int size);
            void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string path);
            void GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder text, int size);
            void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string text);
            void GetHotkey(out short key);
            void SetHotkey(short key);
            void GetShowCmd(out int command);
            void SetShowCmd(int command);
            void GetIconLocation([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder path, int size, out int index);
            void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string path, int index);
            void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string path, uint reserved);
            void Resolve(IntPtr owner, uint flags);
            void SetPath([MarshalAs(UnmanagedType.LPWStr)] string path);
        }

        [StructLayout(LayoutKind.Sequential)]
        struct LinkPropertyKey {
            internal Guid Format;
            internal uint Id;
        }

        [StructLayout(LayoutKind.Explicit, Size = 24)]
        struct LinkPropertyValue {
            [FieldOffset(0)] internal ushort Type;
            [FieldOffset(8)] internal IntPtr Text;
        }

        [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"),
            InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface ILinkProperties {
            void GetCount(out uint count);
            void GetAt(uint index, out LinkPropertyKey key);
            void GetValue(ref LinkPropertyKey key, out LinkPropertyValue value);
        }

        [DllImport("ole32.dll", PreserveSig = false)]
        static extern void CreateStreamOnHGlobal(IntPtr memory, bool deleteOnRelease, out IStream stream);

        [DllImport("ole32.dll")]
        static extern int PropVariantClear(ref LinkPropertyValue value);

        [DllImport("shell32.dll", CharSet = CharSet.Unicode, ExactSpelling = true, PreserveSig = false)]
        static extern void SHParseDisplayName(string name, IntPtr context, out IntPtr list,
                                              uint attributes, IntPtr result);

        [DllImport("shell32.dll", ExactSpelling = true)]
        static extern bool ILIsParent(IntPtr parent, IntPtr child, bool immediate);

        [DllImport("shell32.dll", ExactSpelling = true, PreserveSig = false)]
        static extern void SHGetNameFromIDList(IntPtr list, uint format, out IntPtr name);

        // A null source creates an entirely new link. No fields from a retired
        // Store shortcut are carried into its replacement.
        static byte[] ShellImage(byte[] source, Action<IShellLinkW> use) {
            if (source != null && (source.Length < 76 || source.Length > LinkLimit ||
                BitConverter.ToUInt32(source, 0) != 76)) throw new InvalidDataException(UnknownTarget);
            var link = (IShellLinkW)new ShellLinkObject();
            IStream stream = null;
            IntPtr count = IntPtr.Zero;
            try {
                CreateStreamOnHGlobal(IntPtr.Zero, true, out stream);
                count = Marshal.AllocHGlobal(sizeof(int));
                var persistence = (ILinkPersistence)link;
                if (source != null) {
                    stream.Write(source, source.Length, count);
                    if (Marshal.ReadInt32(count) != source.Length) throw new EndOfStreamException(UnknownTarget);
                    stream.Seek(0, 0, IntPtr.Zero);
                    persistence.Load(stream);
                    use(link);
                    return null;
                }
                use(link);
                persistence.Save(stream, true);
                StreamStat stat;
                stream.Stat(out stat, 1);
                if (stat.cbSize < 76 || stat.cbSize > LinkLimit) throw new InvalidDataException(UnknownTarget);
                var bytes = new byte[(int)stat.cbSize];
                stream.Seek(0, 0, IntPtr.Zero);
                stream.Read(bytes, bytes.Length, count);
                if (Marshal.ReadInt32(count) != bytes.Length) throw new EndOfStreamException(UnknownTarget);
                return bytes;
            } finally {
                if (count != IntPtr.Zero) Marshal.FreeHGlobal(count);
                if (stream != null) Marshal.ReleaseComObject(stream);
                Marshal.ReleaseComObject(link);
            }
        }

        static bool StoreId(string text, string prefix, string suffix) {
            string end = "!App" + suffix;
            return text != null && text.Length == prefix.Length + StoreFamily.Length + end.Length &&
                text.StartsWith(prefix, StringComparison.Ordinal) && text.EndsWith(end, StringComparison.Ordinal) &&
                Same(text.Substring(prefix.Length, StoreFamily.Length), StoreFamily);
        }

        static void CheckStoreIdentity(IShellLinkW link) {
            var key = new LinkPropertyKey {
                Format = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), Id = 5
            };
            var value = new LinkPropertyValue();
            try {
                ((ILinkProperties)link).GetValue(ref key, out value);
                if (value.Type != 0 && (value.Type != 31 || value.Text == IntPtr.Zero ||
                    !StoreId(Marshal.PtrToStringUni(value.Text), "", ""))) throw new IOException(UnknownTarget);
            } finally { PropVariantClear(ref value); }
        }

        static bool NativeStoreLink(IShellLinkW link) {
            IntPtr list = IntPtr.Zero, folder = IntPtr.Zero, name = IntPtr.Zero;
            try {
                link.GetIDList(out list);
                if (list == IntPtr.Zero) return false;
                SHParseDisplayName("shell:AppsFolder", IntPtr.Zero, out folder, 0, IntPtr.Zero);
                if (folder == IntPtr.Zero || !ILIsParent(folder, list, true)) return false;
                const uint ParentRelativeParsing = 0x80018001;
                SHGetNameFromIDList(list, ParentRelativeParsing, out name);
                string parsed = Marshal.PtrToStringUni(name);
                return StoreId(parsed, "", "") || StoreId(parsed, StorePrefix, "");
            } finally {
                if (name != IntPtr.Zero) Marshal.FreeCoTaskMem(name);
                if (folder != IntPtr.Zero) Marshal.FreeCoTaskMem(folder);
                if (list != IntPtr.Zero) Marshal.FreeCoTaskMem(list);
            }
        }

        static string RawLinkTarget(IShellLinkW link, out string arguments) {
            const uint RawPath = 4;
            var buffer = new StringBuilder(32768);
            link.GetPath(buffer, buffer.Capacity, IntPtr.Zero, RawPath);
            string target = buffer.ToString();
            buffer.Length = 0;
            link.GetArguments(buffer, buffer.Capacity);
            arguments = buffer.ToString();
            return target;
        }

        // The result is either the canonical AppsFolder identity or a direct
        // executable path that the caller must corroborate before using it.
        static string StoreTarget(byte[] bytes) {
            string result = null;
            ShellImage(bytes, link => {
                CheckStoreIdentity(link);
                var description = new StringBuilder(32768);
                link.GetDescription(description, description.Capacity);
                string label = description.ToString();
                if (label == Description || label == LegacyDescription || label == "LeafVein · ChatGPT 原版配置")
                    throw new IOException(UnknownTarget);
                string arguments;
                string target = RawLinkTarget(link, out arguments);
                if (target.Length == 0 && arguments.Length == 0 && NativeStoreLink(link)) {
                    result = StoreEntry;
                } else if (Same(target, Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows),
                                                     "explorer.exe")) &&
                    (StoreId(arguments, StorePrefix, "") || StoreId(arguments, "\"" + StorePrefix, "\""))) {
                    result = StoreEntry;
                } else if (arguments.Length == 0 && target.EndsWith(@"\app\ChatGPT.exe", StringComparison.OrdinalIgnoreCase) &&
                    Same(FullPath(target), target)) {
                    result = target;
                } else throw new IOException(UnknownTarget);
            });
            return result;
        }

        static bool SlotExists(string path) {
            Launcher.CheckPath(path);
            try {
                File.GetAttributes(path);
                return true;
            } catch (FileNotFoundException) { return false; }
              catch (DirectoryNotFoundException) { return false; }
        }

        static bool InStartup(string path, string startup) {
            return (path.TrimEnd('\\') + "\\").StartsWith(startup.TrimEnd('\\') + "\\",
                StringComparison.OrdinalIgnoreCase);
        }

        static Dictionary<string, object> ReadManagedRecord(byte[] bytes) {
            string text = new UTF8Encoding(false, true).GetString(bytes);
            // JavaScriptSerializer silently collapses duplicate names. A v1
            // record contains exactly six scalar members, in any order.
            bool quoted = false;
            int members = 0;
            for (int i = 0; i < text.Length; i++) {
                char c = text[i];
                if (quoted && c == '\\') { i++; continue; }
                if (c == '"') quoted = !quoted;
                else if (!quoted && c == ':') members++;
            }
            if (quoted || members != 6) throw new InvalidDataException(InvalidRecord);
            var json = new JavaScriptSerializer { MaxJsonLength = RecordLimit, RecursionLimit = 4 };
            var saved = json.DeserializeObject(text) as Dictionary<string, object>;
            object version;
            if (saved == null || saved.Count != 6 || !saved.TryGetValue("Version", out version) ||
                !Object.Equals(version, 1)) throw new InvalidDataException(InvalidRecord);
            return saved;
        }

        static bool HistoricalIcon(string icon, string path) {
            int comma = icon.LastIndexOf(',');
            return comma > 0 && Same(icon.Substring(0, comma), path) &&
                icon.Substring(comma + 1).TrimStart() == "0";
        }

        internal sealed class Choice {
            internal readonly string Key, Link, Action, Detail, Target;
            readonly int slot;
            readonly string package, home, client, folder, startup;
            readonly string launcher, destination, record, linkHash, recordHash, retired;
            readonly byte[] original, recordBytes;

            internal Choice(int slot, string package, string home, string client, string folder, string startup) {
                this.slot = slot;
                this.client = client;
                Key = MigrationKeys[slot];
                Link = Target = Detail = "";
                bool dedicated = Key == "Desktop-LeafVein";
                try {
                    this.package = MigrationDirectory(package);
                    this.home = MigrationDirectory(home);
                    this.folder = MigrationDirectory(folder);
                    this.startup = MigrationDirectory(startup);
                    string store = Path.Combine(this.home, "shortcuts-v1");
                    if (!Directory.Exists(this.folder) || InStartup(this.folder, this.startup) ||
                        InStartup(this.home, this.startup) || InStartup(store, this.startup))
                        throw new IOException("快捷方式目录不可用或指向登录启动目录。");
                    Link = Path.Combine(this.folder, dedicated ? Name : Key.Substring(Key.IndexOf('-') + 1) + ".lnk");
                    record = Path.Combine(store, Key + ".json");
                    launcher = Path.Combine(this.package, "Start.cmd");
                    destination = Path.Combine(this.package, "LeafVein.exe");
                    Launcher.CheckPath(store);
                    if (File.Exists(this.home) || File.Exists(store)) throw new InvalidDataException(InvalidRecord);
                    bool recorded = SlotExists(record);
                    bool exists = SlotExists(Link);
                    if (!recorded && !exists && !dedicated) return;
                    if (!recorded && dedicated && exists)
                        throw new IOException("已有同名文件，无法确认归属，叶脉不会覆盖它。");

                    if (!recorded) {
                        CheckMigrationClient(client);
                        RequireMigrationFile(launcher);
                        RequireMigrationFile(destination);
                        if (exists) {
                            original = ReadFile(Link, LinkLimit);
                            linkHash = MigrationHash(original);
                            string source = StoreTarget(original);
                            if (source != StoreEntry && !Same(source, client)) throw new IOException(UnknownTarget);
                        }
                        Target = destination;
                        Action = dedicated ? "Create" : "Replace";
                        Detail = dedicated ? "新建独立桌面入口，保留原有快捷方式。" :
                            "先备份原快捷方式，再将所选入口指向当前叶脉启动器。";
                        return;
                    }

                    recordBytes = ReadFile(record, RecordLimit);
                    recordHash = MigrationHash(recordBytes);
                    var saved = ReadManagedRecord(recordBytes);
                    if (!Same(RecordString(saved, "Path"), Link))
                        throw new IOException("快捷方式位置与原记录不一致，已保留原备份。请回到原位置核对。");
                    if (!Same(RecordString(saved, "Launcher"), launcher))
                        throw new IOException("此入口由其他叶脉目录管理，请先回原目录还原或移除旧入口。");
                    if (!exists) throw new IOException("入口已被移走或删除，原记录已保留。");
                    RequireMigrationFile(launcher);
                    Launcher.CheckPath(destination);
                    byte[] current = ReadFile(Link, LinkLimit);
                    linkHash = MigrationHash(current);
                    if (linkHash != RecordString(saved, "Digest")) throw new IOException(Changed);
                    string icon = null, actual = null, arguments = null;
                    WithLink(Link, link => {
                        if (!Managed(link, launcher, destination)) throw new IOException(Changed);
                        actual = Get(link, "TargetPath");
                        arguments = Get(link, "Arguments");
                        icon = Get(link, "IconLocation");
                    });
                    ShellImage(current, link => {
                        string rawArguments;
                        string raw = RawLinkTarget(link, out rawArguments);
                        if (!Same(raw, actual) || rawArguments != arguments) throw new IOException(Changed);
                    });
                    if (Same(actual, destination)) RequireMigrationFile(destination);
                    string encoded = RecordString(saved, "Original");
                    string originalHash = RecordString(saved, "OriginalDigest");
                    if (dedicated) {
                        if (encoded != "" || originalHash != "") throw new InvalidDataException(InvalidRecord);
                        Target = actual;
                        Action = "Remove";
                        Detail = "只移除当前目录创建的独立桌面入口。";
                        return;
                    }
                    original = Convert.FromBase64String(encoded);
                    if (original.Length == 0 || original.Length > LinkLimit ||
                        Convert.ToBase64String(original) != encoded || MigrationHash(original) != originalHash)
                        throw new InvalidDataException("原快捷方式备份校验失败，已保留现场。");
                    string previous = StoreTarget(original);
                    if (previous != StoreEntry) {
                        CheckMigrationClient(client);
                        if (!Same(previous, client)) {
                            // Only the digest-checked owner's historical icon can
                            // corroborate a retired direct target. Never launch it.
                            if (!HistoricalIcon(icon, previous) || !Same(MigrationDirectory(previous), previous) ||
                                SlotExists(previous)) throw new IOException(UnknownTarget);
                            retired = previous;
                            Target = client;
                            Action = "Rebind";
                            Detail = "旧版 ChatGPT.exe 已失效。需另行确认使用当前已核实的商店程序重建入口，并保留原始备份。";
                            return;
                        }
                    }
                    Target = previous;
                    Action = "Restore";
                    Detail = "按原始备份还原所选快捷方式，结束当前目录对它的管理。";
                } catch (Exception error) {
                    if (!(error is IOException || error is InvalidDataException || error is UnauthorizedAccessException ||
                        error is ArgumentException || error is FormatException || error is InvalidOperationException ||
                        error is NotSupportedException || error is OverflowException || error is COMException ||
                        error is InvalidCastException || error is TargetInvocationException || error is Win32Exception ||
                        error is System.Security.SecurityException)) throw;
                    Action = "Blocked";
                    Target = "";
                    Detail = error is IOException || error is InvalidDataException ? error.Message :
                        (recordBytes != null ? InvalidRecord : UnknownTarget);
                }
            }

            internal void Apply(string confirmedClient) {
                if (Action == null || Action == "Blocked") throw new IOException(CheckAgain);
                if (Action == "Rebind" ? String.IsNullOrWhiteSpace(confirmedClient) || !Same(confirmedClient, client) :
                    confirmedClient != null)
                    throw new IOException("商店安装或所选入口已改变，请重新核对后确认。");
                var fresh = new Choice(slot, package, home, client, folder, startup);
                if (fresh.Key != Key || fresh.Link != Link || fresh.Action != Action || fresh.Target != Target ||
                    fresh.record != record || fresh.linkHash != linkHash || fresh.recordHash != recordHash ||
                    fresh.retired != retired) throw new IOException(CheckAgain);
                fresh.Commit();
            }

            byte[] InstallationRecord(string digest) {
                var saved = new {
                    Version = 1, Path = Link, Launcher = launcher, Digest = digest,
                    OriginalDigest = linkHash ?? "", Original = original == null ? "" : Convert.ToBase64String(original)
                };
                var json = new JavaScriptSerializer { MaxJsonLength = RecordLimit };
                byte[] data = Encoding.UTF8.GetBytes(json.Serialize(saved));
                if (data.Length > RecordLimit) throw new InvalidDataException(InvalidRecord);
                return data;
            }

            byte[] BuildLink(bool install) {
                if (Action == "Restore") return original;
                return ShellImage(null, link => {
                    link.SetPath(install ? destination : client);
                    link.SetArguments("");
                    link.SetShowCmd(1);
                    link.SetWorkingDirectory(install ? package : Path.GetDirectoryName(client));
                    link.SetIconLocation(client, 0);
                    link.SetDescription(install ? Description : "ChatGPT");
                });
            }

            void VerifyLink(string path, bool install) {
                if (install) VerifyNew(path, package, destination, client);
                else if (!Same(StoreTarget(ReadFile(path, LinkLimit)), Target)) throw new IOException(UnknownTarget);
            }

            void Commit() {
                bool install = Action == "Create" || Action == "Replace";
                string store = Path.GetDirectoryName(record);
                var oldLink = linkHash == null ? null : new MigrationFile(Link, linkHash, null);
                var oldRecord = recordHash == null ? null : new MigrationFile(record, recordHash, null);
                PendingImage next = null, backup = null;
                try {
                    if (Action != "Remove") {
                        next = new PendingImage(folder, ".lnk", BuildLink(install), LinkLimit);
                        VerifyLink(next.Location, install);
                        next.Verify();
                    }
                    if (install) {
                        Launcher.CheckPath(record);
                        Directory.CreateDirectory(store);
                        Launcher.CheckPath(record);
                        backup = new PendingImage(store, ".tmp", InstallationRecord(next.Hash), RecordLimit);
                        // Publish and pin the complete v1 backup before displacing
                        // any existing shortcut. A competing record always wins.
                        backup.MoveTo(record);
                    } else if (Action == "Rebind") {
                        backup = new PendingImage(store, ".tmp", recordBytes, RecordLimit);
                        backup.MoveTo(Path.Combine(store, Key + ".original-" + Guid.NewGuid().ToString("N") + ".json"));
                    }
                    using (var guard = backup == null ? null : File.OpenRead(backup.Location)) {
                        if (backup != null) backup.Verify();
                        RequireMigrationFile(launcher);
                        if (install) RequireMigrationFile(destination);
                        if (install || Action == "Rebind" || (Action == "Restore" && Target != StoreEntry))
                            CheckMigrationClient(client);
                        if (retired != null && SlotExists(retired)) throw new IOException(CheckAgain);
                        if (oldLink != null) oldLink.Stage();
                        if (oldRecord != null) oldRecord.Stage();
                        if (oldRecord != null && SlotExists(record)) throw new IOException(CheckAgain);
                        if (next != null) {
                            next.MoveTo(Link);
                            VerifyLink(Link, install);
                            next.Verify();
                        } else if (SlotExists(Link)) throw new IOException(CheckAgain);
                        if (backup != null) backup.Verify();
                        if (oldRecord != null && SlotExists(record)) throw new IOException(CheckAgain);
                    }
                } catch (Exception failure) {
                    var errors = new List<Exception> { failure };
                    try { if (next != null) next.Discard(); }
                    catch (Exception conflict) { errors.Add(conflict); }
                    try { if (oldRecord != null) oldRecord.Undo(); }
                    catch (Exception conflict) { errors.Add(conflict); }
                    try { if (oldLink != null) oldLink.Undo(); }
                    catch (Exception conflict) { errors.Add(conflict); }
                    // Never release the durable backup if publication or rollback
                    // can no longer be proven to have left the original intact.
                    if (errors.Count == 1 && backup != null) {
                        try { backup.Discard(); }
                        catch (Exception conflict) { errors.Add(conflict); }
                    }
                    if (errors.Count > 1)
                        throw new AggregateException("入口更新已停止，部分文件无法安全回滚，已保留现场和备份。", errors);
                    throw;
                }
                if (oldLink != null) oldLink.Finish();
                if (oldRecord != null) oldRecord.Finish();
            }
        }

        // All publications are same-volume moves without replacement. Remember
        // the original file ID across the move, including during rollback.
        sealed class PendingImage {
            internal readonly string Hash;
            internal string Location { get; private set; }
            readonly string identity;

            internal PendingImage(string folder, string extension, byte[] bytes, int limit) {
                if (bytes == null || bytes.Length == 0 || bytes.Length > limit)
                    throw new InvalidDataException(InvalidRecord);
                Location = Path.Combine(folder, "LeafVein-" + Guid.NewGuid().ToString("N") + extension);
                Hash = MigrationHash(bytes);
                SaveMigrationBackup(Location, bytes, Hash, limit);
                identity = CheckMigrationImage(Location, Hash, null, false);
            }

            internal void Verify() {
                CheckMigrationImage(Location, Hash, identity, false);
            }

            internal void MoveTo(string destination) {
                Launcher.CheckPath(destination);
                Verify();
                File.Move(Location, destination);
                Location = destination;
                Verify();
            }

            internal void Discard() {
                CheckMigrationImage(Location, Hash, identity, true);
            }
        }

        internal static Choice[] Choices(string package, string home, string client, string desktop,
                                          string programs, string startup) {
            var result = new List<Choice>();
            for (int i = 0; i < MigrationKeys.Length; i++) {
                string folder = MigrationKeys[i].StartsWith("Desktop-", StringComparison.Ordinal) ? desktop : programs;
                var row = new Choice(i, package, home, client, folder, startup);
                if (row.Action != null) result.Add(row);
            }
            return result.ToArray();
        }

        internal static void Change(Choice row, string confirmedClient) {
            if (row == null) throw new ArgumentNullException("row");
            row.Apply(confirmedClient);
        }
    }
}
