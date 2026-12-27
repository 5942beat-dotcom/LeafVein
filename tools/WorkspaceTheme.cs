using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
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

        static void WriteAtomic(string path, byte[] bytes, bool replace) {
            Launcher.CheckPath(path);
            var temp = Path.Combine(Path.GetDirectoryName(path), Path.GetRandomFileName());
            Launcher.CheckPath(temp);
            bool pending = false;
            try {
                using (var output = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None)) {
                    pending = true;
                    output.Write(bytes, 0, bytes.Length);
                }
                Launcher.CheckPath(temp);
                Launcher.CheckPath(path);
                if (replace && File.Exists(path)) File.Replace(temp, path, null);
                else File.Move(temp, path);
                pending = false;
            } finally {
                if (pending) {
                    Launcher.CheckPath(temp);
                    File.Delete(temp);
                }
            }
        }

        internal static void Prepare(string package, string home) {
            var templates = Path.Combine(package, "themes");
            var active = Path.Combine(home, "active");
            var art = Path.Combine(active, "background.png");
            var cssPath = Path.Combine(active, "theme.css");
            var jsonPath = Path.Combine(active, "theme.json");
            Launcher.CheckPath(active);
            foreach (var path in new[] { art, cssPath, jsonPath }) {
                Launcher.CheckPath(path);
                if (Directory.Exists(path)) throw new IOException("主题文件路径已被文件夹占用：" + path);
            }

            bool install = !File.Exists(art);
            string tone;
            var image = ReadBackground(install ? Path.Combine(templates, "background.png") : art, out tone);
            var json = ReadTemplate(Path.Combine(templates, "theme.json"));
            var css = ReadTemplate(Path.Combine(templates, tone, "theme.css"));

            Launcher.CheckPath(active);
            Directory.CreateDirectory(active);
            // Never replace a user background, even if it appeared during preparation.
            if (install) WriteAtomic(art, image, false);
            WriteAtomic(cssPath, css, true);
            WriteAtomic(jsonPath, json, true);
        }
    }
}
