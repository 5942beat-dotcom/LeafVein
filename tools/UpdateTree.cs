using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.Win32.SafeHandles;

namespace LeafVein {
    internal static class UpdateTree {
        const int MaxFiles = 2048;
        const int MaxPath = 245;
        const long MaxFileSize = 256L * 1024 * 1024;
        const long MaxTotalSize = 1024L * 1024 * 1024;
        static readonly UTF8Encoding Utf8 = new UTF8Encoding(false, true);
        static readonly char[] InvalidChars = Path.GetInvalidFileNameChars();
        static readonly Regex PackageName = new Regex(
            @"\ALeafVein-(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:-JP|-Voice)?-win-x64\z",
            RegexOptions.CultureInvariant);
        static readonly Regex Reserved = new Regex(
            @"\A(?:CON|PRN|AUX|NUL|CLOCK\$|CONIN\$|CONOUT\$|(?:COM|LPT)[0-9\u00b9\u00b2\u00b3])\z",
            RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

        static void Require(bool valid) {
            if (!valid) throw new InvalidDataException("更新包或程序目录的结构无效。");
        }

        static void CheckPart(string part) {
            Require(part.Length > 0 && part.Length <= MaxPath &&
                part.IndexOfAny(InvalidChars) < 0 && part[part.Length - 1] != '.' &&
                part[part.Length - 1] != ' ');
            foreach (char c in part) Require(!Char.IsControl(c));
            int dot = part.IndexOf('.');
            string stem = dot < 0 ? part : part.Substring(0, dot);
            Require(!Reserved.IsMatch(stem.TrimEnd(' ')));
            Utf8.GetByteCount(part);
        }

        static string LocalPath(string path) {
            Require(!String.IsNullOrEmpty(path) && path.Length > 3 && path.Length <= MaxPath &&
                ((path[0] >= 'A' && path[0] <= 'Z') || (path[0] >= 'a' && path[0] <= 'z')) &&
                path[1] == ':' && path[2] == '\\');
            if (path[path.Length - 1] == '\\') path = path.Substring(0, path.Length - 1);
            foreach (string part in path.Substring(3).Split('\\')) CheckPart(part);
            Launcher.CheckPath(path);
            Require(String.Equals(path, Path.GetFullPath(path), StringComparison.OrdinalIgnoreCase));
            return path;
        }

        static string Child(string root, string relative) {
            return Path.Combine(root, relative.Replace('/', '\\'));
        }

        static void AddSize(ref long total, long size) {
            Require(size >= 0 && size <= MaxFileSize && size <= MaxTotalSize - total);
            total += size;
        }

        // A directory can be implicit in many entries, but its spelling must
        // agree everywhere. Files and directories share the Windows namespace.
        sealed class Layout {
            readonly HashSet<string> names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            internal readonly SortedSet<string> Directories = new SortedSet<string>(StringComparer.Ordinal);

            internal void Add(string relative, string package) {
                Require(relative.Length > 0 && relative.Length <= MaxPath);
                string[] parts = relative.Split('/');
                string prefix = "";
                for (int i = 0; i < parts.Length; i++) {
                    string part = parts[i];
                    CheckPart(part);
                    Require(!String.Equals(part, package, StringComparison.OrdinalIgnoreCase));
                    prefix = i == 0 ? part : prefix + "/" + part;
                    if (i + 1 < parts.Length && !Directories.Add(prefix)) continue;
                    Require(Directories.Count <= MaxFiles && names.Add(prefix));
                }
            }
        }

        sealed class Member {
            internal string Relative;
            internal uint Length, Compressed, Crc;
        }

        sealed class Package {
            internal readonly Layout Paths = new Layout();
            internal readonly List<Member> Files = new List<Member>();
            internal long Size;
        }

        static byte[] ReadBytes(BinaryReader reader, int count) {
            byte[] bytes = reader.ReadBytes(count);
            Require(bytes.Length == count);
            return bytes;
        }

        static ushort Word(byte[] data, int offset) {
            return BitConverter.ToUInt16(data, offset);
        }

        static uint Dword(byte[] data, int offset) {
            return BitConverter.ToUInt32(data, offset);
        }

        static void CheckTime(ushort date, ushort time) {
            int month = (date >> 5) & 15;
            int day = date & 31;
            Require(month >= 1 && month <= 12 && day >= 1 &&
                day <= DateTime.DaysInMonth(1980 + (date >> 9), month) &&
                (time >> 11) < 24 && ((time >> 5) & 63) < 60 && (time & 31) < 30);
        }

        // build.ps1 writes an ordinary, seekable ZIP32 archive. Check its
        // records before ZipArchive materializes entries or any output exists.
        // Framework ZipArchive does not expose all flags or local header names.
        static Package Inspect(Stream zip, string name, string dest) {
            Require(zip != null && zip.CanRead && zip.CanSeek && !zip.CanWrite && zip.Position == 0);
            Require(!String.IsNullOrEmpty(name) && name.Length <= MaxPath && PackageName.IsMatch(name));
            long length = zip.Length;
            Require(length >= 22 && length <= MaxTotalSize + 16L * 1024 * 1024);
            var package = new Package();
            string prefix = name + "/";
            using (var reader = new BinaryReader(zip, Utf8, true)) {
                zip.Position = length - 22;
                byte[] end = ReadBytes(reader, 22);
                int count = Word(end, 10);
                long central = Dword(end, 16);
                long centralSize = Dword(end, 12);
                Require(Dword(end, 0) == 0x06054b50 && Dword(end, 4) == 0 &&
                    Word(end, 8) == count && count > 0 && count <= MaxFiles && Word(end, 20) == 0 &&
                    central + centralSize == length - 22 && centralSize >= 46L * count &&
                    centralSize <= (46L + prefix.Length + 3L * MaxPath) * count);
                long nextLocal = 0;
                zip.Position = central;
                for (int i = 0; i < count; i++) {
                    byte[] header = ReadBytes(reader, 46);
                    int flags = Word(header, 8);
                    int method = Word(header, 10);
                    int nameSize = Word(header, 28);
                    uint attributes = Dword(header, 38);
                    // Only ordinary Unix files/permissions and ordinary DOS
                    // attributes. Exclude devices, links, directories and EAs.
                    Require(Dword(header, 0) == 0x02014b50 && Word(header, 6) <= 20 &&
                        (flags & ~0x0806) == 0 && (method == 0 || method == 8) &&
                        nameSize > prefix.Length && nameSize <= prefix.Length + 3 * MaxPath &&
                        Word(header, 30) == 0 && Word(header, 32) == 0 && Word(header, 34) == 0 &&
                        (attributes & ~0x81ff00a1u) == 0 && Dword(header, 42) == nextLocal);
                    CheckTime(Word(header, 14), Word(header, 12));
                    byte[] encoded = ReadBytes(reader, nameSize);
                    if ((flags & 0x0800) == 0) {
                        foreach (byte b in encoded) Require(b < 128);
                    }
                    string full = Utf8.GetString(encoded);
                    Require(full.StartsWith(prefix, StringComparison.Ordinal));
                    var member = new Member {
                        Relative = full.Substring(prefix.Length), Crc = Dword(header, 16),
                        Compressed = Dword(header, 20), Length = Dword(header, 24)
                    };
                    package.Paths.Add(member.Relative, name);
                    Require(dest == null || dest.Length + 1 + member.Relative.Length <= MaxPath);
                    AddSize(ref package.Size, member.Length);
                    Require(method == 0 ? member.Compressed == member.Length : member.Compressed > 0);
                    Require(member.Length != 0 || member.Crc == 0);
                    long nextCentral = zip.Position;
                    Require(nextCentral <= length - 22 && nextLocal + 30 + nameSize + member.Compressed <= central);
                    zip.Position = nextLocal;
                    byte[] local = ReadBytes(reader, 30);
                    Require(Dword(local, 0) == 0x04034b50 && Word(local, 28) == 0);
                    // Version, flags, method, time, CRC, both lengths and name length.
                    for (int j = 4; j < 28; j++) Require(local[j] == header[j + 2]);
                    byte[] localName = ReadBytes(reader, nameSize);
                    for (int j = 0; j < nameSize; j++) Require(localName[j] == encoded[j]);
                    nextLocal = zip.Position + member.Compressed;
                    zip.Position = nextCentral;
                    package.Files.Add(member);
                }
                Require(zip.Position == length - 22 && nextLocal == central);
            }
            // Presence is part of the archive contract. Refuse before making
            // the destination even if the archive itself is structurally valid.
            foreach (string required in new[] { "LeafVein.exe", "Start.cmd", "LeafVein.build.json", "engine/Desktop.ps1" })
                Require(package.Files.Exists(item => item.Relative == required));
            zip.Position = 0;
            return package;
        }

        internal static long ExpandedSize(Stream zip, string name) {
            return Inspect(zip, name, null).Size;
        }

        [StructLayout(LayoutKind.Explicit, Size = 52)]
        struct HandleInfo {
            [FieldOffset(0)] public FileAttributes Attributes;
            [FieldOffset(40)] public uint NumberOfLinks;
        }

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern bool CreateDirectory(string path, IntPtr security);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern SafeFileHandle CreateFile(string path, uint access, FileShare share,
            IntPtr security, FileMode mode, uint flags, IntPtr template);

        [DllImport("kernel32.dll", SetLastError = true)]
        static extern bool GetFileInformationByHandle(SafeFileHandle file, out HandleInfo info);

        static IOException FileError() {
            return new IOException("无法安全访问更新目录或文件。", new Win32Exception(Marshal.GetLastWin32Error()));
        }

        static void CheckHandle(SafeFileHandle file, bool directory) {
            HandleInfo info;
            if (!GetFileInformationByHandle(file, out info)) throw FileError();
            Require((info.Attributes & (FileAttributes.ReparsePoint | FileAttributes.Device)) == 0 &&
                ((info.Attributes & FileAttributes.Directory) != 0) == directory &&
                (directory || info.NumberOfLinks == 1));
        }

        static SafeFileHandle Open(string path, bool directory, FileShare share, bool remove = false) {
            // OPEN_REPARSE_POINT inspects the object itself even if the final
            // component changed after CheckPath. Directory handles deny rename.
            const uint OpenReparsePoint = 0x00200000, BackupSemantics = 0x02000000;
            Launcher.CheckPath(path);
            uint access = (directory ? 1u : 0x80000000u) | (remove ? 0x10000u : 0u);
            var handle = CreateFile(path, access, share, IntPtr.Zero,
                FileMode.Open, OpenReparsePoint | (directory ? BackupSemantics : 0u), IntPtr.Zero);
            try {
                if (handle.IsInvalid) throw FileError();
                CheckHandle(handle, directory);
                return handle;
            } catch {
                handle.Dispose();
                throw;
            }
        }

        sealed class TreeHandles : IDisposable {
            readonly List<IDisposable> held = new List<IDisposable>();
            readonly Dictionary<IDisposable, SafeFileHandle> created = new Dictionary<IDisposable, SafeFileHandle>();
            int directories;

            internal void Root(string root, bool create) {
                for (int i = 3; i < root.Length; i++) {
                    if (root[i] == '\\') held.Add(Open(root.Substring(0, i), true, FileShare.ReadWrite));
                }
                Directory(root, create);
            }

            internal void Directory(string path, bool create) {
                Require(++directories <= MaxFiles + 1);
                Launcher.CheckPath(path);
                // CreateDirectoryW fails atomically when the name already
                // exists, including collisions through a Windows short name.
                if (create && !CreateDirectory(path, IntPtr.Zero)) throw FileError();
                var handle = Open(path, true, FileShare.Read, create);
                held.Add(handle);
                if (create) created.Add(handle, handle);
            }

            internal FileStream NewFile(string path) {
                Launcher.CheckPath(path);
                // Keep DELETE access on the exclusively created object. A
                // buffered write can fail even when asking a FileStream for
                // its SafeFileHandle, so keep the original handle separately.
                var handle = CreateFile(path, 0x40010000u, FileShare.None, IntPtr.Zero,
                    FileMode.CreateNew, 0x00200000u, IntPtr.Zero);
                try {
                    if (handle.IsInvalid) throw FileError();
                    CheckHandle(handle, false);
                    // No finally clause runs if the update worker exits
                    // mid-copy. Until verified, let the OS remove the file
                    // when this exclusive handle closes.
                    DeleteOnClose(handle, true);
                    var file = new FileStream(handle, FileAccess.Write, 65536);
                    held.Add(file);
                    created.Add(file, handle);
                    return file;
                } catch { handle.Dispose(); throw; }
            }

            internal void Commit() {
                foreach (var item in created) {
                    if (!(item.Key is FileStream)) continue;
                    // The pending deletion itself can remove the link from
                    // the reported count. Recheck after cancelling it, while
                    // the file is still exclusive and its parents cannot move.
                    DeleteOnClose(item.Value, false);
                    CheckHandle(item.Value, false);
                }
                created.Clear();
            }

            public void Dispose() {
                IOException failure = null;
                for (int i = held.Count - 1; i >= 0; i--) {
                    // Children close before their parent. Never reopen a
                    // name, recurse into a directory or touch an existing
                    // file. The OS refuses removal of a nonempty directory.
                    SafeFileHandle handle;
                    if (created.TryGetValue(held[i], out handle)) {
                        try {
                            CheckHandle(handle, held[i] is SafeFileHandle);
                            DeleteOnClose(handle, true);
                        } catch (IOException) {} catch (InvalidDataException) {}
                    }
                    try { held[i].Dispose(); }
                    catch (IOException error) { if (failure == null) failure = error; }
                }
                if (failure != null && created.Count == 0) throw failure;
            }
        }

        internal static void CopyNew(Stream input, string dest) {
            dest = LocalPath(dest);
            using (var handles = new TreeHandles()) {
                handles.Root(Path.GetDirectoryName(dest), false);
                var output = handles.NewFile(dest);
                input.CopyTo(output, 65536);
                output.Flush(true);
                handles.Commit();
            }
        }

        static string Hex(byte[] digest) {
            return BitConverter.ToString(digest).Replace("-", "").ToLowerInvariant();
        }

        // The fixed-width hash and the forbidden newline in a path make each
        // UTF-8 row unambiguous. Ordinal order is independent of ZIP order,
        // directory enumeration, locale and the absolute staging path.
        static string TreeHash(SortedDictionary<string, string> files) {
            Require(files.Count > 0 && files.Count <= MaxFiles);
            var rows = new StringBuilder();
            foreach (var file in files) rows.Append(file.Value).Append(' ').Append(file.Key).Append('\n');
            using (var sha = SHA256.Create()) return Hex(sha.ComputeHash(Utf8.GetBytes(rows.ToString())));
        }

        // Framework ZipArchive does not check the CRC when an entry is read.
        static readonly uint[] CrcTable = MakeCrcTable();

        static uint[] MakeCrcTable() {
            var table = new uint[256];
            for (uint i = 0; i < table.Length; i++) {
                uint value = i;
                for (int bit = 0; bit < 8; bit++)
                    value = (value >> 1) ^ ((value & 1) == 0 ? 0u : 0xedb88320u);
                table[i] = value;
            }
            return table;
        }

        static string CopyMember(Stream input, FileStream output, Member member, byte[] buffer) {
            long remaining = member.Length;
            uint crc = UInt32.MaxValue;
            using (var sha = SHA256.Create()) {
                for (;;) {
                    int count = input.Read(buffer, 0, (int)Math.Min(buffer.Length, remaining + 1));
                    if (count == 0) break;
                    Require(count <= remaining);
                    remaining -= count;
                    for (int i = 0; i < count; i++) crc = CrcTable[(crc ^ buffer[i]) & 255] ^ (crc >> 8);
                    sha.TransformBlock(buffer, 0, count, buffer, 0);
                    output.Write(buffer, 0, count);
                }
                Require(remaining == 0 && ~crc == member.Crc);
                sha.TransformFinalBlock(buffer, 0, 0);
                output.Flush();
                Require(output.Length == member.Length);
                return Hex(sha.Hash);
            }
        }

        internal static string Extract(Stream zip, string name, string dest) {
            return ExtractChecked(zip, name, dest, null);
        }
        internal static string ExtractChecked(Stream zip, string name, string dest, string expected) {
            dest = LocalPath(dest);
            Package plan = Inspect(zip, name, dest);
            using (var archive = new ZipArchive(zip, ZipArchiveMode.Read, true, Utf8))
            using (var handles = new TreeHandles()) {
                var entries = archive.Entries;
                Require(entries.Count == plan.Files.Count);
                for (int i = 0; i < entries.Count; i++) {
                    Member member = plan.Files[i];
                    Require(entries[i].FullName == name + "/" + member.Relative &&
                        entries[i].Length == member.Length && entries[i].CompressedLength == member.Compressed);
                }
                handles.Root(dest, true);
                foreach (string directory in plan.Paths.Directories)
                    handles.Directory(Child(dest, directory), true);
                var hashes = new SortedDictionary<string, string>(StringComparer.Ordinal);
                var buffer = new byte[65536];
                for (int i = 0; i < entries.Count; i++) {
                    Member member = plan.Files[i];
                    using (var input = entries[i].Open()) {
                        var output = handles.NewFile(Child(dest, member.Relative));
                        hashes.Add(member.Relative, CopyMember(input, output, member, buffer));
                    }
                }
                // Keep outputs exclusive through the final namespace check.
                // Only this attempt's handles can be discarded on failure.
                int found = 0;
                foreach (string relative in Walk(dest, "", handles, plan.Paths.Directories)) {
                    Require(hashes.ContainsKey(relative));
                    found++;
                }
                Require(found == hashes.Count);
                string hash = TreeHash(hashes);
                Require(expected == null || hash == expected);
                handles.Commit();
                return hash;
            }
        }

        static IEnumerable<string> Walk(string root, string prefix, TreeHandles handles,
                SortedSet<string> createdDirectories) {
            string folder = prefix.Length == 0 ? root : Child(root, prefix);
            var siblings = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var item in new DirectoryInfo(folder).EnumerateFileSystemInfos()) {
                CheckPart(item.Name);
                Require(siblings.Add(item.Name) && siblings.Count <= 2 * MaxFiles);
                string relative = prefix.Length == 0 ? item.Name : prefix + "/" + item.Name;
                Require(root.Length + 1 + relative.Length <= MaxPath);
                FileAttributes attributes = item.Attributes;
                Require((attributes & (FileAttributes.ReparsePoint | FileAttributes.Device)) == 0);
                if ((attributes & FileAttributes.Directory) == 0) {
                    yield return relative;
                } else {
                    if (createdDirectories == null) handles.Directory(Child(root, relative), false);
                    else Require(createdDirectories.Contains(relative));
                    foreach (string child in Walk(root, relative, handles, createdDirectories)) yield return child;
                }
            }
            Require(siblings.Count != 0);
        }

        internal static FileStream OpenRegular(string path,bool exclusive) {
            return new FileStream(Open(LocalPath(path),false,exclusive ? FileShare.None : FileShare.Read),
                FileAccess.Read,65536);
        }

        internal static string HashFile(string path,bool exclusive) {
            using (var input=OpenRegular(path,exclusive))
            using (var sha=SHA256.Create()) return Hex(sha.ComputeHash(input));
        }

        static string FileHash(string path, bool requireIdle, ref long total) {
            using (var handle = Open(path, false, requireIdle ? FileShare.None : FileShare.Read))
            using (var input = new FileStream(handle, FileAccess.Read, 65536))
            using (var sha = SHA256.Create()) {
                if (requireIdle && String.Equals(path, typeof(Launcher).Assembly.Location, StringComparison.OrdinalIgnoreCase))
                    throw new IOException("启动程序仍在运行，无法独占程序目录。");
                AddSize(ref total, input.Length);
                string digest = Hex(sha.ComputeHash(input));
                CheckHandle(handle, false);
                return digest;
            }
        }

        static string Scan(string root, bool requireIdle, Dictionary<string, string> expected) {
            root = LocalPath(root);
            var hashes = new SortedDictionary<string, string>(StringComparer.Ordinal);
            long total = 0;
            using (var handles = new TreeHandles()) {
                handles.Root(root, false);
                foreach (string relative in Walk(root, "", handles, null)) {
                    Require(hashes.Count < MaxFiles);
                    string wanted = null;
                    if (expected != null && !expected.TryGetValue(relative, out wanted))
                        throw new InvalidDataException("程序目录中存在清单之外的文件。");
                    string actual = FileHash(Child(root, relative), requireIdle, ref total);
                    if (expected != null && actual != wanted)
                        throw new InvalidDataException("程序文件与启动器清单不符。");
                    hashes.Add(relative, actual);
                }
                if (expected != null && hashes.Count != expected.Count)
                    throw new InvalidDataException("程序目录缺少清单中的文件。");
                return TreeHash(hashes);
            }
        }

        internal static string Fingerprint(string root, bool requireIdle) {
            return Scan(root, requireIdle, null);
        }

        [DllImport("kernel32.dll", SetLastError = true)]
        static extern bool SetFileInformationByHandle(SafeFileHandle handle, int type, ref byte value, int size);

        // Only discard verified, unregistered staging files. Keep their handles
        // exclusive until the hash and the exact namespace have been checked.
        // Never recursively remove a directory or follow an unexpected link.
        static void Discard(FileStream file) {
            DeleteOnClose(file.SafeFileHandle, true);
        }
        static void DeleteOnClose(SafeFileHandle handle, bool pending) {
            byte delete = pending ? (byte)1 : (byte)0;
            if (!SetFileInformationByHandle(handle, 4, ref delete, 1)) throw FileError();
        }
        internal static void DiscardFile(string path, string expected) {
            using (var file = new FileStream(Open(LocalPath(path), false, FileShare.None, true), FileAccess.Read))
            using (var sha = SHA256.Create()) {
                Require(Hex(sha.ComputeHash(file)) == expected);
                Discard(file);
            }
        }
        internal static void DiscardNext(string root, string expected) {
            root = LocalPath(root);
            Require(Regex.IsMatch(Path.GetFileName(root), @"\A\.LeafVein-[0-9a-f]{32}-next\z"));
            var names = new SortedDictionary<string, string>(StringComparer.Ordinal);
            var parents = new HashSet<string>(StringComparer.Ordinal);
            var files = new List<FileStream>();
            long total = 0;
            using (var handles = new TreeHandles()) {
                handles.Root(root, false);
                try {
                    foreach (string relative in Walk(root, "", handles, null)) {
                        Require(files.Count < MaxFiles);
                        string path = Child(root, relative);
                        var file = new FileStream(Open(path, false, FileShare.None, true), FileAccess.Read, 65536);
                        files.Add(file);
                        AddSize(ref total, file.Length);
                        using (var sha = SHA256.Create()) names.Add(relative, Hex(sha.ComputeHash(file)));
                        while ((path = Path.GetDirectoryName(path)) != root) parents.Add(path);
                    }
                    Require(TreeHash(names) == expected);
                    foreach (var file in files) Discard(file);
                } finally {
                    foreach (var file in files) file.Dispose();
                }
            }
            var directories = new List<string>(parents);
            directories.Sort((a,b) => b.Length.CompareTo(a.Length));
            directories.Add(root);
            foreach (string path in directories) Directory.Delete(LocalPath(path), false);
        }

        internal static string Current(string root) {
            Assembly self = typeof(Launcher).Assembly;
            ManifestResourceInfo index = self.GetManifestResourceInfo("LeafVein.index");
            Require(self.GetManifestResourceInfo("LeafVein.zip") == null && index != null &&
                (index.ResourceLocation & ResourceLocation.Embedded) != 0);
            var expected = new Dictionary<string, string>(StringComparer.Ordinal);
            var paths = new Layout();
            using (var stream = self.GetManifestResourceStream("LeafVein.index")) {
                Require(stream != null && stream.Length > 0 && stream.Length <= 2L * 1024 * 1024);
                using (var reader = new StreamReader(stream, Utf8, false)) {
                    string header = reader.ReadLine();
                    Require(header != null && header.Length > 13 && header.Length <= MaxPath + 13 &&
                        Regex.IsMatch(header, @"-[0-9A-F]{12}\z", RegexOptions.CultureInvariant));
                    string package = header.Substring(0, header.Length - 13);
                    Require(PackageName.IsMatch(package));
                    paths.Add("LeafVein.exe", package);
                    string row;
                    while ((row = reader.ReadLine()) != null) {
                        Require(expected.Count < MaxFiles - 1 && row.Length >= 66 && row.Length <= 65 + MaxPath &&
                            Regex.IsMatch(row, @"\A[0-9A-Fa-f]{64} ", RegexOptions.CultureInvariant));
                        string relative = row.Substring(65);
                        paths.Add(relative, package);
                        expected.Add(relative, row.Substring(0, 64).ToLowerInvariant());
                    }
                }
            }
            Require(expected.Count > 0);
            // The portable index is built before its own EXE exists. Only the
            // loaded launcher's image supplies that missing expected digest.
            long imageSize = 0;
            string image = LocalPath(self.Location);
            expected.Add("LeafVein.exe", FileHash(image, false, ref imageSize));
            return Scan(root, false, expected);
        }
    }
}
