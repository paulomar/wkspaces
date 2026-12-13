namespace OpenWorkspaces.Companion;

/// <summary>All texts of setup, status and icon, in English and Portuguese.</summary>
internal sealed class Texts(bool portuguese)
{
    public const string Title = "OpenWorkspaces Companion";
    public const string ProjectUrl = "https://github.com/paulomar/wkspaces";

    public static readonly Texts English = new(false), Portuguese = new(true);

    /// <summary>The low 10 bits of a Windows language identifier are the language (0x16: Portuguese).</summary>
    public static Texts For(ushort language) => (language & 0x3FF) == 0x16 ? Portuguese : English;
    public static Texts ForUser() => For(Win32.GetUserDefaultUILanguage());

    /// <summary>Starts another copy in the same language.</summary>
    public string Argument => portuguese ? "--language=pt" : "--language=en";

    private string T(string english, string inPortuguese) => portuguese ? inPortuguese : english;

    public string About => T(
        "This app belongs to the OpenWorkspaces browser extension. It shows the name and icon of each workspace on its window, so that you can tell your windows apart in the taskbar and in Alt+Tab.",
        "Este aplicativo faz parte da extensão de navegador OpenWorkspaces. Ele mostra o nome e o ícone de cada espaço de trabalho na janela dele, para você diferenciar as janelas na barra de tarefas e no Alt+Tab.");

    public string InstallTitle => T("Install OpenWorkspaces Companion", "Instalar o OpenWorkspaces Companion");
    public string InstallText => About + "\n\n" + T(
        "It works together with the extension in Brave, Edge and Chrome. Without the extension it does nothing.",
        "Ele funciona junto com a extensão no Brave, Edge e Chrome. Sem a extensão, não faz nada.");
    public string InstallButton => T(
        "Install\nOnly for your Windows user, without administrator rights",
        "Instalar\nSó para o seu usuário do Windows, sem precisar de administrador");
    public string UpdateTitle(string from, string to) => T($"Update from version {from} to {to}", $"Atualizar da versão {from} para a {to}");
    public string UpdateButton => T(
        "Update\nYour browsers connect again by themselves",
        "Atualizar\nSeus navegadores se conectam de novo sozinhos");

    public string ShowDetails => T("What changes on this computer", "O que muda neste computador");
    public string HideDetails => T("Hide details", "Ocultar detalhes");
    public string InstallDetails(string folder) => T(
        $"• Program: {folder}\n• Registration for Brave, Edge, Chrome and Chromium, so that the extension can start the app\n• Entries in the Start menu and in Settings > Apps, where you can remove it\n\nThe app does not start with Windows, uses no network and saves no titles.",
        $"• Programa: {folder}\n• Registro para Brave, Edge, Chrome e Chromium, para a extensão poder iniciar o aplicativo\n• Entradas no menu Iniciar e em Configurações > Aplicativos, onde você pode removê-lo\n\nO aplicativo não inicia com o Windows, não usa a rede e não salva títulos.");
    public string InstallFooter => T(
        $"Don't have the extension yet? <a href=\"{ProjectUrl}\">Open the project page</a>",
        $"Ainda não tem a extensão? <a href=\"{ProjectUrl}\">Abrir a página do projeto</a>");

    public string NextTitle => T("Installed. Now connect your browser", "Instalado. Agora conecte o navegador");
    public string NextText => T(
        "1.  In the browser, open the settings of the OpenWorkspaces extension.\n2.  Under \"Workspaces in the Windows taskbar\", choose Connect and allow it.\n\nWaiting for the browser… This window shows when it works.",
        "1.  No navegador, abra as configurações da extensão OpenWorkspaces.\n2.  Em \"Espaços de trabalho na barra de tarefas do Windows\", escolha Conectar e permita.\n\nAguardando o navegador… Esta janela avisa quando funcionar.");
    public string IconHint => T(
        "The blue icon near the clock shows that the app is running. If you do not see it, click the arrow (^) next to the clock.",
        "O ícone azul perto do relógio mostra que o aplicativo está funcionando. Se não o encontrar, clique na seta (^) ao lado do relógio.");

    public string ConnectedTitle(IEnumerable<BrowserStatus> browsers) =>
        T("Connected to ", "Conectado ") + Join(browsers.Select(b => T("", "ao ") + b.Browser.Name()));
    public string NotConnectedTitle => T("No browser is connected", "Nenhum navegador conectado");
    public string NotConnectedText => T(
        "Open your browser. If it was never connected, open the settings of the OpenWorkspaces extension and choose Connect under \"Workspaces in the Windows taskbar\".",
        "Abra o navegador. Se ele nunca foi conectado, abra as configurações da extensão OpenWorkspaces e escolha Conectar em \"Espaços de trabalho na barra de tarefas do Windows\".");
    public string BrowserLine(BrowserStatus status) => $"{status.Browser.Name()}: {Windows(status.NamedWindows)}{Waiting(status.Waiting)}";
    private string Windows(int count) => count switch
    {
        0 => T("no window with a workspace", "nenhuma janela com espaço de trabalho"),
        1 => T("1 window with a workspace", "1 janela com espaço de trabalho"),
        var n => T($"{n} windows with a workspace", $"{n} janelas com espaço de trabalho"),
    };

    private string Waiting(int count) => count switch
    {
        0 => "",
        1 => T("\n     1 still without its name: click that window once", "\n     1 ainda sem o nome: clique nessa janela uma vez"),
        _ => T($"\n     {count} still without their names: click those windows once", $"\n     {count} ainda sem o nome: clique nessas janelas uma vez"),
    };
    public string BackgroundLine(Browser browser) => $"{browser.Name()}: " + T(
        "running in the background, without windows",
        "em segundo plano, sem janelas abertas");
    public string OffTitle => T("Turned off", "Desligado");
    public string OffText => T(
        "Your windows have their normal titles and icons, in all browsers. It stays like this until you turn the app on again.",
        "Suas janelas estão com os títulos e ícones normais, em todos os navegadores. Continua assim até você ligar o aplicativo de novo.");
    public string TurnOff => T("Turn off", "Desligar");
    public string TurnOn => T("Turn on", "Ligar");

    public string InstalledTitle => T("OpenWorkspaces Companion is already installed", "O OpenWorkspaces Companion já está instalado");
    public string StatusButton => T("Show the status\nSee which browsers are connected", "Ver o status\nMostra quais navegadores estão conectados");
    public string RepairButton => T("Repair\nInstalls the same version again", "Reparar\nInstala a mesma versão de novo");
    public string RemoveButton => T("Remove\nYour workspaces are not affected", "Remover\nSeus espaços de trabalho não são afetados");

    public string RemoveTitle => T("Remove OpenWorkspaces Companion?", "Remover o OpenWorkspaces Companion?");
    public string RemoveText => T(
        "Your windows get their normal titles back. The extension and your workspaces are not affected.",
        "Suas janelas voltam a ter os títulos normais. A extensão e seus espaços de trabalho não são afetados.");
    public string Remove => T("Remove", "Remover");
    public string RemovedTitle => T("OpenWorkspaces Companion was removed", "O OpenWorkspaces Companion foi removido");
    public string RemovedText => T(
        "The extension keeps working without it. You can install the app again from the extension's settings.",
        "A extensão continua funcionando sem ele. Você pode instalar o aplicativo de novo pelas configurações da extensão.");
    public string FailedTitle => T("This could not be completed", "Não foi possível concluir");
    public string FailedText(string reason) => reason + "\n\n" + T(
        "Close your browsers and try again.",
        "Feche os navegadores e tente de novo.");
    public string VersionFooter(string version) => T(
        $"Version {version} · <a href=\"{ProjectUrl}\">Project page and help</a>",
        $"Versão {version} · <a href=\"{ProjectUrl}\">Página do projeto e ajuda</a>");

    public string MenuStatus => T("Show the status", "Ver o status");
    public string MenuSettings(Browser browser) => T(
        $"Extension settings in {browser.Name()}",
        $"Configurações da extensão no {browser.Name()}");
    public string MenuTurnOff => T("Turn off (normal titles and icons)", "Desligar (títulos e ícones normais)");
    public string MenuQuit => T("Quit (to come back, open it from the Start menu)", "Sair (para voltar, abra pelo menu Iniciar)");

    private string Join(IEnumerable<string> names)
    {
        var all = names.ToArray();
        return all.Length < 2 ? string.Concat(all) : string.Join(", ", all[..^1]) + T(" and ", " e ") + all[^1];
    }
}
