namespace OpenWorkspaces.Companion;

/// <summary>Dialogs for installing, removing and looking at the state of the app.</summary>
internal sealed class Setup(Installer installer, Texts texts, string version)
{
    private const int Install = 101, Status = 102, Remove = 103;

    /// <summary>The user opened the downloaded file.</summary>
    public int Start()
    {
        var installed = installer.InstalledVersion;
        switch (Dialogs.Show(installed == version ? Maintenance : Welcome(installed)))
        {
            case Install:
                installer.StopRunning();
                installer.Install(Environment.ProcessPath!);
                installer.StartIcon(welcome: installed is null, texts.Argument);
                Dialogs.Show(Next);
                return 0;
            case Status: return ShowStatus();
            case Remove: return Uninstall(confirm: true);
            default: return 2;
        }
    }

    public int ShowStatus()
    {
        installer.StartIcon(welcome: false, texts.Argument);
        Dialogs.Show(StatusPage(Tray.ReadStatus));
        return 0;
    }

    public int Uninstall(bool confirm)
    {
        if (confirm && Dialogs.Show(Confirmation) != Remove) return 2;
        installer.StopRunning();
        if (!installer.Uninstall()) installer.DeleteFolderAfterExit();
        if (confirm) Dialogs.Show(new(new(texts.RemovedTitle, texts.RemovedText), []) { HasClose = true });
        return 0;
    }

    public void ShowFailure(string reason) =>
        Dialogs.Show(new(new(texts.FailedTitle, texts.FailedText(reason)), []) { HasClose = true, IsError = true });

    private DialogPage Welcome(string? from) => new(
        new(from is null ? texts.InstallTitle : texts.UpdateTitle(from, version), texts.InstallText),
        [(Install, from is null ? texts.InstallButton : texts.UpdateButton)])
    {
        CommandLinks = true,
        HasCancel = true,
        Details = texts.InstallDetails(installer.Folder),
        ShowDetails = texts.ShowDetails,
        HideDetails = texts.HideDetails,
        Footer = texts.InstallFooter,
    };

    private DialogPage Maintenance => new(
        new(texts.InstalledTitle, texts.About),
        [(Status, texts.StatusButton), (Install, texts.RepairButton), (Remove, texts.RemoveButton)])
    {
        CommandLinks = true,
        HasCancel = true,
        Footer = texts.VersionFooter(version),
    };

    private DialogPage Confirmation => new(new(texts.RemoveTitle, texts.RemoveText), [(Remove, texts.Remove)]) { HasCancel = true };

    /// <summary>Last page: changes by itself when a browser connects.</summary>
    private DialogPage Next => new(NextText(), [])
    {
        HasClose = true,
        Current = NextText,
        Footer = texts.VersionFooter(version),
    };

    private DialogText NextText() => Tray.ReadStatus() is { Count: > 0 } status
        ? Describe(status)
        : new(texts.NextTitle, texts.NextText);

    public DialogPage StatusPage(Func<IReadOnlyList<BrowserStatus>> read) => new(Describe(read()), [])
    {
        HasClose = true,
        Current = () => Describe(read()),
        Footer = texts.VersionFooter(version),
    };

    private DialogText Describe(IReadOnlyList<BrowserStatus> status) => status.Count == 0
        ? new(texts.NotConnectedTitle, texts.NotConnectedText)
        : new(texts.ConnectedTitle(status), $"{string.Join("\n", status.Select(texts.BrowserLine))}\n\n{texts.IconHint}");
}
