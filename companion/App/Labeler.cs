namespace OpenWorkspaces.Companion;

/// <summary>The operations on windows that the labeler needs (Win32 in the app, a fake in tests).</summary>
internal interface IWindowSystem
{
    long Now { get; }
    nint Foreground { get; }
    /// <summary>Visible top-level windows of the browser that started this copy, front to back.</summary>
    IReadOnlyList<nint> BrowserWindows();
    bool Exists(nint window);
    string Title(nint window);
    void SetTitle(nint window, string title);
    (Bounds Pixels, double Scale, bool Minimized) Placement(nint window);
    /// <summary>Sets a window icon and returns the previous one. kind: 0 small, 1 big.</summary>
    nint SetIcon(nint window, int kind, nint icon);
    nint GetIcon(nint window, int kind);
    /// <summary>Returns 0 when the image cannot be used.</summary>
    nint CreateIcon(byte[] png, int kind);
    void DestroyIcon(nint icon);
    /// <summary>
    /// Marks the window as labeled by this copy. False when another running copy (another profile of
    /// the same browser) already labels it.
    /// </summary>
    bool Claim(nint window);
    void Release(nint window);
    bool ClaimedByOther(nint window);
}

/// <summary>Applies and restores titles and icons. Runs only on the message loop thread.</summary>
internal sealed class Labeler(IWindowSystem system) : ISessionTarget, IDisposable
{
    private const string Separator = " · ";
    private const int FocusSettleMs = 300;
    /// <summary>Focus this old corrects windows that got each other's name.</summary>
    private const int FocusHeldMs = 1500;
    /// <summary>Windows and browser change things without telling: look again at least this often.</summary>
    private const int CheckMs = 1000;
    /// <summary>A new pair has to be the answer for this long before the window is labeled.</summary>
    private const int ConfirmMs = 200;
    private const int MaxIcons = 500;

    private sealed class Label
    {
        public string Original = "";
        public string Applied = "";
        public readonly nint[] Icons = new nint[2];
        public readonly nint[] PreviousIcons = new nint[2];
        public bool HasIcons;
    }

    private readonly Dictionary<nint, Label> labels = [];
    private readonly Dictionary<string, nint[]> icons = [];
    private readonly Dictionary<int, (nint Handle, long Since)> candidates = [];
    private Dictionary<int, nint> confirmed = [];
    private SnapshotWindow[] windows = [];
    private int? focusedId;
    private long lastFocusChange = system.Now;
    private long lastRefresh = system.Now;
    private bool enabled = true;

    /// <summary>True while time alone can change the result: Tick compares again.</summary>
    public bool HasUnsettledWork { get; private set; }

    /// <summary>Windows with a workspace that do not show it yet, because they cannot be told apart.</summary>
    public int Waiting { get; private set; }

    /// <summary>False gives all windows their own titles and icons back.</summary>
    public bool Enabled
    {
        get => enabled;
        set
        {
            if (enabled == value) return;
            enabled = value;
            Refresh();
        }
    }

    /// <summary>Call often: compares again when something is unsettled, and now and then anyway.</summary>
    public void Tick()
    {
        if (HasUnsettledWork || system.Now - lastRefresh >= CheckMs) Refresh();
    }

    public void OnIcon(string key, byte[] png)
    {
        if (icons.ContainsKey(key) || icons.Count >= MaxIcons) return;
        nint[] created = [system.CreateIcon(png, 0), system.CreateIcon(png, 1)];
        if (created.Contains(0))
        {
            foreach (var icon in created) if (icon != 0) system.DestroyIcon(icon);
            return; // The window keeps the browser's icon.
        }
        icons[key] = created;
    }

    public void OnWindows(SnapshotWindow[] next)
    {
        windows = next;
        var focused = next.FirstOrDefault(w => w.Focused)?.Id;
        if (focused != focusedId)
        {
            focusedId = focused;
            lastFocusChange = system.Now;
        }
        Refresh();
    }

    public void OnForegroundChanged()
    {
        lastFocusChange = system.Now;
        HasUnsettledWork = true;
    }

    public void Refresh()
    {
        var now = system.Now;
        lastRefresh = now;
        var focusSettled = now - lastFocusChange >= FocusSettleMs;
        var foreground = system.Foreground;
        var natives = system.BrowserWindows().Where(h => labels.ContainsKey(h) || !system.ClaimedByOther(h)).Select(h =>
        {
            var (pixels, scale, minimized) = system.Placement(h);
            return new NativeWindow(h, OriginalTitle(h), pixels, scale, minimized, h == foreground);
        }).ToList();
        var matches = Matcher.Match(windows, natives, confirmed, focusSettled, now - lastFocusChange >= FocusHeldMs);

        // Title and focus can be a moment apart on the two sides: a new pair must hold for a while.
        foreach (var id in candidates.Keys.Where(id => !matches.ContainsKey(id)).ToList()) candidates.Remove(id);
        var accepted = new Dictionary<int, nint>();
        foreach (var (id, handle) in matches)
        {
            if (confirmed.TryGetValue(id, out var old) && old == handle) accepted[id] = handle;
            else if (!candidates.TryGetValue(id, out var candidate) || candidate.Handle != handle) candidates[id] = (handle, now);
            else if (now - candidate.Since >= ConfirmMs) accepted[id] = handle;
        }
        foreach (var id in accepted.Keys) candidates.Remove(id);
        confirmed = accepted;
        HasUnsettledWork = !focusSettled || candidates.Count > 0;

        var wanted = new Dictionary<nint, SnapshotWindow>();
        foreach (var w in windows)
            if (enabled && w.Name is not null && accepted.TryGetValue(w.Id, out var handle)) wanted[handle] = w;
        Waiting = enabled ? windows.Count(w => w.Name is not null) - wanted.Count : 0;
        foreach (var handle in labels.Keys.Where(h => !wanted.ContainsKey(h)).ToList()) Restore(handle);
        foreach (var (handle, w) in wanted) Apply(handle, w.Name!, w.IconKey);
    }

    /// <summary>The browser rewrote a title: put the name back at once.</summary>
    public void OnTitleChanged(nint handle)
    {
        if (!labels.ContainsKey(handle))
        {
            // May be the title that the extension reported a moment ago.
            HasUnsettledWork = true;
            return;
        }
        var id = confirmed.FirstOrDefault(p => p.Value == handle).Key;
        if (windows.FirstOrDefault(w => w.Id == id) is { Name: { } name } w) Apply(handle, name, w.IconKey);
    }

    private string OriginalTitle(nint handle)
    {
        var title = system.Title(handle);
        if (labels.TryGetValue(handle, out var label) && title == label.Applied) return label.Original;
        // A copy that was killed may have left its name behind.
        var left = windows.Where(w => w.Name is not null && title.StartsWith(w.Name + Separator, StringComparison.Ordinal))
            .MaxBy(w => w.Name!.Length);
        return left is null || labels.ContainsKey(handle) ? title : title[(left.Name!.Length + Separator.Length)..];
    }

    private void Apply(nint handle, string name, string? iconKey)
    {
        if (!labels.TryGetValue(handle, out var label) && !system.Claim(handle)) return;
        var original = OriginalTitle(handle);
        label ??= labels[handle] = new Label();
        label.Original = original;
        label.Applied = name + Separator + original;
        if (system.Title(handle) != label.Applied) system.SetTitle(handle, label.Applied);

        if (iconKey is not null && icons.TryGetValue(iconKey, out var wanted))
        {
            for (var kind = 0; kind <= 1; kind++)
            {
                if (label.HasIcons && label.Icons[kind] == wanted[kind] && system.GetIcon(handle, kind) == wanted[kind]) continue;
                var previous = system.SetIcon(handle, kind, wanted[kind]);
                if (!label.HasIcons) label.PreviousIcons[kind] = previous;
                label.Icons[kind] = wanted[kind];
            }
            label.HasIcons = true;
        }
    }

    private void Restore(nint handle)
    {
        if (!labels.Remove(handle, out var label) || !system.Exists(handle)) return;
        if (system.Title(handle) == label.Applied) system.SetTitle(handle, label.Original);
        if (label.HasIcons)
            for (var kind = 0; kind <= 1; kind++) system.SetIcon(handle, kind, label.PreviousIcons[kind]);
        system.Release(handle);
    }

    public void Dispose()
    {
        foreach (var handle in labels.Keys.ToList()) Restore(handle);
        foreach (var icon in icons.Values.SelectMany(i => i)) system.DestroyIcon(icon);
        icons.Clear();
    }
}
