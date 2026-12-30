using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using Microsoft.Win32.SafeHandles;
using ThemeFile = LeafVein.WorkspaceTheme.ThemeFile;

namespace LeafVein {
    // The caller owns the lifecycle gate and commits only after the renderer
    // acknowledges the requested theme. Both launch modes use home\active.
    internal static class DesktopThemeImport {
        const int Width = 3840, Height = 2160;
        const int PrintLimit = 10 * 1024 * 1024;
        const int SourceLimit = 24 * 1024 * 1024;
        const int MaxSide = 12000, MaxPixels = 48000000;
        const string InvalidImage = "无法解码壁纸，图片格式不符或文件已损坏。";
        const string LayoutKeyword = "LeafVein.Layout\0";
        static readonly uint[] CrcTable = MakeCrcTable();

        [StructLayout(LayoutKind.Sequential)]
        struct FileDetails {
            internal uint Attributes;
            internal System.Runtime.InteropServices.ComTypes.FILETIME Created, Accessed, Written;
            internal uint Volume, SizeHigh, SizeLow, Links, IndexHigh, IndexLow;
        }

        [DllImport("kernel32.dll", SetLastError = true)]
        static extern bool GetFileInformationByHandle(SafeFileHandle handle, out FileDetails details);

        static string LocalPath(string value) {
            if (String.IsNullOrWhiteSpace(value) || value.Length < 3 || value[1] != ':' ||
                (value[2] != '\\' && value[2] != '/') || value.IndexOf(':', 2) >= 0)
                throw new IOException("请选择本机固定磁盘上的文件或目录。 ");
            string path = Path.GetFullPath(value);
            Launcher.CheckPath(path);
            return path;
        }

        static FileStream OpenFile(string path, FileShare share = FileShare.Read) {
            Launcher.CheckPath(path);
            var stream = new FileStream(path, FileMode.Open, FileAccess.Read, share);
            try {
                FileDetails details;
                if (!GetFileInformationByHandle(stream.SafeFileHandle, out details))
                    throw new IOException("无法核实主题文件。", new Win32Exception(Marshal.GetLastWin32Error()));
                if (details.Links != 1 || ((FileAttributes)details.Attributes &
                    (FileAttributes.Directory | FileAttributes.ReparsePoint | FileAttributes.Device)) != 0)
                    throw new IOException("主题文件不能是链接或设备。 ");
                return stream;
            } catch {
                stream.Dispose();
                throw;
            }
        }

        static byte[] ReadBytes(string path, int minimum, int maximum) {
            using (var reader = new BinaryReader(OpenFile(path))) {
                long length = reader.BaseStream.Length;
                if (length < minimum || length > maximum)
                    throw new InvalidDataException("主题文件为空、过小或超过大小限制。 ");
                byte[] data = reader.ReadBytes((int)length);
                if (data.Length != length) throw new EndOfStreamException("主题文件未读取完整。 ");
                return data;
            }
        }

        static byte[] Template(string path, int maximum) {
            byte[] data = ReadBytes(path, 1, maximum);
            string text = new UTF8Encoding(false, true).GetString(data);
            if (String.IsNullOrWhiteSpace(text.TrimStart('\ufeff')) || text.IndexOf('\0') >= 0)
                throw new InvalidDataException("主题模板为空或已损坏。 ");
            return data;
        }

        static bool SameDay(string path, byte[] data) {
            Launcher.CheckPath(path);
            if (!File.Exists(path)) return false;
            using (var reader = new BinaryReader(OpenFile(path))) {
                return reader.BaseStream.Length == data.Length &&
                    reader.ReadBytes(data.Length).SequenceEqual(data);
            }
        }

        static uint[] MakeCrcTable() {
            var table = new uint[256];
            for (int i = 0; i < table.Length; ++i) {
                uint value = (uint)i;
                for (int bit = 0; bit < 8; ++bit)
                    value = (value >> 1) ^ ((value & 1) == 0 ? 0u : 0xedb88320u);
                table[i] = value;
            }
            return table;
        }

        static uint BigEndian(byte[] data, int offset) {
            return ((uint)data[offset] << 24) | ((uint)data[offset + 1] << 16) |
                ((uint)data[offset + 2] << 8) | data[offset + 3];
        }

        // Studio inserts its bounded tEXt chunk directly after IHDR. Never
        // interpret layout text here. The renderer validates its numeric model.
        static int CheckPng(byte[] data) {
            if (BitConverter.ToString(data, 0, 16) != "89-50-4E-47-0D-0A-1A-0A-00-00-00-0D-49-48-44-52")
                throw new InvalidDataException(InvalidImage);
            CheckDimensions(BigEndian(data, 16), BigEndian(data, 20));
            int layout = 0;
            bool pixels = false;
            for (int pos = 8; pos <= data.Length - 12; ) {
                uint size = BigEndian(data, pos);
                if (size > data.Length - pos - 12) break;
                int end = pos + 8 + (int)size;
                uint crc = 0xffffffffu;
                for (int i = pos + 4; i < end; ++i)
                    crc = CrcTable[(crc ^ data[i]) & 255] ^ (crc >> 8);
                if (~crc != BigEndian(data, end)) throw new InvalidDataException(InvalidImage);
                uint type = BigEndian(data, pos + 4);
                if (type == 0x49484452 && pos != 8) break;
                if (type == 0x6163544c) throw new InvalidDataException("请选择静态 PNG 或 JPEG 图片。 ");
                if (type == 0x49444154 && size != 0) pixels = true;
                if (type == 0x49454e44) {
                    if (pixels && size == 0 && end + 4 == data.Length) return layout;
                    break;
                }
                if (pos == 33 && type == 0x74455874 && size > LayoutKeyword.Length &&
                    size <= LayoutKeyword.Length + 1024 &&
                    Encoding.ASCII.GetString(data, pos + 8, LayoutKeyword.Length) == LayoutKeyword)
                    layout = (int)size + 12;
                pos = end + 4;
            }
            throw new InvalidDataException(InvalidImage);
        }

        static void CheckDimensions(long width, long height) {
            if (width < 1 || height < 1 || width > MaxSide || height > MaxSide || width * height > MaxPixels)
                throw new InvalidDataException("图片单边不得超过 12000 像素，总像素不得超过 4800 万。 ");
        }

        static int Word(byte[] data, int offset) {
            return (data[offset] << 8) | data[offset + 1];
        }

        // Check the frame dimensions before handing compressed data to WIC.
        static void CheckJpeg(byte[] data) {
            if (Word(data, 0) != 0xffd8 || Word(data, data.Length - 2) != 0xffd9)
                throw new InvalidDataException(InvalidImage);
            bool frame = false;
            int pos = 2;
            while (pos < data.Length - 2) {
                if (data[pos++] != 0xff) break;
                while (pos < data.Length && data[pos] == 0xff) ++pos;
                if (pos >= data.Length - 2) break;
                int marker = data[pos++];
                if (marker == 1) continue;
                if (marker == 0 || (marker >= 0xd0 && marker <= 0xd9)) break;
                int size = Word(data, pos);
                if (size < 2 || size > data.Length - pos - 2) break;
                if (marker == 0xda) {
                    if (frame && size >= 6 && pos + size < data.Length - 2) return;
                    break;
                }
                if (marker >= 0xc0 && marker <= 0xcf && marker != 0xc4 && marker != 0xc8 && marker != 0xcc) {
                    if (frame || size < 8 || size != 8 + 3 * data[pos + 7]) break;
                    CheckDimensions(Word(data, pos + 5), Word(data, pos + 3));
                    frame = true;
                }
                pos += size;
            }
            throw new InvalidDataException(InvalidImage);
        }

        static BitmapSource Orient(BitmapSource source, int orientation) {
            if (orientation < 2 || orientation > 8) return source;
            var matrix = Matrix.Identity;
            if (orientation == 2 || orientation == 4 || orientation == 5 || orientation == 7)
                matrix.Scale(-1, 1);
            if (orientation == 3 || orientation == 4) matrix.Rotate(180);
            if (orientation == 5 || orientation == 8) matrix.Rotate(270);
            if (orientation == 6 || orientation == 7) matrix.Rotate(90);
            return new TransformedBitmap(source, new MatrixTransform(matrix));
        }

        static BitmapSource Fit(BitmapSource source) {
            int w = source.PixelWidth, h = source.PixelHeight;
            if (w == Width && h == Height) return source;
            int cropWidth = Math.Min(w, Math.Max(1, (int)Math.Round(h * (double)Width / Height)));
            int cropHeight = Math.Min(h, Math.Max(1, (int)Math.Round(w * (double)Height / Width)));
            var crop = new CroppedBitmap(source, new Int32Rect((w - cropWidth) / 2,
                (h - cropHeight) / 2, cropWidth, cropHeight));
            var scaled = new TransformedBitmap(crop,
                new ScaleTransform((double)Width / cropWidth, (double)Height / cropHeight));
            if (scaled.PixelWidth != Width || scaled.PixelHeight != Height)
                throw new InvalidDataException("无法生成 3840 × 2160 壁纸。 ");
            return scaled;
        }

        static byte[] Encode(BitmapSource source, byte[] original, int layout) {
            var encoder = new PngBitmapEncoder();
            encoder.Frames.Add(BitmapFrame.Create(source));
            using (var output = new MemoryStream()) {
                encoder.Save(output);
                if (output.Length + layout > PrintLimit)
                    throw new InvalidDataException("转换后的 4K PNG 超过 10 MiB，请先用工坊调整图片。 ");
                if (layout == 0) return output.ToArray();
                var result = new byte[(int)output.Length + layout];
                var encoded = output.GetBuffer();
                Buffer.BlockCopy(encoded, 0, result, 0, 33);
                Buffer.BlockCopy(original, 33, result, 33, layout);
                Buffer.BlockCopy(encoded, 33, result, 33 + layout, (int)output.Length - 33);
                return result;
            }
        }

        static string Tone(byte[] pixels, int index) {
            // Match Read-LeafImage and WorkspaceTheme, including the 0.5 boundary.
            return System.Drawing.Color.FromArgb(pixels[index + 2], pixels[index + 1], pixels[index])
                .GetBrightness() < 0.5f ? "dark" : "light";
        }

        static byte[] ReadImage(string path, bool requirePrint, out string tone) {
            string extension = Path.GetExtension(path).ToLowerInvariant();
            bool png = extension == ".png";
            if (!png && (requirePrint || (extension != ".jpg" && extension != ".jpeg")))
                throw new InvalidDataException("请选择 PNG、JPG 或 JPEG 图片。 ");
            byte[] data = ReadBytes(path, 64, requirePrint ? PrintLimit : SourceLimit);
            int layout = png ? CheckPng(data) : 0;
            if (!png) CheckJpeg(data);
            try {
                using (var input = new MemoryStream(data, false)) {
                    const BitmapCreateOptions options = BitmapCreateOptions.PreservePixelFormat |
                        BitmapCreateOptions.IgnoreColorProfile;
                    BitmapDecoder decoder = png
                        ? (BitmapDecoder)new PngBitmapDecoder(input, options, BitmapCacheOption.None)
                        : new JpegBitmapDecoder(input, options, BitmapCacheOption.None);
                    if (decoder.Frames.Count != 1) throw new InvalidDataException(InvalidImage);
                    BitmapFrame frame = decoder.Frames[0];
                    int w = frame.PixelWidth, h = frame.PixelHeight;
                    CheckDimensions(w, h);
                    bool ready = png && w == Width && h == Height;
                    if ((requirePrint && !ready) || (ready && data.Length > PrintLimit))
                        throw new InvalidDataException("4K 壁纸须为 3840 × 2160、最大 10 MiB 的 PNG。 ");

                    // Copy every scan line, including regions that a crop would discard.
                    var converted = new FormatConvertedBitmap(frame, PixelFormats.Bgra32, null, 0);
                    int stride = checked(w * 4);
                    var pixels = new byte[checked(stride * h)];
                    converted.CopyPixels(pixels, stride, 0);
                    if (ready) {
                        tone = Tone(pixels, (h / 2) * stride + (w / 2) * 4);
                        // Both the automatic day/night switch and v1 layout keys use
                        // the exact PNG bytes, including Studio's optional layout.
                        return data;
                    }
                    int orientation = 1;
                    if (!png) {
                        var metadata = frame.Metadata as BitmapMetadata;
                        object value = metadata == null ? null : metadata.GetQuery("/app1/ifd/{ushort=274}");
                        if (value is ushort) orientation = (ushort)value;
                    }
                    var bitmap = BitmapSource.Create(w, h, 96, 96, PixelFormats.Bgra32, null, pixels, stride);
                    var print = Fit(Orient(bitmap, orientation));
                    var center = new byte[4];
                    print.CopyPixels(new Int32Rect(Width / 2, Height / 2, 1, 1), center, 4, 0);
                    tone = Tone(center, 0);
                    return Encode(print, data, layout);
                }
            } catch (InvalidDataException) {
                throw;
            } catch (Exception error) {
                if (!(error is ArgumentException || error is FormatException || error is IOException ||
                    error is InvalidOperationException || error is NotSupportedException ||
                    error is ExternalException || error is OverflowException || error is OutOfMemoryException)) throw;
                throw new InvalidDataException(InvalidImage, error);
            }
        }

        sealed class Transaction : IDisposable {
            readonly ThemeFile[] files;
            int published;
            bool committed, disposed;

            internal Transaction(ThemeFile[] files) { this.files = files; }

            internal void Publish() {
                foreach (var file in files) file.Stage();
                foreach (var file in files) {
                    // Deny in-place writes while allowing ReplaceFile to rename the
                    // original. ThemeFile also checks its pre-preparation snapshot.
                    using (var guard = file.Before == null ? null :
                        OpenFile(file.Target, FileShare.Read | FileShare.Delete)) {
                        file.Publish();
                        ++published;
                    }
                }
            }

            internal void Commit() {
                if (disposed) throw new ObjectDisposedException("DesktopThemeImport");
                committed = true;
            }

            void Undo(int index) {
                var file = files[index];
                if (index >= published) {
                    // A failed ReplaceFile can already have moved the original.
                    file.Undo();
                    return;
                }
                Launcher.CheckPath(file.Target);
                if (!File.Exists(file.Target)) {
                    if (file.Before == null && !Directory.Exists(file.Target)) return;
                    // A deletion after a successful publish belongs to the editor.
                    // Leave the private backup available for manual recovery.
                    throw new IOException("主题文件已被移除或替换，未覆盖后续更改：" + file.Target);
                }
                using (OpenFile(file.Target, FileShare.Read | FileShare.Delete)) {
                    // Undo compares every published byte and retains the original
                    // backup on a conflict. Continue restoring independent files.
                    file.Undo();
                }
            }

            internal void Finish(Exception failure) {
                if (disposed) return;
                disposed = true;
                var issues = new List<Exception>();
                for (int i = files.Length - 1; i >= 0; --i) {
                    if (!committed) {
                        try { Undo(i); } catch (Exception error) { issues.Add(error); }
                    }
                    try { files[i].Cleanup(committed); } catch (Exception error) { issues.Add(error); }
                }
                if (issues.Count != 0) {
                    if (failure != null) issues.Insert(0, failure);
                    throw new AggregateException("主题文件恢复或清理失败。", issues);
                }
            }

            public void Dispose() { Finish(null); }
        }

        internal static IDisposable Begin(string package, string home, string image, bool useDefault, out Action commit) {
            commit = null;
            if (useDefault && !String.IsNullOrEmpty(image))
                throw new ArgumentException("恢复默认壁纸时不能同时指定图片。", "image");
            string templates = Path.Combine(LocalPath(package), "themes");
            string active = Path.Combine(LocalPath(home), "active");
            Launcher.CheckPath(active);
            // Capture prior existence before decoding or reading any template.
            var art = new ThemeFile(Path.Combine(active, "background.png"));
            var css = new ThemeFile(Path.Combine(active, "theme.css"));
            var json = new ThemeFile(Path.Combine(active, "theme.json"));
            string day = Path.Combine(templates, "background.png");
            string selected = String.IsNullOrEmpty(image)
                ? (!useDefault && art.Before != null ? art.Target : day)
                : LocalPath(image);
            bool reuse = String.Equals(selected, art.Target, StringComparison.OrdinalIgnoreCase);
            bool builtin = String.Equals(selected, day, StringComparison.OrdinalIgnoreCase);
            Transaction change = null;
            try {
                using (var held = reuse ? OpenFile(art.Target) : null) {
                    string tone;
                    art.Data = ReadImage(selected, builtin || reuse, out tone);
                    if (builtin || SameDay(day, art.Data)) {
                        string nightTone;
                        ReadImage(Path.Combine(templates, "dark", "background.png"), true, out nightTone);
                    }
                    css.Data = Template(Path.Combine(templates, tone, "theme.css"), 256 * 1024);
                    json.Data = Template(Path.Combine(templates, "theme.json"), 1024 * 1024);
                    Launcher.CheckPath(active);
                    Directory.CreateDirectory(active);
                    Launcher.CheckPath(active);
                    change = new Transaction(reuse ? new[] { css, json } : new[] { art, css, json });
                    change.Publish();
                }
                commit = change.Commit;
                return change;
            } catch (Exception failure) {
                if (change != null) change.Finish(failure);
                throw;
            }
        }
    }
}
