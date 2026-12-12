using System;
using System.Collections.Generic;
using System.IO;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

namespace Bloomverse.Widget
{
    internal sealed class LinkInvitation
    {
        private static readonly Regex Format = new Regex(
            @"\Ahttps://([^/\\@?#%\s]+)/online/garden#widget=([0-9a-f]{64})\z", RegexOptions.CultureInvariant);

        internal Uri Origin { get; private set; }
        internal string Code { get; private set; }

        internal static LinkInvitation Parse(string input)
        {
            if (String.IsNullOrEmpty(input) || input.Length > 512) return null;
            Match match = Format.Match(input);
            Uri origin;
            if (!match.Success || !TryOrigin("https://" + match.Groups[1].Value, out origin)) return null;
            return new LinkInvitation { Origin = origin, Code = match.Groups[2].Value };
        }

        internal static bool TryOrigin(string value, out Uri origin)
        {
            origin = null;
            Uri parsed;
            if (String.IsNullOrEmpty(value) || !Uri.TryCreate(value, UriKind.Absolute, out parsed) ||
                !parsed.IsWellFormedOriginalString() || parsed.Scheme != Uri.UriSchemeHttps ||
                parsed.UserInfo.Length != 0 || parsed.AbsolutePath != "/" ||
                parsed.Query.Length != 0 || parsed.Fragment.Length != 0 || parsed.Host.Length == 0)
                return false;
            origin = new UriBuilder(Uri.UriSchemeHttps, parsed.IdnHost, parsed.Port).Uri;
            return true;
        }
    }

    public sealed class LinkProjection
    {
        public int version { get; set; }
        public string plantId { get; set; }
        public string avatar { get; set; }
        public string personality { get; set; }
        public string accessToken { get; set; }

        internal bool Valid()
        {
            Guid plant;
            return version == 1 && Guid.TryParseExact(plantId, "D", out plant) && plant != Guid.Empty &&
                (avatar == "fred" || avatar == "bella" || avatar == "spike" || avatar == "monti") &&
                (personality == "philosopher" || personality == "restless" || personality == "sleepy" ||
                    personality == "grumpy" || personality == "artist");
        }

        internal static bool IsSecret(string value)
        {
            return value != null && value.Length == 64 && Regex.IsMatch(value, @"\A[0-9a-f]{64}\z", RegexOptions.CultureInvariant);
        }
    }

    public sealed class LinkState
    {
        public string Origin { get; set; }
        public string Token { get; set; }
        public LinkProjection Projection { get; set; }
        public long VerifiedTicks { get; set; }
        public bool Expired { get; set; }

        internal bool IsLinked { get { return Origin != null; } }

        internal bool IsCurrent(DateTime utc)
        {
            long age = utc.Ticks - VerifiedTicks;
            return IsLinked && !Expired && age >= 0 && age < TimeSpan.FromDays(7).Ticks;
        }

        internal Uri Profile()
        {
            return new Uri(Origin + "/online/profile/" + Projection.plantId);
        }
    }

    internal sealed class LinkStore
    {
        private static readonly byte[] Entropy = Encoding.UTF8.GetBytes("Bloomverse.WindowsWidget.Link.1");
        private readonly string file;

        internal LinkStore(string file) { this.file = file; }

        internal LinkState Load()
        {
            try
            {
                if (!File.Exists(file)) return null;
                if (new FileInfo(file).Length > 32768) return new LinkState();
                byte[] data = ProtectedData.Unprotect(File.ReadAllBytes(file), Entropy, DataProtectionScope.CurrentUser);
                try
                {
                    var value = new JavaScriptSerializer().Deserialize<LinkState>(Encoding.UTF8.GetString(data));
                    Uri origin;
                    if (value != null && LinkInvitation.TryOrigin(value.Origin, out origin) &&
                        LinkProjection.IsSecret(value.Token) && value.Projection != null && value.Projection.Valid() &&
                        value.Projection.accessToken == null && value.VerifiedTicks > 0 &&
                        value.VerifiedTicks <= DateTime.MaxValue.Ticks)
                    {
                        value.Origin = origin.GetLeftPart(UriPartial.Authority);
                        return value;
                    }
                    return new LinkState();
                }
                finally { Array.Clear(data, 0, data.Length); }
            }
            catch (IOException) { return new LinkState(); }
            catch (UnauthorizedAccessException) { return new LinkState(); }
            catch (CryptographicException) { return new LinkState(); }
            catch (ArgumentException) { return new LinkState(); }
            catch (InvalidOperationException) { return new LinkState(); }
        }

        internal void Save(LinkState value)
        {
            if (value == null)
            {
                File.Delete(file);
                return;
            }

            Directory.CreateDirectory(Path.GetDirectoryName(file));
            string pending = file + ".tmp";
            byte[] data = Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(value));
            try
            {
                File.WriteAllBytes(pending, ProtectedData.Protect(data, Entropy, DataProtectionScope.CurrentUser));
                if (File.Exists(file)) File.Replace(pending, file, null);
                else File.Move(pending, file);
            }
            finally { Array.Clear(data, 0, data.Length); }
        }
    }

    internal enum LinkOutcome { Success, Invalid, Unavailable }

    internal sealed class LinkResult
    {
        internal LinkOutcome Outcome;
        internal LinkProjection Projection;
    }

    internal static class LinkClient
    {
        private static readonly HttpClient Http = new HttpClient(new HttpClientHandler
        {
            AllowAutoRedirect = false,
            UseCookies = false,
            UseDefaultCredentials = false
        })
        {
            Timeout = TimeSpan.FromSeconds(10),
            MaxResponseContentBufferSize = 16 * 1024
        };

        internal static Task<LinkResult> Send(Uri origin, string action, string code, string token, CancellationToken cancel)
        {
            return Send(Http, origin, action, code, token, cancel);
        }

        internal static async Task<LinkResult> Send(HttpClient client, Uri origin, string action, string code, string token, CancellationToken cancel)
        {
            var result = new LinkResult { Outcome = LinkOutcome.Unavailable };
            var serializer = new JavaScriptSerializer();
            using (var request = new HttpRequestMessage(HttpMethod.Post, new Uri(origin, "/api/beta/widget")))
            {
                string json = code == null ? serializer.Serialize(new { action = action }) :
                    serializer.Serialize(new { action = action, code = code });
                request.Content = new StringContent(json, Encoding.UTF8, "application/json");
                if (token != null) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
                try
                {
                    using (var response = await client.SendAsync(request, cancel).ConfigureAwait(false))
                    {
                        int status = (int)response.StatusCode;
                        if (IsInvalid(status))
                            result.Outcome = LinkOutcome.Invalid;
                        else if (response.IsSuccessStatusCode)
                        {
                            string body = await response.Content.ReadAsStringAsync().ConfigureAwait(false);
                            if (action == "unlink")
                            {
                                var unlink = serializer.DeserializeObject(body) as Dictionary<string, object>;
                                object ok;
                                if (unlink != null && unlink.TryGetValue("ok", out ok) && true.Equals(ok)) result.Outcome = LinkOutcome.Success;
                            }
                            else
                            {
                                var projection = serializer.Deserialize<LinkProjection>(body);
                                if (projection != null && projection.Valid() && (action == "claim" ?
                                    LinkProjection.IsSecret(projection.accessToken) : projection.accessToken == null))
                                {
                                    result.Projection = projection;
                                    result.Outcome = LinkOutcome.Success;
                                }
                            }
                        }
                    }
                }
                catch (HttpRequestException) { }
                catch (OperationCanceledException) { }
                catch (InvalidOperationException) { }
                catch (ArgumentException) { }
            }
            return result;
        }

        internal static bool IsInvalid(int status)
        {
            return status == 401 || status == 403 || status == 404 || status == 410;
        }

    }
}
