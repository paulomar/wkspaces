using System.Drawing.Drawing2D;

namespace TaskbarPoc;

/// <summary>Applies and restores titles and icons. Runs only on the message loop thread.</summary>
internal sealed class Labeler(uint browserPid, Action<string> log) : IDisposable
{
    private const int SettleMs = 300;

    private sealed class Label
    {
        public string Original = "";
        public string? Applied;
        public Workspace? Workspace;
        public Icon? Icon;
        public readonly Dictionary<int, nint> PreviousIcons = new();
    }

    private readonly Dictionary<nint, Label> labels = new();
    private Dictionary<int, nint> remembered = new();
    private Snapshot? snapshot;
    private long lastChange = Environment.TickCount64;

    public bool HasUnsettledWork { get; private set; }

    public void OnSnapshot(Snapshot next)
    {
        snapshot = next;
        lastChange = Environment.TickCount64;
        Refresh();
    }

    public void OnForegroundChanged()
    {
        lastChange = Environment.TickCount64;
        HasUnsettledWork = true;
    }

    public void Refresh()
    {
        if (snapshot is null) return;
        var settled = Environment.TickCount64 - lastChange >= SettleMs;
        var foreground = Win32.GetForegroundWindow();
        var natives = Win32.BrowserWindows(browserPid).Select(h =>
        {
            Win32.GetWindowRect(h, out var r);
            return new NativeWindow(h, OriginalTitle(h), new(r.Left, r.Top, r.Right - r.Left, r.Bottom - r.Top),
                Win32.GetDpiForWindow(h) / 96.0, Win32.IsIconic(h), h == foreground);
        }).ToList();
        var matches = Matcher.Match(snapshot.Windows, natives, remembered, settled);
        foreach (var (id, handle) in matches)
            if (!remembered.TryGetValue(id, out var old) || old != handle) log($"matched window {id} -> {handle:X}");
        remembered = matches;
        HasUnsettledWork = !settled;

        var wanted = new Dictionary<nint, Workspace>();
        foreach (var w in snapshot.Windows)
            if (w.Workspace is not null && matches.TryGetValue(w.Id, out var handle)) wanted[handle] = w.Workspace;
        foreach (var handle in labels.Keys.Except(wanted.Keys).ToList()) Restore(handle);
        foreach (var (handle, workspace) in wanted) Apply(handle, workspace);
    }

    /// <summary>The browser rewrote a title: put the prefix back at once.</summary>
    public void OnTitleChanged(nint handle)
    {
        if (labels.TryGetValue(handle, out var label) && label.Workspace is not null) Apply(handle, label.Workspace);
    }

    private string OriginalTitle(nint handle)
    {
        var title = Win32.Title(handle);
        if (labels.TryGetValue(handle, out var label)) return title == label.Applied ? label.Original : title;
        // A previous helper that was killed may have left its prefix behind.
        var left = snapshot?.Windows.FirstOrDefault(w => w.Workspace is not null
            && title.StartsWith($"{w.Workspace.Name} · ", StringComparison.Ordinal))?.Workspace;
        return left is null ? title : title[$"{left.Name} · ".Length..];
    }

    private void Apply(nint handle, Workspace workspace)
    {
        var original = OriginalTitle(handle);
        if (!labels.TryGetValue(handle, out var label)) labels[handle] = label = new Label();
        label.Original = original;
        var title = $"{workspace.Name} · {label.Original}";
        label.Applied = title;
        if (Win32.Title(handle) != title) Win32.SetTitle(handle, title);
        if (label.Icon is null || label.Workspace != workspace)
        {
            var old = label.Icon;
            label.Icon = Draw(workspace);
            SetIcons(handle, label);
            old?.Dispose();
        }
        else if (Win32.Send(handle, Win32.WM_GETICON, 1, 0) != label.Icon.Handle) SetIcons(handle, label);
        label.Workspace = workspace;
    }

    private static void SetIcons(nint handle, Label label)
    {
        for (var kind = 0; kind <= 1; kind++)
        {
            var previous = Win32.Send(handle, Win32.WM_SETICON, kind, label.Icon!.Handle);
            label.PreviousIcons.TryAdd(kind, previous);
        }
    }

    private void Restore(nint handle)
    {
        if (!labels.Remove(handle, out var label)) return;
        if (Win32.IsWindow(handle))
        {
            if (Win32.Title(handle) == label.Applied) Win32.SetTitle(handle, label.Original);
            foreach (var (kind, icon) in label.PreviousIcons) Win32.Send(handle, Win32.WM_SETICON, kind, icon);
        }
        label.Icon?.Dispose();
    }

    private static Icon Draw(Workspace workspace)
    {
        using var bitmap = new Bitmap(32, 32);
        using (var g = Graphics.FromImage(bitmap))
        {
            Color color;
            try { color = ColorTranslator.FromHtml(workspace.Color); } catch { color = Color.FromArgb(0, 120, 212); }
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAlias;
            using var fill = new SolidBrush(color);
            using var path = new GraphicsPath();
            path.AddArc(0, 0, 12, 12, 180, 90); path.AddArc(19, 0, 12, 12, 270, 90);
            path.AddArc(19, 19, 12, 12, 0, 90); path.AddArc(0, 19, 12, 12, 90, 90);
            path.CloseFigure();
            g.FillPath(fill, path);
            using var ink = new SolidBrush(color.GetBrightness() > 0.6 ? Color.Black : Color.White);
            using var font = new Font("Segoe UI", 22, FontStyle.Bold, GraphicsUnit.Pixel);
            using var center = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center };
            g.DrawString(workspace.Letter ?? "", font, ink, new RectangleF(0, 0, 32, 32), center);
        }
        // The handle lives until the helper exits; it is a throwaway process with few icons.
        return Icon.FromHandle(bitmap.GetHicon());
    }

    public void Dispose()
    {
        foreach (var handle in labels.Keys.ToList()) Restore(handle);
    }
}
