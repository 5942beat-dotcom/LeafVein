using System;
using System.IO;
using System.Net;
using System.Net.Cache;
using System.Text.RegularExpressions;
using System.Threading;

namespace LeafVein {
    internal static class UpdateTransfer {
        const string Releases = "/5942beat-dotcom/LeafVein/releases/";
        const string Number = @"(?:0|[1-9][0-9]*)";
        const string Version = Number + @"\." + Number + @"\." + Number;
        const int RedirectLimit = 5;
        const int TimeoutMs = 30000;
        const int BufferSize = 65536;

        // The standalone Framework compiler emits no target-framework attribute.
        // Configure the dedicated --updates process before the first web request.
        // Do not pin a TLS version, change the proxy or replace certificate checks.
        internal static void ConfigureTransport() {
            AppContext.SetSwitch("Switch.System.Net.DontEnableSchUseStrongCrypto", false);
            AppContext.SetSwitch("Switch.System.Net.DontEnableSystemDefaultTlsVersions", false);
        }

        // Only a 404 at the GitHub release endpoint can mean an absent manifest.
        // A stale CDN URL, a policy error or a timeout must not imply "up to date".
        internal sealed class MissingAsset : IOException {
            internal MissingAsset() : base("GitHub 发行页未找到此附件。") {}
        }

        static Uri AssetUri(string release, string asset) {
            if (release == null || (release != "latest" && !Regex.IsMatch(release, @"\Av" + Version + @"\z")))
                throw new InvalidDataException("更新版本无效。");
            if (asset == null || (asset != "LeafVein.updates" && asset != "LeafVein.updates.sig" &&
                !Regex.IsMatch(asset, @"\ALeafVein-" + Version + @"(?:-Voice)?-win-x64\.(?:exe|zip)\z")))
                throw new InvalidDataException("更新附件无效。");
            string path = release == "latest" ? "latest/download/" : "download/" + release + "/";
            return new Uri("https://github.com" + Releases + path + asset, UriKind.Absolute);
        }

        internal static bool Allowed(Uri uri) {
            if (uri == null || !uri.IsAbsoluteUri || uri.Scheme != Uri.UriSchemeHttps || uri.Port != 443 ||
                uri.UserInfo.Length != 0 || uri.Fragment.Length != 0 || !uri.IsWellFormedOriginalString() ||
                uri.OriginalString.StartsWith("https://@", StringComparison.OrdinalIgnoreCase)) return false;
            return uri.Host == "github.com" || uri.Host == "release-assets.githubusercontent.com" ||
                uri.Host == "objects.githubusercontent.com";
        }

        static Uri Redirect(Uri current, string location, string asset) {
            Uri next;
            if (String.IsNullOrWhiteSpace(location) || !Uri.TryCreate(current, location, out next) || !Allowed(next))
                throw new InvalidDataException("更新下载地址无效。");
            // GitHub resolves latest to a tagged release before issuing a signed asset URL.
            if (next.Host == "github.com" && (current.Host != "github.com" ||
                current.AbsolutePath != Releases + "latest/download/" + asset || next.Query.Length != 0 ||
                !Regex.IsMatch(next.AbsolutePath, @"\A" + Releases + "download/v" + Version + "/" + Regex.Escape(asset) + @"\z")))
                throw new InvalidDataException("更新下载地址无效。");
            return next;
        }

        static void CheckOutput(Stream output, long limit) {
            if (limit < 0) throw new ArgumentOutOfRangeException("limit");
            if (output == null || !output.CanWrite || (output.CanSeek && (output.Length != 0 || output.Position != 0)))
                throw new ArgumentException("需要新建的可写流。", "output");
        }

        internal static void Copy(Stream input, Stream output, long limit, CancellationToken cancel, Action<long> progress) {
            cancel.ThrowIfCancellationRequested();
            CheckOutput(output, limit);
            if (input == null || !input.CanRead) throw new ArgumentException("需要可读流。", "input");
            byte[] buffer = new byte[BufferSize];
            long written = 0;
            for (;;) {
                cancel.ThrowIfCancellationRequested();
                long remaining = limit - written;
                // At the exact limit, probe for EOF without writing an extra byte.
                int wanted = remaining == 0 ? 1 : (int)Math.Min(remaining, buffer.Length);
                int count = input.Read(buffer, 0, wanted);
                cancel.ThrowIfCancellationRequested();
                if (count == 0) return;
                if (count > remaining) throw new InvalidDataException("更新文件超过大小限制。");
                output.Write(buffer, 0, count);
                written += count;
                if (progress != null) progress(written);
            }
        }

        static HttpWebResponse Open(HttpWebRequest request) {
            try {
                return (HttpWebResponse)request.GetResponse();
            } catch (WebException error) {
                var response = error.Response as HttpWebResponse;
                bool missing = response != null && response.StatusCode == HttpStatusCode.NotFound &&
                    request.RequestUri.Host == "github.com";
                if (error.Response != null) error.Response.Close();
                if (missing) throw new MissingAsset();
                throw;
            }
        }

        static void Receive(Uri uri, string asset, Stream output, long limit, CancellationToken cancel, Action<long> progress) {
            for (int redirects = 0; ; redirects++) {
                cancel.ThrowIfCancellationRequested();
                if (!Allowed(uri)) throw new InvalidDataException();
                var request = WebRequest.CreateHttp(uri);
                request.Method = WebRequestMethods.Http.Get;
                request.AllowAutoRedirect = false;
                request.UseDefaultCredentials = false;
                request.PreAuthenticate = false;
                request.CookieContainer = null;
                request.CachePolicy = new RequestCachePolicy(RequestCacheLevel.NoCacheNoStore);
                request.AutomaticDecompression = DecompressionMethods.None;
                request.UserAgent = "LeafVein-Updater";
                request.Timeout = TimeoutMs;
                request.ReadWriteTimeout = TimeoutMs;
                using (cancel.Register(request.Abort))
                using (var response = Open(request)) {
                    cancel.ThrowIfCancellationRequested();
                    int status = (int)response.StatusCode;
                    if (status == 301 || status == 302 || status == 303 || status == 307 || status == 308) {
                        if (redirects >= RedirectLimit) throw new InvalidDataException();
                        uri = Redirect(uri, response.Headers[HttpResponseHeader.Location], asset);
                        continue;
                    }
                    long length = response.ContentLength;
                    if (response.StatusCode != HttpStatusCode.OK || length > limit) throw new InvalidDataException();
                    long received = 0;
                    using (var input = response.GetResponseStream()) {
                        Copy(input, output, length < 0 ? limit : length, cancel, delegate(long total) {
                            received = total;
                            if (progress != null) progress(total);
                        });
                    }
                    if (length >= 0 && received != length) throw new InvalidDataException();
                    cancel.ThrowIfCancellationRequested();
                    return;
                }
            }
        }

        internal static void Download(string release, string asset, Stream output, long limit, CancellationToken cancel, Action<long> progress) {
            cancel.ThrowIfCancellationRequested();
            try {
                CheckOutput(output, limit);
                Uri uri = AssetUri(release, asset);
                using (var deadline = CancellationTokenSource.CreateLinkedTokenSource(cancel)) {
                    deadline.CancelAfter(TimeSpan.FromMinutes(15));
                    Receive(uri, asset, output, limit, deadline.Token, progress);
                    deadline.Token.ThrowIfCancellationRequested();
                }
            } catch (MissingAsset) {
                cancel.ThrowIfCancellationRequested();
                throw;
            } catch (Exception) {
                // A signed redirect or a local stream error may contain private details.
                cancel.ThrowIfCancellationRequested();
                throw new IOException("更新文件下载失败，请稍后重试。");
            }
        }
    }
}
