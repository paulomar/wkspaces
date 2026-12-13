namespace OpenWorkspaces.Companion;

/// <summary>A browser window as Windows sees it. Title excludes the prefix added by the companion.</summary>
internal sealed record NativeWindow(nint Handle, string Title, Bounds Pixels, double Scale, bool Minimized, bool Foreground);

/// <summary>
/// Maps extension window ids to window handles. Never guesses: a window that stays ambiguous is left
/// out and tried again later.
/// </summary>
internal static class Matcher
{
    private const int Tolerance = 8;

    /// <param name="focusSettled">
    /// True when the focus changed on neither side recently. Otherwise the two sides may describe
    /// different moments, and focus cannot tell equal titles apart.
    /// </param>
    /// <param name="focusHeld">True when it was settled long enough to correct an earlier pair.</param>
    /// <param name="natives">Front to back, as Windows lists them.</param>
    public static Dictionary<int, nint> Match(
        IReadOnlyList<SnapshotWindow> windows, IReadOnlyList<NativeWindow> natives,
        IReadOnlyDictionary<int, nint> remembered, bool focusSettled, bool focusHeld = false)
    {
        var result = new Dictionary<int, nint>();
        var corrected = focusHeld ? ContradictedByFocus(windows, natives, remembered) : 0;
        foreach (var w in windows)
        {
            if (!remembered.TryGetValue(w.Id, out var handle)) continue;
            var native = natives.FirstOrDefault(n => n.Handle == handle);
            if (native is null) continue;
            if (corrected != 0 && (w.Focused || handle == corrected)) continue;
            // Forget a remembered pair that now contradicts the titles on both sides.
            if (focusSettled && w.Title != "" && !TitleFits(w, native)
                && natives.Any(n => n.Handle != handle && TitleFits(w, n) && !ClaimedByAnother(w, n, windows, remembered))) continue;
            result[w.Id] = handle;
        }

        bool progress;
        do
        {
            progress = false;
            var openWindows = windows.Where(w => !result.ContainsKey(w.Id)).ToList();
            var openNatives = natives.Where(n => !result.ContainsValue(n.Handle)).ToList();

            if (focusSettled)
            {
                var focused = openWindows.Where(w => w.Focused).ToList();
                var foreground = openNatives.FirstOrDefault(n => n.Foreground);
                if (focused.Count == 1 && foreground is not null && TitleFits(focused[0], foreground))
                {
                    result[focused[0].Id] = foreground.Handle;
                    progress = true;
                    continue;
                }
            }
            progress = AddUnique(openWindows, openNatives, result, TitleFits)
                || AddUnique(openWindows, openNatives, result, (w, n) => TitleFits(w, n) && BoundsFit(w, n))
                || (focusSettled && AddByUse(windows, natives, openWindows, openNatives, result));
        } while (progress);
        return result;
    }

    /// <summary>The focused window, when it was paired with another window that looks the same; or 0.</summary>
    private static nint ContradictedByFocus(
        IReadOnlyList<SnapshotWindow> windows, IReadOnlyList<NativeWindow> natives, IReadOnlyDictionary<int, nint> remembered)
    {
        var focused = windows.Where(w => w.Focused).Take(2).ToList();
        var foreground = natives.FirstOrDefault(n => n.Foreground);
        return focused.Count == 1 && foreground is not null && TitleFits(focused[0], foreground)
            && remembered.TryGetValue(focused[0].Id, out var handle) && handle != foreground.Handle ? foreground.Handle : 0;
    }

    /// <summary>
    /// Windows with the same title and position: the one used later is in front. Only counts when the group
    /// is complete on both sides and the order agrees with the windows that are already identified.
    /// </summary>
    private static bool AddByUse(IReadOnlyList<SnapshotWindow> windows, IReadOnlyList<NativeWindow> natives,
        List<SnapshotWindow> openWindows, List<NativeWindow> openNatives, Dictionary<int, nint> result)
    {
        static bool Fits(SnapshotWindow w, NativeWindow n) => TitleFits(w, n) && BoundsFit(w, n);
        var order = natives.Where(n => !n.Minimized).Select(n => n.Handle).ToList();
        var known = windows.Where(w => w.Recent is not null && result.ContainsKey(w.Id) && order.Contains(result[w.Id]))
            .OrderBy(w => w.Recent).Select(w => order.IndexOf(result[w.Id])).ToList();
        if (known.Zip(known.Skip(1)).Any(pair => pair.First > pair.Second)) return false;

        foreach (var first in openWindows)
        {
            var places = openNatives.Where(n => Fits(first, n)).ToList();
            var group = openWindows.Where(w => places.Any(n => TitleFits(w, n))).OrderBy(w => w.Recent).ToList();
            if (places.Count < 2 || group.Count != places.Count
                || openNatives.Count(n => TitleFits(first, n)) != places.Count
                || group.Any(w => w.Recent is null || places.Any(n => !Fits(w, n)))
                || group.Select(w => w.Recent).Distinct().Count() != group.Count) continue;
            foreach (var (w, n) in group.Zip(places)) result[w.Id] = n.Handle;
            return true;
        }
        return false;
    }

    private static bool ClaimedByAnother(SnapshotWindow window, NativeWindow native,
        IReadOnlyList<SnapshotWindow> windows, IReadOnlyDictionary<int, nint> remembered) =>
        windows.Any(o => o.Id != window.Id && TitleFits(o, native)
            && remembered.TryGetValue(o.Id, out var handle) && handle == native.Handle);

    /// <summary>Adds one pair in which each side fits only the other.</summary>
    private static bool AddUnique(List<SnapshotWindow> windows, List<NativeWindow> natives,
        Dictionary<int, nint> result, Func<SnapshotWindow, NativeWindow, bool> fits)
    {
        foreach (var w in windows)
        {
            var candidates = natives.Where(n => fits(w, n)).Take(2).ToList();
            if (candidates.Count != 1 || windows.Count(o => fits(o, candidates[0])) != 1) continue;
            result[w.Id] = candidates[0].Handle;
            return true;
        }
        return false;
    }

    /// <summary>The browser appends its own suffix (" - Brave"), so the page title is a prefix.</summary>
    public static bool TitleFits(SnapshotWindow window, NativeWindow native)
    {
        var page = Normalize(window.Title);
        var title = Normalize(native.Title);
        return page != "" && title.StartsWith(page, StringComparison.Ordinal)
            && (title.Length == page.Length || title[page.Length] == ' ');
    }

    /// <summary>The extension reports device-independent pixels; Windows reports physical ones.</summary>
    public static bool BoundsFit(SnapshotWindow window, NativeWindow native)
    {
        if (native.Minimized || window.State == "minimized") return false;
        bool Near(int expected, int pixels) => Math.Abs(expected * native.Scale - pixels) <= Tolerance * native.Scale;
        return Near(window.Bounds.Left, native.Pixels.Left) && Near(window.Bounds.Top, native.Pixels.Top)
            && Near(window.Bounds.Width, native.Pixels.Width) && Near(window.Bounds.Height, native.Pixels.Height);
    }

    private static string Normalize(string text) =>
        string.Join(' ', text.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
}
