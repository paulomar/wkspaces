using System.Reflection;

namespace OpenWorkspaces.Companion;

internal static class Program
{
    private static readonly string Version = typeof(Program).Assembly
        .GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion ?? "0.0.0";

    [STAThread]
    private static int Main(string[] args)
    {
        // Browsers pass the origin of the extension that connects.
        if (args.Any(a => a.StartsWith("chrome-extension://", StringComparison.Ordinal)))
            return args.Contains(Installer.ExtensionOrigin) ? Host.Run(Version) : 1;

        // --language: for pictures of both languages.
        var texts = args.Contains("--language=pt") ? Texts.Portuguese
            : args.Contains("--language=en") ? Texts.English : Texts.ForUser();
        if (args.Contains("--tray")) return new Tray(texts, Version, args.Contains("--welcome")).Run();

        var quiet = args.Contains("--quiet");
        var installer = Installer.ForUser(Version);
        var setup = new Setup(installer, texts, Version);
        try
        {
            if (args.Contains("--uninstall")) return setup.Uninstall(confirm: !quiet);
            if (!quiet) return installer.IsInstalledCopy(Environment.ProcessPath) ? setup.ShowStatus() : setup.Start();
            installer.StopRunning();
            installer.Install(Environment.ProcessPath!);
            ModeStore.ForUser.Reopen();
            installer.StartIcon(welcome: false);
            return 0;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or System.Security.SecurityException
            or System.Runtime.InteropServices.COMException or System.ComponentModel.Win32Exception)
        {
            if (!quiet) setup.ShowFailure(e.Message);
            return 1;
        }
    }
}
