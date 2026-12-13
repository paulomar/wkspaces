using System.Runtime.InteropServices;

namespace OpenWorkspaces.Companion;

/// <summary>The icon near the clock: one process for all browsers of the Windows user.</summary>
internal sealed class Tray(Texts texts, string version, bool welcome)
{
    private const string WindowClass = "OpenWorkspaces.Companion.Tray";
    private const uint IconMessage = Win32.WM_APP + 1, ReadMessage = Win32.WM_APP + 2, ShowMessage = Win32.WM_APP + 3;
    /// <summary>Posted to a browser's copy: open the settings page of the extension.</summary>
    public const uint OpenSettingsMessage = Win32.WM_APP + 4;
    private const int StatusItem = 1, TurnOffItem = 2, TurnOnItem = 3, QuitItem = 4, SettingsItem = 100;
    private static readonly ModeStore Store = ModeStore.ForUser;

    private readonly Connections connections = new(Connections.IsCompanionRunning);
    private nint window, icon;
    private uint taskbarCreated;
    private bool welcomePending = welcome;
    private Mode mode = Store.Current;

    public static bool IsRunning => Find() != 0;

    private static nint Find() => Win32.FindWindowW(WindowClass, null);

    /// <summary>State of the running icon process, for other copies.</summary>
    public static IReadOnlyList<BrowserStatus> ReadStatus() =>
        Find() is var running && running != 0 ? Connections.Unpack(Win32.Send(running, ReadMessage, 0, 0)) : [];

    public static void Send(Report report)
    {
        if (Find() is var running && running != 0) Win32.SendData(running, report);
    }

    public int Run()
    {
        using var single = new Mutex(true, @"Local\OpenWorkspaces.Companion.Tray", out var first);
        if (!first) return 0;
        Win32.WindowProc procedure = OnMessage;
        var type = new Win32.WNDCLASSEX
        {
            Size = Marshal.SizeOf<Win32.WNDCLASSEX>(),
            Procedure = Marshal.GetFunctionPointerForDelegate(procedure),
            ClassName = WindowClass,
        };
        Win32.RegisterClassExW(ref type);
        taskbarCreated = Win32.RegisterWindowMessageW("TaskbarCreated");
        // A hidden top-level window: message-only windows do not hear that the taskbar was restarted.
        window = Win32.CreateWindowExW(0, WindowClass, Texts.Title, 0, 0, 0, 0, 0, 0, 0, 0, 0);
        Update(Win32.NIM_ADD);
        Win32.SetTimer(window, 1, 1000, 0);
        var exit = ExitSignal.Open();
        new Thread(() => { exit.WaitOne(); Win32.PostMessageW(window, Win32.WM_CLOSE, 0, 0); }) { IsBackground = true }.Start();
        while (Win32.GetMessageW(out var message, 0, 0, 0) > 0) Win32.DispatchMessageW(ref message);
        GC.KeepAlive(procedure);
        return 0;
    }

    private nint OnMessage(nint hwnd, uint message, nint w, nint l)
    {
        switch (message)
        {
            case Win32.WM_COPYDATA:
                var data = Marshal.PtrToStructure<Win32.COPYDATASTRUCT>(l);
                if (data.Length != Marshal.SizeOf<Report>()) return 0;
                if (connections.Add(Marshal.PtrToStructure<Report>(data.Data))) Update(Win32.NIM_MODIFY);
                return 1;
            case ReadMessage:
                return (nint)Connections.Pack(connections.Status);
            case Win32.WM_TIMER:
                FollowMode();
                if (connections.Prune()) Update(Win32.NIM_MODIFY);
                return 0;
            case IconMessage:
                var action = (uint)(l & 0xFFFF);
                if (action is Win32.NIN_SELECT or Win32.NIN_KEYSELECT) Win32.PostMessageW(hwnd, ShowMessage, 0, 0);
                else if (action == Win32.WM_CONTEXTMENU) ShowMenu((short)(w & 0xFFFF), (short)((w >> 16) & 0xFFFF));
                return 0;
            case ShowMessage:
                ShowStatus();
                return 0;
            case Win32.WM_CLOSE:
                Update(Win32.NIM_DELETE);
                // Also ends an open status window.
                Environment.Exit(0);
                return 0;
        }
        if (message == taskbarCreated && taskbarCreated != 0) Update(Win32.NIM_ADD);
        return Win32.DefWindowProcW(hwnd, message, w, l);
    }

    /// <summary>The status window of another copy can change the mode too.</summary>
    private void FollowMode()
    {
        if (Store.Current is var next && next == mode) return;
        mode = next;
        if (mode == Mode.Quit) Win32.PostMessageW(window, Win32.WM_CLOSE, 0, 0);
        else Update(Win32.NIM_MODIFY);
    }

    private string StateTitle(IReadOnlyList<BrowserStatus> status) =>
        mode == Mode.Off ? texts.OffTitle : status.Count > 0 ? texts.ConnectedTitle(status) : texts.NotConnectedTitle;

    private void Update(uint action)
    {
        var status = connections.Status;
        var old = icon;
        icon = Icons.Load(status.Count > 0 && mode == Mode.On ? Icons.Connected : Icons.Idle, Win32.GetSystemMetrics(Win32.SM_CXSMICON));
        var state = StateTitle(status);
        var data = new Win32.NOTIFYICONDATA
        {
            Size = Marshal.SizeOf<Win32.NOTIFYICONDATA>(),
            Window = window,
            Id = 1,
            Flags = Win32.NIF_MESSAGE | Win32.NIF_ICON | Win32.NIF_TIP | Win32.NIF_SHOWTIP,
            Message = IconMessage,
            Icon = icon,
            Tip = $"{Texts.Title}\n{state}",
            Info = "",
            InfoTitle = "",
            Version = 4,
        };
        // Once after the installation: the icon is new and may be hidden behind the arrow.
        if (welcomePending && status.Count > 0 && mode == Mode.On)
        {
            welcomePending = false;
            data.Flags |= Win32.NIF_INFO;
            data.InfoTitle = state;
            data.Info = texts.IconHint;
        }
        Win32.Shell_NotifyIconW(action, ref data);
        if (action == Win32.NIM_ADD) Win32.Shell_NotifyIconW(Win32.NIM_SETVERSION, ref data);
        if (old != 0) Win32.DestroyIcon(old);
    }

    private void ShowStatus()
    {
        if (Dialogs.Open != 0) Win32.SetForegroundWindow(Dialogs.Open);
        else new Setup(Installer.ForUser(version), texts, version).ShowStatus(() => connections.Status);
    }

    private void ShowMenu(int x, int y)
    {
        var status = connections.Status;
        var menu = Win32.CreatePopupMenu();
        Win32.AppendMenuW(menu, Win32.MF_GRAYED, 0, StateTitle(status));
        Win32.AppendMenuW(menu, Win32.MF_SEPARATOR, 0, null);
        Win32.AppendMenuW(menu, 0, StatusItem, texts.MenuStatus);
        foreach (var s in status) Win32.AppendMenuW(menu, 0, SettingsItem + (int)s.Browser, texts.MenuSettings(s.Browser));
        Win32.AppendMenuW(menu, Win32.MF_SEPARATOR, 0, null);
        if (mode == Mode.Off) Win32.AppendMenuW(menu, 0, TurnOnItem, texts.TurnOn);
        else Win32.AppendMenuW(menu, 0, TurnOffItem, texts.MenuTurnOff);
        Win32.AppendMenuW(menu, 0, QuitItem, texts.MenuQuit);
        // Without the focus the menu would stay open after a click somewhere else.
        Win32.SetForegroundWindow(window);
        var chosen = Win32.TrackPopupMenu(menu, Win32.TPM_RETURNCMD | Win32.TPM_RIGHTBUTTON, x, y, 0, window, 0);
        Win32.DestroyMenu(menu);
        if (chosen == StatusItem) ShowStatus();
        else if (chosen is TurnOffItem or TurnOnItem or QuitItem)
        {
            Store.Current = chosen switch { TurnOffItem => Mode.Off, TurnOnItem => Mode.On, _ => Mode.Quit };
            FollowMode();
        }
        else if (chosen >= SettingsItem && connections.Find((Browser)(chosen - SettingsItem)) is { } report)
        {
            Win32.AllowSetForegroundWindow((uint)report.BrowserPid);
            Win32.PostThreadMessageW((uint)report.Thread, OpenSettingsMessage, 0, 0);
        }
    }
}
