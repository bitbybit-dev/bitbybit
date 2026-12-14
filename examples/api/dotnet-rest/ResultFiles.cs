using System.Text.RegularExpressions;

namespace dotnet_rest;

public static partial class ResultFiles
{
    public const string ClientName = "result-files";

    private static readonly string[] StorageHostSuffixes = [".r2.cloudflarestorage.com", ".digitaloceanspaces.com", ".backblazeb2.com", ".wasabisys.com"];

    public static bool IsStorageUrl(string text)
    {
        if (!Uri.TryCreate(text, UriKind.Absolute, out var uri))
            return false;
        var host = uri.Host;
        var storageHost = StorageHostSuffixes.Any(suffix => host.EndsWith(suffix, StringComparison.OrdinalIgnoreCase)) || AmazonS3Host().IsMatch(host);
        return uri.Scheme == Uri.UriSchemeHttps && string.IsNullOrEmpty(uri.UserInfo) && uri.IsDefaultPort && storageHost;
    }

    [GeneratedRegex(@"(^|\.)s3([.-][a-z0-9-]+)*\.amazonaws\.com$", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex AmazonS3Host();
}
