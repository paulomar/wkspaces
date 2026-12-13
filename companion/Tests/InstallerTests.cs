using System.Text.Json;
using Microsoft.Win32;

namespace OpenWorkspaces.Companion.Tests;

/// <summary>Uses a temporary folder and a temporary registry branch, never the real registrations.</summary>
public sealed class InstallerTests : IDisposable
{
    private const string ChromeHosts = @"Software\Google\Chrome\NativeMessagingHosts";
    private const string UninstallEntry = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\OpenWorkspacesCompanion";
    private readonly string branch = $@"Software\OpenWorkspacesTests-{Guid.NewGuid():N}";
    private readonly string temp = Path.Combine(Path.GetTempPath(), $"ow-companion-{Guid.NewGuid():N}");
    private readonly RegistryKey root;
    private readonly string source;
    private readonly string folder;
    private readonly string menu;

    public InstallerTests()
    {
        root = Registry.CurrentUser.CreateSubKey(branch);
        Directory.CreateDirectory(temp);
        source = Path.Combine(temp, "download (1).exe");
        File.WriteAllText(source, "v1");
        folder = Path.Combine(temp, "With space", "Companion");
        menu = Path.Combine(temp, "Start Menu");
    }

    public void Dispose()
    {
        root.Dispose();
        Registry.CurrentUser.DeleteSubKeyTree(branch, throwOnMissingSubKey: false);
        Directory.Delete(temp, recursive: true);
    }

    private Installer Create(string version = "1.0.0") => new(root, folder, menu, version);

    private string? Value(string path, string? name = null)
    {
        using var key = root.OpenSubKey(path);
        return key?.GetValue(name)?.ToString();
    }

    [Fact]
    public void RegistersTheHostForEveryBrowserAndOnlyForThisExtension()
    {
        Create().Install(source);
        foreach (var browser in new[] { @"Google\Chrome", @"Microsoft\Edge", "Chromium" })
        {
            var manifest = Value($@"Software\{browser}\NativeMessagingHosts\{Installer.HostName}")!;
            var json = JsonDocument.Parse(File.ReadAllText(manifest)).RootElement;
            Assert.Equal(Installer.HostName, json.GetProperty("name").GetString());
            Assert.Equal("stdio", json.GetProperty("type").GetString());
            Assert.True(File.Exists(json.GetProperty("path").GetString()));
            Assert.Equal([Installer.ExtensionOrigin], json.GetProperty("allowed_origins").EnumerateArray().Select(o => o.GetString()!));
        }
        Assert.Equal($"\"{Path.Combine(folder, Installer.ExeName)}\" --uninstall", Value(UninstallEntry, "UninstallString"));
    }

    [Fact]
    public void AllowsTheExtensionIdOfThisRepository()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (!File.Exists(Path.Combine(dir!.FullName, "extension-key.json"))) dir = dir.Parent;
        var id = JsonDocument.Parse(File.ReadAllText(Path.Combine(dir.FullName, "extension-key.json"))).RootElement.GetProperty("extensionId").GetString();
        Assert.Equal(Installer.ExtensionOrigin, $"chrome-extension://{id}/");
    }

    [Fact]
    public void TheInstalledFileIsNotMarkedAsADownload()
    {
        File.WriteAllText(source + ":Zone.Identifier", "[ZoneTransfer]\r\nZoneId=3");
        Create().Install(source);
        Assert.False(File.Exists(Path.Combine(folder, Installer.ExeName) + ":Zone.Identifier"));
    }

    [Fact]
    public void UpdatesAnOlderVersion()
    {
        Create().Install(source);
        File.WriteAllText(source, "v2");
        Create("1.1.0").Install(source);
        Assert.Equal("v2", File.ReadAllText(Path.Combine(folder, Installer.ExeName)));
        Assert.Equal("1.1.0", Value(UninstallEntry, "DisplayVersion"));
    }

    [Fact]
    public void UninstallRemovesOnlyItsOwnThings()
    {
        using (var other = root.CreateSubKey($@"{ChromeHosts}\com.example.other")) other.SetValue(null, "other.json");
        Create().Install(source);
        Assert.True(Create().Uninstall());
        Assert.False(Directory.Exists(folder));
        Assert.Null(Value($@"{ChromeHosts}\{Installer.HostName}"));
        Assert.Null(Value(UninstallEntry, "DisplayName"));
        Assert.Equal("other.json", Value($@"{ChromeHosts}\com.example.other"));
        Assert.True(Create().Uninstall()); // Repeating it is harmless.
    }

    [Fact]
    public void AddsAStartMenuEntryAndRemovesIt()
    {
        Create().Install(source);
        var entry = Path.Combine(menu, "OpenWorkspaces Companion.lnk");
        dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell")!)!;
        Assert.Equal(Path.Combine(folder, Installer.ExeName), (string)shell.CreateShortcut(entry).TargetPath, ignoreCase: true);
        Create().Uninstall();
        Assert.Empty(Directory.EnumerateFileSystemEntries(menu));
    }

    [Fact]
    public void RemembersTheModeUntilTheAppIsRemoved()
    {
        var store = new ModeStore(root);
        Assert.Equal(Mode.On, store.Current);
        store.Current = Mode.Off;
        store.Reopen(); // Opening the app does not turn it on.
        Assert.Equal(Mode.Off, new ModeStore(root).Current);
        store.Current = Mode.Quit;
        store.Reopen();
        Assert.Equal(Mode.On, store.Current);

        Create().Install(source);
        store.Current = Mode.Off;
        Create("1.2.0").Install(source); // An update keeps the choice.
        Assert.Equal(Mode.Off, store.Current);
        Create().Uninstall();
        Assert.Null(root.OpenSubKey(ModeStore.KeyName));
    }

    [Fact]
    public void KnowsTheInstalledVersion()
    {
        Assert.Null(Create().InstalledVersion);
        Create("1.1.0").Install(source);
        Assert.Equal("1.1.0", Create("1.2.0").InstalledVersion);
        File.Delete(Path.Combine(folder, Installer.ExeName)); // Deleted by hand: not installed.
        Assert.Null(Create().InstalledVersion);
    }

    [Theory]
    [InlineData(2, true)] // About a second: waits for it.
    [InlineData(30, false)] // Left for the command that runs after the app has ended.
    public void UninstallToleratesAFolderInUse(int pings, bool removed)
    {
        Create().Install(source);
        using var holder = System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo("ping.exe", $"-n {pings} 127.0.0.1")
        {
            WorkingDirectory = folder,
            CreateNoWindow = true,
            RedirectStandardOutput = true,
        })!;
        try
        {
            Assert.Equal(removed, Create().Uninstall());
            Assert.Equal(!removed, Directory.Exists(folder));
        }
        finally
        {
            if (!holder.HasExited) holder.Kill();
            holder.WaitForExit();
        }
    }

    [Fact]
    public void UninstallKeepsFilesItDidNotWrite()
    {
        Create().Install(source);
        var foreign = Path.Combine(folder, "notes.txt");
        File.WriteAllText(foreign, "mine");
        Create().Uninstall();
        Assert.True(File.Exists(foreign));
    }

    [Fact]
    public void UninstallReportsAProgramFileInUse()
    {
        Create().Install(source);
        using (File.OpenRead(Path.Combine(folder, Installer.ExeName))) Assert.False(Create().Uninstall());
        Assert.Null(Value($@"{ChromeHosts}\{Installer.HostName}"));
    }

    [Theory]
    [InlineData(0x0416, true)]
    [InlineData(0x0816, true)]
    [InlineData(0x0409, false)]
    public void SpeaksTheUsersLanguage(int language, bool portuguese) =>
        Assert.Equal(portuguese, Texts.For((ushort)language) == Texts.Portuguese);
}
