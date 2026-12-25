using Serilog.Events;

namespace Tabassum.Api.Security;

/// <summary>The waiting-room screen link carries its secret in the path; request logs must not keep it.</summary>
public static class RequestLogRedaction
{
    private static readonly string[] SecretPrefixes = ["/api/public/board/", "/board/"];

    public static string Path(string path) =>
        SecretPrefixes.FirstOrDefault(p => path.StartsWith(p, StringComparison.OrdinalIgnoreCase)) is { } prefix ? prefix + "***" : path;

    public static IEnumerable<LogEventProperty> Properties(HttpContext context, string requestPath, double elapsedMs, int statusCode) =>
    [
        new("RequestMethod", new ScalarValue(context.Request.Method)),
        new("RequestPath", new ScalarValue(Path(requestPath))),
        new("StatusCode", new ScalarValue(statusCode)),
        new("Elapsed", new ScalarValue(elapsedMs)),
    ];
}
