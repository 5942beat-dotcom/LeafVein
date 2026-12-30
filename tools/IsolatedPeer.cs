using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Cache;
using System.Runtime.Serialization.Json;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Xml;
using System.Xml.Linq;

namespace LeafVein {
    internal static class IsolatedPeer {
        const int Port = 9437;
        const int TimeoutMs = 2000;
        const int MaxBytes = 256 * 1024;
        const string VersionUrl = "http://127.0.0.1:9437/json/version";
        const string ListUrl = "http://127.0.0.1:9437/json/list";
        const string InvalidIdentity = "独立窗口返回的身份信息无效。";
        const string WrongOwner = "独立窗口的本机端口归属不符，已停止连接。";
        static readonly Regex Socket = new Regex(
            @"\A(?i:ws://(?:127\.0\.0\.1|localhost|\[::1\])):9437/devtools/(browser|page)/([A-Za-z0-9._-]{1,200})\z",
            RegexOptions.CultureInvariant);
        static readonly Regex Workspace = new Regex(
            @"\Aapp://(?:-/index\.html|codex/(?:index\.html)?)(?:[?#]|\z)", RegexOptions.CultureInvariant);

        internal static bool Free() {
            // An unreadable IPv4 or IPv6 table must propagate the failure.
            return Listener.ForPort(Port).Length == 0;
        }

        static void RequireOwner(Listener[] rows, int pid) {
            if (pid <= 0 || rows == null || rows.Length != 1 || rows[0] == null ||
                rows[0].LocalAddress != "127.0.0.1" || rows[0].OwningProcess != (uint)pid)
                throw new InvalidOperationException(WrongOwner);
        }

        static byte[] ReadBody(Stream stream, long length) {
            if (length < -1 || length > MaxBytes) throw new InvalidDataException(InvalidIdentity);
            var buffer = new byte[8192];
            using (var body = new MemoryStream()) {
                int count;
                while ((count = stream.Read(buffer, 0, Math.Min(buffer.Length, MaxBytes + 1 - (int)body.Length))) != 0) {
                    if (body.Length + count > MaxBytes) throw new InvalidDataException(InvalidIdentity);
                    body.Write(buffer, 0, count);
                }
                if (length >= 0 && body.Length != length) throw new InvalidDataException(InvalidIdentity);
                return body.ToArray();
            }
        }

        // The response supplies identifiers only. No returned address is ever requested.
        static byte[] Request(bool list) {
            var request = WebRequest.CreateHttp(list ? ListUrl : VersionUrl);
            request.Method = "GET";
            request.Proxy = null;
            request.AllowAutoRedirect = false;
            request.UseDefaultCredentials = false;
            request.KeepAlive = false;
            request.AutomaticDecompression = DecompressionMethods.None;
            request.CachePolicy = new RequestCachePolicy(RequestCacheLevel.NoCacheNoStore);
            request.MaximumResponseHeadersLength = 16;
            request.Timeout = request.ReadWriteTimeout = TimeoutMs;
            // ReadWriteTimeout alone would allow an indefinitely trickling response.
            using (var deadline = new Timer(state => request.Abort(), null, TimeoutMs, Timeout.Infinite)) {
                try {
                    using (var response = (HttpWebResponse)request.GetResponse()) {
                        if (response.StatusCode != HttpStatusCode.OK || !String.IsNullOrEmpty(response.ContentEncoding))
                            throw new InvalidDataException(InvalidIdentity);
                        using (var stream = response.GetResponseStream())
                            return ReadBody(stream, response.ContentLength);
                    }
                } catch (WebException error) {
                    if (error.Response != null) error.Response.Close();
                    if (error.Status == WebExceptionStatus.ConnectFailure || error.Status == WebExceptionStatus.Timeout ||
                        error.Status == WebExceptionStatus.RequestCanceled) return null;
                    throw new InvalidDataException(InvalidIdentity);
                }
            }
        }

        // The framework JSON reader preserves member types and duplicate names.
        // Read the data model only, without constructing response-specified types.
        static XElement Parse(byte[] data, string kind) {
            if (data == null || data.Length == 0 || data.Length > MaxBytes) throw new InvalidDataException(InvalidIdentity);
            var limits = new XmlDictionaryReaderQuotas { MaxDepth = 12, MaxStringContentLength = MaxBytes };
            try {
                using (var reader = JsonReaderWriterFactory.CreateJsonReader(data, 0, data.Length,
                    new UTF8Encoding(false, true), limits, null)) {
                    var root = XElement.Load(reader, LoadOptions.PreserveWhitespace);
                    if ((string)root.Attribute("type") != kind) throw new InvalidDataException(InvalidIdentity);
                    return root;
                }
            } catch (XmlException) { throw new InvalidDataException(InvalidIdentity); }
            catch (DecoderFallbackException) { throw new InvalidDataException(InvalidIdentity); }
        }

        static string Field(XElement item, string name) {
            var fields = item.Elements(name).Take(2).ToArray();
            if (fields.Length > 1) throw new InvalidDataException(InvalidIdentity);
            return fields.Length == 1 && (string)fields[0].Attribute("type") == "string" ? fields[0].Value : null;
        }

        static string SocketId(string url, string kind) {
            if (url == null) return null;
            var match = Socket.Match(url);
            if (!match.Success || match.Groups[1].Value != kind) return null;
            var id = match.Groups[2].Value;
            return WorkspaceProcesses.ValidBrowserId(id) ? id : null;
        }

        static string BrowserId(byte[] data) {
            var version = Parse(data, "object");
            var id = SocketId(Field(version, "webSocketDebuggerUrl"), "browser");
            if (id == null) throw new InvalidDataException(InvalidIdentity);
            return id;
        }

        static bool HasPage(byte[] data) {
            var targets = Parse(data, "array");
            var pages = new HashSet<string>(StringComparer.Ordinal);
            foreach (var item in targets.Elements()) {
                if ((string)item.Attribute("type") != "object") throw new InvalidDataException(InvalidIdentity);
                if (Field(item, "type") != "page") continue;
                var url = Field(item, "url");
                if (url == null || !Workspace.IsMatch(url)) continue;
                var id = Field(item, "id");
                if (!WorkspaceProcesses.ValidBrowserId(id) || SocketId(Field(item, "webSocketDebuggerUrl"), "page") != id)
                    continue;
                if (!pages.Add(id)) throw new InvalidDataException(InvalidIdentity);
            }
            return pages.Count != 0;
        }

        static string Handshake(int pid, bool ownerOnly, Func<Listener[]> snapshot, Func<bool, byte[]> read) {
            if (pid <= 0) throw new InvalidOperationException(WrongOwner);
            var before = snapshot();
            if (before != null && before.Length == 0) return null;
            RequireOwner(before, pid);
            try {
                var version = read(false);
                if (version == null) return null;
                var id = BrowserId(version);
                if (!ownerOnly) {
                    RequireOwner(snapshot(), pid);
                    var targets = read(true);
                    if (targets == null || !HasPage(targets)) return null;
                }
                return id;
            } finally {
                RequireOwner(snapshot(), pid);
            }
        }

        internal static string Identify(int pid, bool ownerOnly) {
            return Handshake(pid, ownerOnly, () => Listener.ForPort(Port), Request);
        }
    }
}
