using System.Diagnostics;

namespace OpenWorkspaces.Companion;

internal enum Browser { Brave, Edge, Chrome, Chromium }

internal static class Browsers
{
    /// <summary>Browser of a process name, or null.</summary>
    public static Browser? Of(string processName) => processName.ToLowerInvariant() switch
    {
        "brave" => Browser.Brave,
        "msedge" => Browser.Edge,
        "chrome" => Browser.Chrome,
        "chromium" => Browser.Chromium,
        _ => null,
    };

    /// <summary>Browsers that run although none of their processes has a window.</summary>
    public static IReadOnlyList<Browser> WithoutWindows(IEnumerable<(string Name, int Pid)> processes, IReadOnlySet<int> withWindows) =>
        processes.Select(p => (Browser: Of(p.Name), p.Pid)).Where(p => p.Browser is not null).GroupBy(p => p.Browser!.Value)
            .Where(g => !g.Any(p => withWindows.Contains(p.Pid))).Select(g => g.Key).Order().ToList();

    /// <summary>The same for the programs that this Windows user runs now.</summary>
    public static IReadOnlyList<Browser> WithoutWindows()
    {
        using var current = Process.GetCurrentProcess();
        var found = new List<(string, int)>();
        foreach (var process in Process.GetProcesses())
            using (process)
            {
                try { if (process.SessionId == current.SessionId) found.Add((process.ProcessName, process.Id)); }
                catch (InvalidOperationException) { } // Ended meanwhile.
            }
        return WithoutWindows(found, Win32.ProcessesWithBrowserWindows());
    }

    public static string Name(this Browser browser) => browser switch
    {
        Browser.Edge => "Microsoft Edge",
        Browser.Chrome => "Google Chrome",
        _ => browser.ToString(),
    };
}

/// <summary>What a copy started by a browser tells the icon. Never titles or names.</summary>
internal readonly record struct Report(int Pid, int Thread, int BrowserPid, Browser Browser, int NamedWindows, int Waiting);

/// <summary>
/// A connected browser, how many of its windows have a workspace (all profiles together), and how many of
/// those do not show it yet.
/// </summary>
internal readonly record struct BrowserStatus(Browser Browser, int NamedWindows, int Waiting = 0);

/// <summary>The connections that the icon near the clock knows.</summary>
internal sealed class Connections(Func<int, bool> isRunning)
{
    private readonly Dictionary<int, Report> reports = [];

    /// <summary>Returns true when the visible state changed.</summary>
    public bool Add(Report report) => Change(() => reports[report.Pid] = report);

    /// <summary>Forgets copies that have ended.</summary>
    public bool Prune() => Change(() =>
    {
        foreach (var pid in reports.Keys.Where(pid => !isRunning(pid)).ToList()) reports.Remove(pid);
    });

    public IReadOnlyList<BrowserStatus> Status => reports.Values.GroupBy(r => r.Browser).OrderBy(g => g.Key)
        .Select(g => new BrowserStatus(g.Key, g.Sum(r => r.NamedWindows), g.Sum(r => r.Waiting))).ToList();

    /// <summary>A connected copy of this browser, or null.</summary>
    public Report? Find(Browser browser) =>
        reports.Values.Where(r => r.Browser == browser).Select(r => (Report?)r).LastOrDefault();

    private bool Change(Action action)
    {
        var before = Status;
        action();
        return !before.SequenceEqual(Status);
    }

    // The state as the result of a window message. 16 bits for each browser: connected (1), waiting windows (5)
    // and windows with a workspace (10).
    private const long Connected = 0x8000, MaxCount = 0x3FF, MaxWaiting = 0x1F;
    private const int WaitingShift = 10;

    public static long Pack(IEnumerable<BrowserStatus> status) =>
        status.Aggregate(0L, (all, s) => all | ((Connected | (Math.Min(s.Waiting, MaxWaiting) << WaitingShift) | Math.Min(s.NamedWindows, MaxCount)) << ((int)s.Browser * 16)));

    public static IReadOnlyList<BrowserStatus> Unpack(long packed) => Enum.GetValues<Browser>()
        .Select(b => (Browser: b, Bits: (packed >> ((int)b * 16)) & 0xFFFF))
        .Where(s => (s.Bits & Connected) != 0)
        .Select(s => new BrowserStatus(s.Browser, (int)(s.Bits & MaxCount), (int)((s.Bits >> WaitingShift) & MaxWaiting))).ToList();

    public static bool IsCompanionRunning(int pid)
    {
        try
        {
            using var process = Process.GetProcessById(pid);
            using var current = Process.GetCurrentProcess();
            return process.ProcessName.Equals(current.ProcessName, StringComparison.OrdinalIgnoreCase);
        }
        catch (Exception e) when (e is ArgumentException or InvalidOperationException) { return false; }
    }
}
