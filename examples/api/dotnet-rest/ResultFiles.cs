namespace dotnet_rest;

public static class ResultFiles
{
    public const string ClientName = "result-files";

    private static readonly string[] StorageHostSuffixes = [".r2.cloudflarestorage.com", ".digitaloceanspaces.com", ".backblazeb2.com", ".wasabisys.com"];
    private const string AmazonHostSuffix = ".amazonaws.com";

    public static bool IsStorageUrl(string text)
    {
        if (!Uri.TryCreate(text, UriKind.Absolute, out var uri))
            return false;
        var host = uri.Host;
        var amazonS3 = host.EndsWith(AmazonHostSuffix, StringComparison.OrdinalIgnoreCase) && host.Split('.').Any(IsS3Label);
        var storageHost = amazonS3 || StorageHostSuffixes.Any(suffix => host.EndsWith(suffix, StringComparison.OrdinalIgnoreCase));
        return uri.Scheme == Uri.UriSchemeHttps && string.IsNullOrEmpty(uri.UserInfo) && uri.IsDefaultPort && storageHost;
    }

    private static bool IsS3Label(string label) =>
        label.Equals("s3", StringComparison.OrdinalIgnoreCase) || label.StartsWith("s3-", StringComparison.OrdinalIgnoreCase);
}
