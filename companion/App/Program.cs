using System.Reflection;
using Microsoft.Win32;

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

        var quiet = args.Contains("--quiet");
        var texts = Texts.ForUser();
        var installer = new Installer(Registry.CurrentUser, Installer.DefaultFolder, Version);
        try
        {
            if (args.Contains("--uninstall"))
            {
                if (!quiet && !Ask(texts.ConfirmUninstall)) return 2;
                installer.StopRunning();
                if (!installer.Uninstall()) installer.DeleteFolderAfterExit();
                if (!quiet) Show(texts.Uninstalled);
                return 0;
            }
            if (!quiet && !Ask(texts.ConfirmInstall)) return 2;
            installer.StopRunning();
            installer.Install(Environment.ProcessPath!);
            if (!quiet) Show(texts.Installed);
            return 0;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or System.Security.SecurityException)
        {
            if (!quiet) Win32.MessageBoxW(0, $"{texts.Failed}\n\n{e.Message}", Texts.Title, Win32.MB_OK | Win32.MB_ICONERROR | Win32.MB_SETFOREGROUND);
            return 1;
        }
    }

    private static bool Ask(string text) =>
        Win32.MessageBoxW(0, text, Texts.Title, Win32.MB_YESNO | Win32.MB_ICONQUESTION | Win32.MB_SETFOREGROUND) == Win32.IDYES;

    private static void Show(string text) =>
        Win32.MessageBoxW(0, text, Texts.Title, Win32.MB_OK | Win32.MB_ICONINFORMATION | Win32.MB_SETFOREGROUND);
}

internal sealed record Texts(string ConfirmInstall, string Installed, string ConfirmUninstall, string Uninstalled, string Failed)
{
    public const string Title = "OpenWorkspaces Companion";

    public static readonly Texts English = new(
        "Install OpenWorkspaces Companion for your Windows user?\n\nIt shows the name and icon of each workspace in the taskbar and in Alt+Tab. You can remove it in Windows Settings > Apps.",
        "Installed. Go back to the browser: the OpenWorkspaces settings page connects by itself.",
        "Remove OpenWorkspaces Companion?\n\nYour workspaces are not affected.",
        "OpenWorkspaces Companion was removed.",
        "The operation could not be completed.");

    public static readonly Texts Portuguese = new(
        "Instalar o OpenWorkspaces Companion para o seu usuário do Windows?\n\nEle mostra o nome e o ícone de cada espaço de trabalho na barra de tarefas e no Alt+Tab. Você pode removê-lo em Configurações do Windows > Aplicativos.",
        "Instalado. Volte ao navegador: a página de configurações do OpenWorkspaces se conecta sozinha.",
        "Remover o OpenWorkspaces Companion?\n\nSeus espaços de trabalho não são afetados.",
        "O OpenWorkspaces Companion foi removido.",
        "Não foi possível concluir a operação.");

    /// <summary>The low 10 bits of a Windows language identifier are the language (0x16: Portuguese).</summary>
    public static Texts For(ushort language) => (language & 0x3FF) == 0x16 ? Portuguese : English;
    public static Texts ForUser() => For(Win32.GetUserDefaultUILanguage());
}
