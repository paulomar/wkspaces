using System.Diagnostics;

namespace TaskbarPoc;

internal static class Program
{
    private static readonly string LogPath = Path.Combine(Path.GetTempPath(), "ow-taskbar-poc.log");
    private static readonly object LogLock = new();

    /// <summary>Never logs page titles or workspace names.</summary>
    private static void Log(string message)
    {
        lock (LogLock) File.AppendAllText(LogPath, $"{DateTime.Now:HH:mm:ss.fff} [{Environment.ProcessId}] {message}\n");
    }

    [STAThread]
    private static void Main()
    {
        ApplicationConfiguration.Initialize();
        var browser = FindBrowser();
        if (browser is null) { Log("no browser among the parent processes"); return; }
        Log($"started by {browser.ProcessName} ({browser.Id})");

        using var labeler = new Labeler((uint)browser.Id, Log);
        // Creating a control installs the synchronization context used to reach this thread.
        using var marshal = new Control();
        _ = marshal.Handle;

        using var timer = new System.Windows.Forms.Timer { Interval = 100 };
        timer.Tick += (_, _) => { if (labeler.HasUnsettledWork) labeler.Refresh(); };
        timer.Start();

        Win32.WinEventProc onEvent = (_, ev, hwnd, idObject, idChild, _, _) =>
        {
            if (ev == Win32.EVENT_SYSTEM_FOREGROUND) labeler.OnForegroundChanged();
            else if (idObject == 0 && idChild == 0) labeler.OnTitleChanged(hwnd);
        };
        var names = Win32.SetWinEventHook(Win32.EVENT_OBJECT_NAMECHANGE, Win32.EVENT_OBJECT_NAMECHANGE, 0, onEvent, (uint)browser.Id, 0, 0);
        var focus = Win32.SetWinEventHook(Win32.EVENT_SYSTEM_FOREGROUND, Win32.EVENT_SYSTEM_FOREGROUND, 0, onEvent, 0, 0, 0);

        new Thread(() =>
        {
            try
            {
                using var input = Console.OpenStandardInput();
                while (Protocol.Read(input) is { } snapshot) marshal.BeginInvoke(() => labeler.OnSnapshot(snapshot));
                Log("input closed");
            }
            catch (Exception e) { Log($"input error: {e.Message}"); }
            marshal.BeginInvoke(Application.ExitThread);
        }) { IsBackground = true }.Start();

        Application.Run();
        Win32.UnhookWinEvent(names);
        Win32.UnhookWinEvent(focus);
        GC.KeepAlive(onEvent);
        labeler.Dispose();
        Log("restored and exiting");
    }

    /// <summary>The browser starts the helper directly or through cmd.exe.</summary>
    private static Process? FindBrowser()
    {
        var process = Process.GetCurrentProcess();
        for (var depth = 0; depth < 5; depth++)
        {
            var parent = Win32.ParentOf(process);
            if (parent == 0) return null;
            try { process = Process.GetProcessById(parent); } catch (ArgumentException) { return null; }
            if (process.ProcessName.ToLowerInvariant() is "brave" or "chrome" or "msedge" or "chromium") return process;
        }
        return null;
    }
}
