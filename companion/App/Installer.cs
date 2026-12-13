using System.Diagnostics;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.Win32;

namespace OpenWorkspaces.Companion;

/// <summary>Native Messaging host manifest: what the browser reads to find the companion.</summary>
internal sealed record HostManifest(
    string Name, string Description, string Path, string Type,
    [property: JsonPropertyName("allowed_origins")] string[] AllowedOrigins);

/// <summary>Installs for the current user only. Paths and registry root are replaceable for tests.</summary>
internal sealed class Installer(RegistryKey root, string folder, string menuFolder, string version)
{
    public const string HostName = "io.openworkspaces.companion";
    public const string ExeName = "openworkspaces-companion.exe";
    public const string ExtensionOrigin = "chrome-extension://bblpicoebkcelbigkaebbggeonbpogan/";
    private const string UninstallKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\OpenWorkspacesCompanion";
    /// <summary>Brave reads Chrome's key.</summary>
    private static readonly string[] HostKeys =
        [@"Software\Google\Chrome\NativeMessagingHosts", @"Software\Microsoft\Edge\NativeMessagingHosts", @"Software\Chromium\NativeMessagingHosts"];

    public static Installer ForUser(string version) => new(
        Registry.CurrentUser,
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "OpenWorkspaces Companion"),
        Environment.GetFolderPath(Environment.SpecialFolder.Programs),
        version);

    public string Folder => folder;
    private string MenuEntry => Path.Combine(menuFolder, "OpenWorkspaces Companion.lnk");

    /// <summary>Version that is installed for this user, or null.</summary>
    public string? InstalledVersion
    {
        get
        {
            using var entry = root.OpenSubKey(UninstallKey);
            return File.Exists(Exe) ? entry?.GetValue("DisplayVersion") as string : null;
        }
    }

    private string Exe => Path.Combine(folder, ExeName);
    private string Manifest => Path.Combine(folder, HostName + ".json");

    public void Install(string source)
    {
        Directory.CreateDirectory(folder);
        if (!string.Equals(Path.GetFullPath(source), Exe, StringComparison.OrdinalIgnoreCase)) CopyOver(source);
        File.WriteAllBytes(Manifest, JsonSerializer.SerializeToUtf8Bytes(
            new HostManifest(HostName, "OpenWorkspaces Companion", Exe, "stdio", [ExtensionOrigin]), Json.Default.HostManifest));
        foreach (var parent in HostKeys)
        {
            using var key = root.CreateSubKey($@"{parent}\{HostName}");
            key.SetValue(null, Manifest);
        }
        Directory.CreateDirectory(menuFolder);
        Shortcut.Create(MenuEntry, Exe, "OpenWorkspaces Companion");
        using var entry = root.CreateSubKey(UninstallKey);
        entry.SetValue("DisplayName", "OpenWorkspaces Companion");
        entry.SetValue("DisplayVersion", version);
        entry.SetValue("Publisher", "OpenWorkspaces");
        entry.SetValue("DisplayIcon", Exe);
        entry.SetValue("InstallLocation", folder);
        entry.SetValue("UninstallString", $"\"{Exe}\" --uninstall");
        entry.SetValue("QuietUninstallString", $"\"{Exe}\" --uninstall --quiet");
        entry.SetValue("URLInfoAbout", Texts.ProjectUrl);
        entry.SetValue("EstimatedSize", (int)(new FileInfo(Exe).Length / 1024), RegistryValueKind.DWord);
        entry.SetValue("NoModify", 1, RegistryValueKind.DWord);
        entry.SetValue("NoRepair", 1, RegistryValueKind.DWord);
    }

    /// <summary>A copy that is just ending can hold the file for a moment.</summary>
    private void CopyOver(string source)
    {
        for (var attempt = 1; ; attempt++)
        {
            try
            {
                // A new file, like any installer writes: File.Copy would also copy the download mark.
                File.WriteAllBytes(Exe, File.ReadAllBytes(source));
                return;
            }
            catch (Exception e) when (e is (IOException or UnauthorizedAccessException) && attempt < 20) { Thread.Sleep(100); }
        }
    }

    /// <summary>
    /// Removes only what Install wrote. Returns false when the program file or the folder is still in use
    /// (the app cannot delete itself while it runs).
    /// </summary>
    public bool Uninstall()
    {
        foreach (var parent in HostKeys)
        {
            using var key = root.OpenSubKey(parent, writable: true);
            key?.DeleteSubKeyTree(HostName, throwOnMissingSubKey: false);
        }
        root.DeleteSubKeyTree(UninstallKey, throwOnMissingSubKey: false);
        new ModeStore(root).Clear();
        if (File.Exists(MenuEntry)) File.Delete(MenuEntry);
        if (!Directory.Exists(folder)) return true;
        File.Delete(Manifest);
        try { File.Delete(Exe); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return false; }
        return Directory.EnumerateFileSystemEntries(folder).Any() || DeleteFolder();
    }

    /// <summary>Browsers start the app through a command interpreter that holds the folder a little longer.</summary>
    private bool DeleteFolder()
    {
        for (var attempt = 1; ; attempt++)
        {
            try
            {
                Directory.Delete(folder);
                return true;
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException)
            {
                if (attempt == 20) return false;
                Thread.Sleep(100);
            }
        }
    }

    /// <summary>Shows the icon near the clock, unless it is already there.</summary>
    public void StartIcon(bool welcome, string arguments = "")
    {
        if (Tray.IsRunning || !File.Exists(Exe)) return;
        // Through the shell: the new process must not keep the browser's connection open.
        Process.Start(new ProcessStartInfo(Exe, $"--tray{(welcome ? " --welcome" : "")} {arguments}")
        {
            UseShellExecute = true,
            WorkingDirectory = Environment.SystemDirectory, // Not the folder of the app, which would then be in use.
        })?.Dispose();
    }

    /// <summary>Ends all installed copies; those that browsers started restore the titles first.</summary>
    public void StopRunning()
    {
        using var exit = ExitSignal.Open();
        exit.Set();
        try
        {
            foreach (var process in Process.GetProcessesByName(Path.GetFileNameWithoutExtension(ExeName)))
                using (process)
                {
                    if (process.Id == Environment.ProcessId || !IsInstalledCopy(process)) continue;
                    if (process.WaitForExit(5000)) continue;
                    process.Kill();
                    process.WaitForExit(2000);
                }
        }
        finally { exit.Reset(); }
    }

    public bool IsInstalledCopy(string? path) => string.Equals(path, Exe, StringComparison.OrdinalIgnoreCase);

    private bool IsInstalledCopy(Process process)
    {
        try { return IsInstalledCopy(process.MainModule?.FileName); }
        catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception) { return false; }
    }

    /// <summary>The command interpreter deletes the program file after this copy has ended.</summary>
    public void DeleteFolderAfterExit()
    {
        var command = $"/d /c \"ping -n 3 127.0.0.1 >nul & del /q \"{Exe}\" & rmdir \"{folder}\"\"";
        Process.Start(new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "cmd.exe"), command)
        {
            CreateNoWindow = true,
            UseShellExecute = false,
            WorkingDirectory = Environment.SystemDirectory,
        })?.Dispose();
    }
}
