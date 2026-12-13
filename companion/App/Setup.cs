namespace OpenWorkspaces.Companion;

/// <summary>Dialogs for installing, removing and looking at the state of the app.</summary>
internal sealed class Setup(Installer installer, Texts texts, string version)
{
    private const int Install = 101, Status = 102, Remove = 103, TurnOff = 104, TurnOn = 105;
    private static readonly ModeStore Store = ModeStore.ForUser;

    private IReadOnlyList<Browser> background = [];
    private long backgroundAt;

    /// <summary>The user opened the downloaded file.</summary>
    public int Start()
    {
        var installed = installer.InstalledVersion;
        switch (Dialogs.Show(installed == version ? Maintenance : Welcome(installed)))
        {
            case Install:
                installer.StopRunning();
                installer.Install(Environment.ProcessPath!);
                Store.Reopen();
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
        Store.Reopen();
        installer.StartIcon(welcome: false, texts.Argument);
        ShowStatus(Tray.ReadStatus);
        return 0;
    }

    /// <summary>Shows the status until the user closes it. Turning off or on opens it again with the new state.</summary>
    public void ShowStatus(Func<IReadOnlyList<BrowserStatus>> read)
    {
        while (Dialogs.Show(StatusPage(read)) is var chosen && chosen is TurnOff or TurnOn)
            Store.Current = chosen == TurnOn ? Mode.On : Mode.Off;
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
        ? Connected(status)
        : new(texts.NextTitle, texts.NextText);

    private DialogPage StatusPage(Func<IReadOnlyList<BrowserStatus>> read) => new(
        Describe(read()), [Store.Current == Mode.Off ? (TurnOn, texts.TurnOn) : (TurnOff, texts.TurnOff)])
    {
        HasClose = true,
        Current = () => Describe(read()),
        Footer = texts.VersionFooter(version),
    };

    private DialogText Describe(IReadOnlyList<BrowserStatus> status)
    {
        // Looking at all processes takes longer than the rest: not at every update of the dialog.
        if (Environment.TickCount64 - backgroundAt > 2000)
            (background, backgroundAt) = (Browsers.WithoutWindows(), Environment.TickCount64);
        return Store.Current == Mode.Off ? new(texts.OffTitle, texts.OffText)
            : status.Count == 0 ? new(texts.NotConnectedTitle, texts.NotConnectedText + Lines("\n\n", background.Select(texts.BackgroundLine)))
            : Connected(status, background);
    }

    private DialogText Connected(IReadOnlyList<BrowserStatus> status, IReadOnlyList<Browser>? hidden = null)
    {
        hidden ??= [];
        var lines = status.Where(s => !hidden.Contains(s.Browser)).Select(texts.BrowserLine).Concat(hidden.Select(texts.BackgroundLine));
        return new(texts.ConnectedTitle(status), Lines("", lines) + "\n\n" + texts.IconHint);
    }

    private static string Lines(string before, IEnumerable<string> lines)
    {
        var text = string.Join("\n", lines);
        return text == "" ? "" : before + text;
    }
}
