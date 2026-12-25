using System.Text.RegularExpressions;

namespace Dentalis.SecurityTests;

/// <summary>
/// Looks for literal credentials in committed configuration. Environment files are never opened.
/// Failure messages name the file and line only, never the value.
/// </summary>
public class CommittedSecretsTests
{
    private static readonly Regex[] Patterns =
    [
        new("-----BEGIN [A-Z ]*PRIVATE KEY-----"),
        new("AKIA[0-9A-Z]{16}"),
        new("gh[pousr]_[A-Za-z0-9]{30,}"),
        new("sk-[A-Za-z0-9_-]{32,}"),
        new("xox[abprs]-[A-Za-z0-9-]{10,}"),
        new("AIza[0-9A-Za-z_-]{35}"),
        // Connection string or script assignment with a literal value (variables and placeholders start with $ { < %).
        new(@"(?i)(password|pwd)=(?![\$\{<%;""'\s])[^;""'\s]+"),
        // JSON property holding a literal secret.
        new(@"(?i)""[^""]*(password|secret|apikey|api_key|token)""\s*:\s*""(?!\$\{)[^""]+"""),
        // YAML key holding a literal secret.
        new(@"(?i)^\s*[A-Z0-9_]*(PASSWORD|SECRET|API_KEY|TOKEN)\s*:\s*(?![\$\{""'\s])\S+"),
    ];

    // Found from this source file: the build output may live outside the repository.
    private static string Root([System.Runtime.CompilerServices.CallerFilePath] string source = "")
    {
        var dir = new FileInfo(source).Directory;
        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "Dentalis.slnx"))) dir = dir.Parent;
        return dir?.FullName ?? throw new InvalidOperationException("Repository root not found.");
    }

    /// <summary>An explicit list of file kinds, so that ignored environment files can never be picked up.</summary>
    private static IEnumerable<string> ConfigFiles(string root)
    {
        IEnumerable<string> In(string folder, params string[] patterns)
        {
            var path = Path.Combine(root, folder);
            if (!Directory.Exists(path)) return [];
            return patterns.SelectMany(p => Directory.EnumerateFiles(path, p, SearchOption.AllDirectories));
        }

        var files = In("src", "appsettings*.json", "launchSettings.json")
            .Concat(In("infrastructure", "*.yml", "*.yaml", "*.json", "Caddyfile", "*.conf"))
            .Concat(In("scripts", "*.ps1", "*.sh"))
            .Concat(In(".github", "*.yml", "*.yaml"));
        var dockerfile = Path.Combine(root, "Dockerfile");
        if (File.Exists(dockerfile)) files = files.Append(dockerfile);
        var sep = Path.DirectorySeparatorChar;
        return files.Where(f => !f.Contains($"{sep}bin{sep}", StringComparison.Ordinal) && !f.Contains($"{sep}obj{sep}", StringComparison.Ordinal)
            && !f.Contains($"{sep}secrets{sep}", StringComparison.Ordinal) && !Path.GetFileName(f).StartsWith(".env", StringComparison.Ordinal));
    }

    [Fact]
    public void Committed_configuration_holds_no_literal_credentials()
    {
        var root = Root();
        var files = ConfigFiles(root).ToList();
        Assert.NotEmpty(files);
        var hits = new List<string>();
        foreach (var file in files)
        {
            var lines = File.ReadAllLines(file);
            for (var i = 0; i < lines.Length; i++)
                if (Patterns.Any(p => p.IsMatch(lines[i])))
                    hits.Add($"{Path.GetRelativePath(root, file)}:{i + 1}");
        }
        Assert.True(hits.Count == 0, "Possible committed secrets at: " + string.Join(", ", hits));
    }

    // Samples are assembled from parts so that this file does not itself look like it holds credentials.
    [Theory]
    [InlineData("Host=x;Password", "=", "hunter2")]
    [InlineData("\"ApiKey\"", ": ", "\"abc123\"")]
    [InlineData("      POSTGRES_PASSWORD", ": ", "changeme")]
    public void Scanner_recognises_literal_secrets(string name, string separator, string value) =>
        Assert.Contains(Patterns, p => p.IsMatch(name + separator + value));

    [Theory]
    [InlineData("Password", "=", "${DENTALIS_DB_PASSWORD}")]
    [InlineData("\"DENTALIS_DB_PASSWORD", "=", "$pw\",")]
    [InlineData("      POSTGRES_PASSWORD", ": ", "${DENTALIS_DB_PASSWORD:?run the installer first}")]
    public void Scanner_ignores_variable_references(string name, string separator, string value) =>
        Assert.DoesNotContain(Patterns, p => p.IsMatch(name + separator + value));
}
