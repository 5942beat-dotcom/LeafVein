using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using System.Runtime.InteropServices;

namespace LeafVein {
    internal static class WorkspaceTheme {
        static byte[] ReadBackground(string path, out string tone) {
            Launcher.CheckPath(path);
            if (!File.Exists(path) || !String.Equals(Path.GetExtension(path), ".png", StringComparison.OrdinalIgnoreCase))
                throw new InvalidDataException("请选择从叶脉编辑器导出的 4K PNG。");

            byte[] bytes;
            using (var stream = File.OpenRead(path))
            using (var reader = new BinaryReader(stream)) {
                long length = stream.Length;
                if (length < 64 || length > 10485760)
                    throw new InvalidDataException("PNG 文件大小须在 64 字节至 10 MiB 之间。");
                bytes = reader.ReadBytes((int)length);
                if (bytes.Length != length) throw new InvalidDataException("PNG 未读取完整。");
            }
            if (BitConverter.ToString(bytes, 0, 24) != "89-50-4E-47-0D-0A-1A-0A-00-00-00-0D-49-48-44-52-00-00-0F-00-00-00-08-70")
                throw new InvalidDataException("画布尺寸须为 3840 × 2160 PNG，请先用 Studio.html 排版。");

            try {
                using (var data = new MemoryStream(bytes, false))
                using (var image = Image.FromStream(data, false, true)) {
                    var bitmap = image as Bitmap;
                    if (bitmap == null || bitmap.Width != 3840 || bitmap.Height != 2160 ||
                        bitmap.RawFormat.Guid != ImageFormat.Png.Guid)
                        throw new InvalidDataException("图片尺寸或文件类型不受支持。");
                    tone = bitmap.GetPixel(1920, 1080).GetBrightness() < 0.5f ? "dark" : "light";
                }
            } catch (Exception e) {
                if (!(e is ArgumentException || e is ExternalException || e is OutOfMemoryException)) throw;
                throw new InvalidDataException("无法解码背景 PNG，图片可能已损坏。", e);
            }
            return bytes;
        }

        static byte[] ReadTemplate(string path) {
            Launcher.CheckPath(path);
            if (!File.Exists(path)) throw new InvalidDataException("未找到主题模板：" + path);
            var bytes = File.ReadAllBytes(path);
            if (bytes.Length == 0) throw new InvalidDataException("主题模板为空：" + path);
            return bytes;
        }

        static bool SameBytes(string path, byte[] bytes) {
            Launcher.CheckPath(path);
            if (!File.Exists(path)) return false;
            using (var reader = new BinaryReader(File.OpenRead(path))) {
                return reader.BaseStream.Length == bytes.Length && reader.ReadBytes(bytes.Length).SequenceEqual(bytes);
            }
        }

        internal sealed class ThemeFile {
            internal readonly string Target;
            internal readonly FileInfo Before;
            internal byte[] Data;
            string temp, backup;
            bool published;

            internal ThemeFile(string path) {
                Launcher.CheckPath(path);
                if (Directory.Exists(path)) throw new IOException("主题文件路径已被文件夹占用：" + path);
                Target = path;
                var info = new FileInfo(path);
                if (info.Exists) Before = info;
            }

            string Sibling() {
                var path = Path.Combine(Path.GetDirectoryName(Target), Path.GetRandomFileName());
                Launcher.CheckPath(path);
                if (File.Exists(path) || Directory.Exists(path)) throw new IOException("主题临时路径已被占用。");
                return path;
            }

            internal void Stage() {
                var path = Sibling();
                using (var output = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.None)) {
                    temp = path;
                    output.Write(Data, 0, Data.Length);
                }
            }

            internal void Publish() {
                Launcher.CheckPath(temp);
                Launcher.CheckPath(Target);
                if (Before == null) {
                    // Absence was recorded before preparing the images and templates.
                    File.Move(temp, Target);
                } else {
                    var current = new FileInfo(Target);
                    if (!current.Exists || current.Length != Before.Length || current.LastWriteTimeUtc != Before.LastWriteTimeUtc)
                        throw new IOException("主题文件已被其他程序更改：" + Target);
                    backup = Sibling();
                    File.Replace(temp, Target, backup);
                }
                published = true;
                temp = null;
            }

            internal void Undo() {
                if (!published && backup == null) return;
                if (backup != null) {
                    Launcher.CheckPath(backup);
                    if (!published && !File.Exists(backup)) return;
                }
                Launcher.CheckPath(Target);
                // ReplaceFile can fail after moving the original to its backup.
                if (!File.Exists(Target)) {
                    if (backup != null) File.Move(backup, Target);
                    return;
                }
                if (!published || !SameBytes(Target, Data))
                    throw new IOException("主题文件已被其他程序更改，未覆盖：" + Target + " 备份：" + backup);
                if (backup != null) File.Replace(backup, Target, null);
                else File.Delete(Target);
            }

            internal void Cleanup(bool complete) {
                // A failed restore must leave its original backup available.
                var remove = complete ? backup : temp;
                if (remove == null) return;
                Launcher.CheckPath(remove);
                File.Delete(remove);
            }
        }

        internal static void PublishAll(ThemeFile[] files) {
            Exception failure = null;
            try {
                foreach (var file in files) file.Stage();
                foreach (var file in files) file.Publish();
            } catch (Exception error) {
                failure = error;
                throw;
            } finally {
                var issues = new List<Exception>();
                for (int i = files.Length - 1; i >= 0; --i) {
                    if (failure != null) {
                        try { files[i].Undo(); } catch (Exception error) { issues.Add(error); }
                    }
                    try { files[i].Cleanup(failure == null); } catch (Exception error) { issues.Add(error); }
                }
                if (issues.Count != 0) {
                    if (failure != null) issues.Insert(0, failure);
                    throw new AggregateException("主题文件恢复或清理失败。", issues);
                }
            }
        }

        internal static void Prepare(string package, string home) {
            var templates = Path.Combine(package, "themes");
            var active = Path.Combine(home, "active");
            Launcher.CheckPath(active);
            var art = new ThemeFile(Path.Combine(active, "background.png"));
            var css = new ThemeFile(Path.Combine(active, "theme.css"));
            var json = new ThemeFile(Path.Combine(active, "theme.json"));
            var day = Path.Combine(templates, "background.png");
            bool install = art.Before == null;
            Launcher.CheckPath(art.Target);
            using (var held = install ? null : File.OpenRead(art.Target)) {
                string tone;
                art.Data = ReadBackground(install ? day : art.Target, out tone);
                // The renderer also follows appearance for a cached copy of the day print.
                if (install || SameBytes(day, art.Data)) {
                    var night = Path.Combine(templates, "dark", "background.png");
                    Launcher.CheckPath(night);
                    if (!File.Exists(night)) throw new InvalidDataException("未找到内置夜间壁纸。");
                    string nightTone;
                    ReadBackground(night, out nightTone);
                }
                css.Data = ReadTemplate(Path.Combine(templates, tone, "theme.css"));
                json.Data = ReadTemplate(Path.Combine(templates, "theme.json"));
                Launcher.CheckPath(active);
                Directory.CreateDirectory(active);
                PublishAll(install ? new[] { art, css, json } : new[] { css, json });
            }
        }
    }
}
