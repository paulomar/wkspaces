using System.Collections.Concurrent;
using System.Diagnostics;

namespace OpenWorkspaces.Companion;

/// <summary>Runs while the browser keeps the connection open.</summary>
internal static class Host
{
    public static int Run(string version)
    {
        using var browser = FindBrowser();
        using var output = Console.OpenStandardOutput();
        if (browser is null)
        {
            Wire.Write(output, Wire.Error("browser-not-found"));
            return 1;
        }

        var store = ModeStore.ForUser;
        if (store.Current == Mode.Quit)
        {
            Wire.Write(output, Wire.ModeChanged(Mode.Quit));
            return 0;
        }

        // Makes Windows create the message queue before other threads post to it.
        Win32.PeekMessageW(out _, 0, 0, 0, 0);
        var thread = Win32.GetCurrentThreadId();
        var work = new ConcurrentQueue<Incoming>();
        using var labeler = new Labeler(new WindowSystem((uint)browser.Id));
        var session = new Session(version, json => Wire.Write(output, json), labeler);
        var kind = Browsers.Of(browser.ProcessName)!.Value;
        Report? reported = null;
        var reportedAt = 0L;
        // Repeated now and then, because the icon may have started later.
        void ReportState()
        {
            if (!session.IsConnected) return;
            var report = new Report(Environment.ProcessId, (int)thread, browser.Id, kind, session.NamedWindows, labeler.Waiting);
            if (report == reported && Environment.TickCount64 - reportedAt < 1000) return;
            Tray.Send(report);
            (reported, reportedAt) = (report, Environment.TickCount64);
        }
        try { Installer.ForUser(version).StartIcon(welcome: false); }
        catch (System.ComponentModel.Win32Exception) { } // Works without the icon too.

        Win32.WinEventProc onEvent = (_, ev, hwnd, idObject, idChild, _, _) =>
        {
            if (ev == Win32.EVENT_SYSTEM_FOREGROUND) labeler.OnForegroundChanged();
            else if (idObject == 0 && idChild == 0) labeler.OnTitleChanged(hwnd);
        };
        var names = Win32.SetWinEventHook(Win32.EVENT_OBJECT_NAMECHANGE, Win32.EVENT_OBJECT_NAMECHANGE, 0, onEvent, (uint)browser.Id, 0, 0);
        var focus = Win32.SetWinEventHook(Win32.EVENT_SYSTEM_FOREGROUND, Win32.EVENT_SYSTEM_FOREGROUND, 0, onEvent, 0, 0, 0);
        Win32.SetTimer(0, 0, 100, 0);

        string? failure = null;
        void Stop(string? code)
        {
            Interlocked.CompareExchange(ref failure, code, null);
            Win32.PostThreadMessageW(thread, Win32.WM_QUIT, 0, 0);
        }
        var told = Mode.On;
        var lookedAt = 0L;
        void FollowMode()
        {
            if (!session.IsConnected || Environment.TickCount64 - lookedAt < 500) return;
            lookedAt = Environment.TickCount64;
            var mode = store.Current;
            if (mode == told) return;
            told = mode;
            labeler.Enabled = mode == Mode.On;
            Wire.Write(output, Wire.ModeChanged(mode));
            if (mode == Mode.Quit) Stop(null);
        }
        Background(() =>
        {
            try
            {
                using var input = Console.OpenStandardInput();
                while (Wire.Read(input) is { } message)
                {
                    work.Enqueue(message);
                    Win32.PostThreadMessageW(thread, Win32.WM_APP, 0, 0);
                }
                Stop(null);
            }
            catch (ProtocolException e) { Stop(e.Code); }
            catch (IOException) { Stop(null); }
        });
        // The installer ends running copies this way, so that the windows get their titles back.
        var exit = ExitSignal.Open();
        Background(() => { exit.WaitOne(); Stop(null); });

        try
        {
            while (Win32.GetMessageW(out var message, 0, 0, 0) > 0)
            {
                if (message.Message == Win32.WM_TIMER)
                {
                    FollowMode();
                    labeler.Tick();
                    ReportState();
                }
                else if (message.Message == Tray.OpenSettingsMessage) Wire.Write(output, Wire.OpenSettings());
                else if (message.Message == Win32.WM_APP) { while (work.TryDequeue(out var next)) session.Handle(next); }
                else Win32.DispatchMessageW(ref message);
            }
        }
        catch (ProtocolException e) { failure ??= e.Code; }
        catch (IOException) { } // The browser closed the connection while we answered.
        Win32.UnhookWinEvent(names);
        Win32.UnhookWinEvent(focus);
        GC.KeepAlive(onEvent);
        if (failure is null) return 0;
        try { Wire.Write(output, Wire.Error(failure)); } catch (IOException) { }
        return 1;
    }

    private static void Background(ThreadStart action) => new Thread(action) { IsBackground = true }.Start();

    /// <summary>The browser starts the companion directly or through cmd.exe.</summary>
    private static Process? FindBrowser()
    {
        var process = Process.GetCurrentProcess();
        for (var depth = 0; depth < 5; depth++)
        {
            var parent = Win32.ParentOf(process);
            if (parent == 0) return null;
            try { process = Process.GetProcessById(parent); } catch (ArgumentException) { return null; }
            if (Browsers.Of(process.ProcessName) is not null) return process;
        }
        return null;
    }
}

/// <summary>Event shared by the running copies and the installer of the same Windows user.</summary>
internal static class ExitSignal
{
    public static EventWaitHandle Open() =>
        new(false, EventResetMode.ManualReset, @"Local\OpenWorkspaces.Companion.Exit");
}
