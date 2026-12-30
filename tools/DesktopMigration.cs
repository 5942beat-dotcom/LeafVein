using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Cryptography;
using System.Text;
using System.Web.Script.Serialization;
using Microsoft.Win32.SafeHandles;

namespace LeafVein {
    internal static partial class DesktopShortcut {
        static readonly string[] MigrationKeys = {
            "Desktop-ChatGPT", "Desktop-Codex", "Programs-ChatGPT", "Programs-Codex", "Desktop-LeafVein"
        };

        static string MigrationDirectory(string value) {
            string path = FullPath(value);
            if ((!Same(path, value) && !Same(path + "\\", value)) || path.IndexOf('/') >= 0)
                throw new IOException("无法核实快捷方式所在的本机目录。");
            foreach (string part in path.Substring(3).Split('\\')) {
                if (part.EndsWith(".", StringComparison.Ordinal) || part.EndsWith(" ", StringComparison.Ordinal) ||
                    part.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0)
                    throw new IOException("快捷方式目录无效。");
            }
            Launcher.CheckPath(path);
            return path;
        }

        static void RequireMigrationFile(string path) {
            Launcher.CheckPath(path);
            if (!File.Exists(path) || (File.GetAttributes(path) & (FileAttributes.Directory |
                FileAttributes.ReparsePoint | FileAttributes.Offline)) != 0)
                throw new IOException("找不到可用的叶脉启动文件。");
        }

        static string MigrationHash(byte[] bytes) {
            using (var sha = SHA256.Create())
                return BitConverter.ToString(sha.ComputeHash(bytes)).Replace("-", "");
        }

        static string RecordString(Dictionary<string, object> data, string key) {
            object value;
            if (!data.TryGetValue(key, out value) || !(value is string))
                throw new InvalidDataException(InvalidRecord);
            return (string)value;
        }

        internal sealed class Candidate {
            internal readonly string Key, Link, Previous, Version, Destination;
            readonly int slot;
            readonly string package, home, folder, startup;
            internal readonly string Record, NewLauncher, RecordHash, LinkHash;
            readonly string original, originalDigest;
            readonly byte[] oldRecord, oldLink, backup;

            internal Candidate(int slot, string package, string home, string folder, string startup) {
                this.slot = slot;
                this.package = MigrationDirectory(package);
                this.home = MigrationDirectory(home);
                this.folder = MigrationDirectory(folder);
                this.startup = MigrationDirectory(startup);
                string excluded = this.startup.TrimEnd('\\') + "\\";
                if (!Directory.Exists(this.folder) ||
                    (this.folder.TrimEnd('\\') + "\\").StartsWith(excluded, StringComparison.OrdinalIgnoreCase) ||
                    (this.home.TrimEnd('\\') + "\\").StartsWith(excluded, StringComparison.OrdinalIgnoreCase))
                    throw new IOException("快捷方式目录不可用或指向登录启动目录。");

                Key = MigrationKeys[slot];
                bool dedicated = Key == "Desktop-LeafVein";
                Link = Path.Combine(this.folder, dedicated ? Name : Key.Substring(Key.IndexOf('-') + 1) + ".lnk");
                Record = Path.Combine(this.home, "shortcuts-v1", Key + ".json");
                NewLauncher = Path.Combine(this.package, "Start.cmd");
                Destination = Path.Combine(this.package, "LeafVein.exe");
                RequireMigrationFile(NewLauncher);
                RequireMigrationFile(Destination);

                oldRecord = ReadFile(Record, RecordLimit);
                RecordHash = MigrationHash(oldRecord);
                var json = new JavaScriptSerializer { MaxJsonLength = RecordLimit, RecursionLimit = 4 };
                var saved = json.DeserializeObject(new UTF8Encoding(false, true).GetString(oldRecord))
                    as Dictionary<string, object>;
                object version;
                if (saved == null || saved.Count != 6 || !saved.TryGetValue("Version", out version) ||
                    !Object.Equals(version, 1) || !Same(RecordString(saved, "Path"), Link))
                    throw new InvalidDataException(InvalidRecord);
                string owner = RecordString(saved, "Launcher");
                if (!Same(FullPath(owner), owner) || !Same(Path.GetFileName(owner), "Start.cmd"))
                    throw new InvalidDataException(InvalidRecord);
                Previous = MigrationDirectory(Path.GetDirectoryName(owner));
                if (Same(Previous, this.package) || !Same(Path.Combine(Previous, "Start.cmd"), owner))
                    throw new InvalidDataException(InvalidRecord);
                RequireMigrationFile(owner);
                string target = Path.Combine(Previous, "LeafVein.exe");
                Launcher.CheckPath(target);

                original = RecordString(saved, "Original");
                originalDigest = RecordString(saved, "OriginalDigest");
                if (dedicated) {
                    if (original != "" || originalDigest != "") throw new InvalidDataException(InvalidRecord);
                } else {
                    backup = Convert.FromBase64String(original);
                    if (backup.Length == 0 || backup.Length > LinkLimit || MigrationHash(backup) != originalDigest)
                        throw new InvalidDataException(InvalidRecord);
                }
                LinkHash = RecordString(saved, "Digest");
                oldLink = ReadFile(Link, LinkLimit);
                if (MigrationHash(oldLink) != LinkHash) throw new IOException(Changed);
                WithLink(Link, link => {
                    if (!Managed(link, owner, target)) throw new IOException(Changed);
                });
                // Older Start.cmd and Desktop.ps1 packages can predate the portable EXE.
                Version = "";
                if (File.Exists(target)) {
                    RequireMigrationFile(target);
                    var info = FileVersionInfo.GetVersionInfo(target);
                    Version = String.IsNullOrWhiteSpace(info.ProductVersion) ? info.FileVersion ?? "" : info.ProductVersion;
                }
            }

            internal Candidate Recheck() {
                var current = new Candidate(slot, package, home, folder, startup);
                if (current.Key != Key || current.Link != Link || current.Previous != Previous ||
                    current.Destination != Destination || current.Version != Version ||
                    current.RecordHash != RecordHash || current.LinkHash != LinkHash)
                    throw new IOException(Changed);
                return current;
            }

            internal byte[] NewRecord(string digest) {
                var saved = new {
                    Version = 1, Path = Link, Launcher = NewLauncher, Digest = digest,
                    OriginalDigest = originalDigest, Original = original
                };
                byte[] bytes = Encoding.UTF8.GetBytes(new JavaScriptSerializer { MaxJsonLength = RecordLimit }.Serialize(saved));
                if (bytes.Length > RecordLimit) throw new InvalidDataException(InvalidRecord);
                return bytes;
            }

            internal void Archive() {
                string prefix = Path.Combine(Path.GetDirectoryName(Record),
                    Key + ".migration-" + Guid.NewGuid().ToString("N"));
                // Keep the exact v1 record and its managed link together. The historical
                // icon in that link also documents a previous Store installation.
                SaveMigrationBackup(prefix + ".json", oldRecord, RecordHash, RecordLimit);
                SaveMigrationBackup(prefix + ".lnk.bak", oldLink, LinkHash, LinkLimit);
                if (backup != null)
                    SaveMigrationBackup(prefix + ".original.bak", backup, originalDigest, LinkLimit);
            }
        }

        internal static Candidate[] Discover(string package, string home, string desktop, string programs, string startup) {
            var result = new List<Candidate>();
            for (int i = 0; i < MigrationKeys.Length; i++) {
                string folder = MigrationKeys[i].StartsWith("Desktop-", StringComparison.Ordinal) ? desktop : programs;
                try {
                    result.Add(new Candidate(i, package, home, folder, startup));
                } catch (Exception error) {
                    // An absent, inaccessible or malformed slot never authorizes a write.
                    if (!(error is IOException || error is InvalidDataException || error is UnauthorizedAccessException ||
                        error is ArgumentException || error is FormatException || error is InvalidOperationException ||
                        error is NotSupportedException || error is OverflowException || error is COMException ||
                        error is TargetInvocationException || error is Win32Exception ||
                        error is System.Security.SecurityException)) throw;
                }
            }
            return result.ToArray();
        }

        static void SaveMigrationBackup(string path, byte[] bytes, string hash, int limit) {
            Launcher.CheckPath(path);
            using (var file = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.None)) {
                file.Write(bytes, 0, bytes.Length);
                file.Flush(true);
            }
            if (MigrationHash(ReadFile(path, limit)) != hash) throw new IOException("无法核实迁移备份。");
        }

        [DllImport("kernel32.dll", SetLastError = true)]
        static extern bool GetFileInformationByHandleEx(SafeFileHandle file, int infoClass,
            [Out] byte[] information, uint size);

        // Bind cleanup to both the file identity and its contents. Never check a
        // pathname, close the handle and then delete whatever occupies that name.
        static string CheckMigrationImage(string path, string digest, string identity, bool remove) {
            Launcher.CheckPath(path);
            FileSystemRights rights = FileSystemRights.Read;
            if (remove) rights |= FileSystemRights.Delete;
            using (var file = new FileStream(path, FileMode.Open, rights,
                remove ? FileShare.None : FileShare.Read, 4096, FileOptions.None)) {
                const int FileIdInfo = 18;
                byte[] id = new byte[24]; // volume serial number and FILE_ID_128
                if (!GetFileInformationByHandleEx(file.SafeFileHandle, FileIdInfo, id, (uint)id.Length))
                    throw new IOException("无法核实迁移文件的身份。", new Win32Exception(Marshal.GetLastWin32Error()));
                string actual = Convert.ToBase64String(id);
                if ((identity != null && actual != identity) || file.Length > RecordLimit)
                    throw new IOException(Changed);
                using (var sha = SHA256.Create()) {
                    if (BitConverter.ToString(sha.ComputeHash(file)).Replace("-", "") != digest)
                        throw new IOException(Changed);
                }
                if (remove) {
                    const int FileDispositionInfo = 4;
                    int disposition = 1;
                    if (identity == null || !SetFileInformationByHandle(file.SafeFileHandle, FileDispositionInfo,
                        ref disposition, sizeof(int)))
                        throw new IOException("无法撤销本次迁移文件。", new Win32Exception(Marshal.GetLastWin32Error()));
                }
                return actual;
            }
        }

        sealed class MigrationFile {
            readonly string path, hold, before, after;
            string previousId, installedId;
            bool staged;
            internal bool Published;

            internal MigrationFile(string path, string before, string after) {
                this.path = path;
                this.before = before;
                this.after = after;
                hold = Path.Combine(Path.GetDirectoryName(path), "LeafVein-" + Guid.NewGuid().ToString("N") + ".held");
            }

            internal void Stage() {
                Launcher.CheckPath(hold);
                previousId = CheckMigrationImage(path, before, null, false);
                File.Move(path, hold);
                staged = true;
                CheckMigrationImage(hold, before, previousId, false);
            }

            internal void Verify() {
                installedId = CheckMigrationImage(path, after, installedId, false);
                CheckMigrationImage(hold, before, previousId, false);
            }

            internal void Undo() {
                if (!staged) return;
                Launcher.CheckPath(path);
                Launcher.CheckPath(hold);
                if (Published) {
                    CheckMigrationImage(hold, before, previousId, false);
                    if (installedId == null) throw new IOException(Changed);
                    CheckMigrationImage(path, after, installedId, true);
                }
                // Move never replaces a link or record created by another writer.
                File.Move(hold, path);
                staged = false;
            }

            internal void Finish() {
                CheckMigrationImage(hold, before, previousId, true);
            }
        }

        static void CheckMigrationClient(string client) {
            // The host verifies Store registration and signature, including any
            // registered volume junction above the direct app directory.
            if (String.IsNullOrEmpty(client) || !client.EndsWith(@"\app\ChatGPT.exe", StringComparison.OrdinalIgnoreCase) ||
                !Same(FullPath(client), client) || !File.Exists(client) ||
                (File.GetAttributes(Path.GetDirectoryName(client)) & FileAttributes.ReparsePoint) != 0 ||
                (File.GetAttributes(client) & FileAttributes.ReparsePoint) != 0)
                throw new IOException("无法核实商店版 ChatGPT 的图标来源。");
        }

        static void MigrateOne(Candidate row, string client, List<MigrationFile> changes) {
            string package = Path.GetDirectoryName(row.Destination);
            string temp = Path.Combine(Path.GetDirectoryName(row.Link), "LeafVein-" + Guid.NewGuid().ToString("N") + ".lnk");
            Launcher.CheckPath(temp);
            string digest = null, tempId = null;
            try {
                WithLink(temp, link => {
                    Member(link, "TargetPath", BindingFlags.SetProperty, row.Destination);
                    Member(link, "Arguments", BindingFlags.SetProperty, "");
                    Member(link, "WindowStyle", BindingFlags.SetProperty, 1);
                    Member(link, "WorkingDirectory", BindingFlags.SetProperty, package);
                    Member(link, "IconLocation", BindingFlags.SetProperty, client + ",0");
                    Member(link, "Description", BindingFlags.SetProperty, Description);
                    using (File.Open(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None)) {}
                    digest = MigrationHash(new byte[0]);
                    tempId = CheckMigrationImage(temp, digest, null, false);
                    Launcher.CheckPath(temp);
                    Member(link, "Save", BindingFlags.InvokeMethod);
                });
                digest = Digest(temp);
                VerifyNew(temp, package, row.Destination, client);
                tempId = CheckMigrationImage(temp, digest, null, false);
                byte[] bytes = row.NewRecord(digest);
                row.Archive();
                var linkFile = new MigrationFile(row.Link, row.LinkHash, digest);
                var recordFile = new MigrationFile(row.Record, row.RecordHash, MigrationHash(bytes));
                changes.Add(linkFile);
                changes.Add(recordFile);
                linkFile.Stage();
                recordFile.Stage();
                RequireMigrationFile(row.NewLauncher);
                RequireMigrationFile(row.Destination);
                CheckMigrationClient(client);
                CheckMigrationImage(temp, digest, tempId, false);
                Publish(row.Record, bytes, temp, row.Link, digest);
                tempId = null;
                linkFile.Published = recordFile.Published = true;
                linkFile.Verify();
                recordFile.Verify();
                VerifyNew(row.Link, package, row.Destination, client);
            } finally {
                if (tempId != null) CheckMigrationImage(temp, digest, tempId, true);
            }
        }

        internal static void Migrate(Candidate[] selected, string client, Action<int> beforeCommit) {
            if (selected == null) throw new ArgumentNullException("selected");
            if (selected.Length > MigrationKeys.Length) throw new InvalidDataException(InvalidRecord);
            var rows = (Candidate[])selected.Clone();
            var keys = new HashSet<string>(StringComparer.Ordinal);
            var links = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var row in rows) {
                if (row == null || !keys.Add(row.Key) || !links.Add(row.Link) ||
                    !Same(row.Destination, rows[0].Destination) ||
                    !Same(Path.GetDirectoryName(row.Record), Path.GetDirectoryName(rows[0].Record)))
                    throw new InvalidDataException(InvalidRecord);
            }
            var changes = new List<MigrationFile>();
            try {
                for (int i = 0; i < rows.Length; i++) {
                    if (beforeCommit != null) beforeCommit(i);
                    Candidate current = rows[i].Recheck();
                    CheckMigrationClient(client);
                    MigrateOne(current, client, changes);
                }
                foreach (var change in changes) change.Verify();
            } catch (Exception failure) {
                var errors = new List<Exception> { failure };
                for (int i = changes.Count - 1; i >= 0; i--) {
                    try { changes[i].Undo(); }
                    catch (Exception conflict) { errors.Add(conflict); }
                }
                if (errors.Count > 1)
                    throw new AggregateException("迁移已停止。部分文件无法安全回滚，已保留现场和迁移备份。", errors);
                throw;
            }
            // All selected pairs have passed verification. Retain the durable
            // archives and release only the exact same-volume staging files.
            foreach (var change in changes) change.Finish();
        }
    }
}
