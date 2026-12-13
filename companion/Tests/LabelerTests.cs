namespace OpenWorkspaces.Companion.Tests;

public class LabelerTests
{
    /// <summary>In-memory windows. Claims are shared, as window properties are between processes.</summary>
    private sealed class Desktop
    {
        public sealed class Win
        {
            public string Title = "";
            public nint[] Icons = [1, 2];
            public Copy? Owner;
        }

        public readonly Dictionary<nint, Win> Windows = [];
        public long Now = 1000;
        public nint Foreground;
        public int IconsAlive;
        public nint NextIcon = 100;
    }

    private sealed class Copy(Desktop d) : IWindowSystem
    {
        public bool Alive = true;
        public int TitleWrites;
        public long Now => d.Now;
        public nint Foreground => d.Foreground;
        public IReadOnlyList<nint> BrowserWindows() => d.Windows.Keys.ToList();
        public bool Exists(nint w) => d.Windows.ContainsKey(w);
        public string Title(nint w) => d.Windows[w].Title;
        public void SetTitle(nint w, string title) { d.Windows[w].Title = title; TitleWrites++; }
        public (Bounds, double, bool) Placement(nint w) => (new(0, 0, 800, 600), 1, false);
        public nint SetIcon(nint w, int kind, nint icon) { var old = d.Windows[w].Icons[kind]; d.Windows[w].Icons[kind] = icon; return old; }
        public nint GetIcon(nint w, int kind) => d.Windows[w].Icons[kind];
        public nint CreateIcon(byte[] png, int kind) { if (png.Length == 0) return 0; d.IconsAlive++; return d.NextIcon++; }
        public void DestroyIcon(nint icon) => d.IconsAlive--;
        public bool ClaimedByOther(nint w) => d.Windows[w].Owner is { Alive: true } o && o != this;
        public bool Claim(nint w) { if (ClaimedByOther(w)) return false; d.Windows[w].Owner = this; return true; }
        public void Release(nint w) => d.Windows[w].Owner = null;
    }

    private readonly Desktop desktop = new();
    private readonly Copy system;
    private readonly Labeler labeler;

    public LabelerTests()
    {
        system = new Copy(desktop);
        labeler = new Labeler(system);
        desktop.Windows[10] = new() { Title = "Mail - Brave" };
        desktop.Windows[20] = new() { Title = "Docs - Brave" };
    }

    private static SnapshotWindow W(int id, string title, string? name, bool focused = false, string? icon = null) =>
        new(id, title, new(0, 0, 800, 600), "normal", focused, name, icon);

    private void Wait(int ms, Labeler? which = null)
    {
        which ??= labeler;
        for (var i = 0; i < ms; i += 100)
        {
            desktop.Now += 100;
            which.Tick();
        }
    }

    private string Title(nint w) => desktop.Windows[w].Title;

    [Fact]
    public void LabelsWindowsOfWorkspacesAndLeavesTheOthers()
    {
        labeler.OnWindows([W(1, "Mail", "Work"), W(2, "Docs", null)]);
        Wait(500);
        Assert.Equal("Work · Mail - Brave", Title(10));
        Assert.Equal("Docs - Brave", Title(20));
        Assert.False(labeler.HasUnsettledWork);
    }

    [Fact]
    public void DoesNotLabelAMatchThatDoesNotLast()
    {
        // The extension reports the old title for a moment, which fits another window.
        labeler.OnWindows([W(1, "Docs", "Work")]);
        desktop.Now += 100;
        labeler.OnWindows([W(1, "Mail", "Work")]);
        Assert.Equal("Docs - Brave", Title(20));
        Wait(500);
        Assert.Equal("Docs - Brave", Title(20));
        Assert.Equal("Work · Mail - Brave", Title(10));
    }

    [Fact]
    public void PutsTheNameBackAtOnceWhenThePageChangesItsTitle()
    {
        labeler.OnWindows([W(1, "Mail", "Work")]);
        Wait(500);
        desktop.Windows[10].Title = "News - Brave";
        labeler.OnTitleChanged(10);
        Assert.Equal("Work · News - Brave", Title(10));
        labeler.OnTitleChanged(20);
        Assert.Equal("Docs - Brave", Title(20));
    }

    [Fact]
    public void FollowsRenamesAndUnboundWindows()
    {
        labeler.OnWindows([W(1, "Mail", "Work")]);
        Wait(500);
        labeler.OnWindows([W(1, "Mail", "Office")]);
        Assert.Equal("Office · Mail - Brave", Title(10));
        labeler.OnWindows([W(1, "Mail", null)]);
        Assert.Equal("Mail - Brave", Title(10));
    }

    [Fact]
    public void SamePageInTheSamePlaceStaysUnnamedUntilFocused()
    {
        desktop.Windows[20].Title = "Mail - Brave";
        labeler.OnWindows([W(1, "Mail", "Work"), W(2, "Mail", "Home")]);
        Wait(1000);
        Assert.Equal("Mail - Brave", Title(10));
        Assert.Equal("Mail - Brave", Title(20));

        desktop.Foreground = 20;
        labeler.OnForegroundChanged();
        labeler.OnWindows([W(1, "Mail", "Work"), W(2, "Mail", "Home", focused: true)]);
        Wait(1000);
        Assert.Equal("Home · Mail - Brave", Title(20));
        Assert.Equal("Work · Mail - Brave", Title(10));
    }

    [Fact]
    public void SetsIconsOnceAndRestoresEverything()
    {
        labeler.OnIcon("k", [1]);
        labeler.OnIcon("k", [1]);
        Assert.Equal(2, desktop.IconsAlive);
        labeler.OnWindows([W(1, "Mail", "Work", icon: "k")]);
        Wait(500);
        Assert.Equal([100, 101], desktop.Windows[10].Icons);
        // The browser replaces the icon: the original one must still be the one restored later.
        desktop.Windows[10].Icons[1] = 2;
        labeler.OnWindows([W(1, "Mail", "Work", icon: "k")]);
        Assert.Equal(101, desktop.Windows[10].Icons[1]);

        labeler.Dispose();
        Assert.Equal("Mail - Brave", Title(10));
        Assert.Equal([1, 2], desktop.Windows[10].Icons);
        Assert.Null(desktop.Windows[10].Owner);
        Assert.Equal(0, desktop.IconsAlive);
    }

    [Fact]
    public void NamesAWindowWhoseTitleArrivesLate()
    {
        // The extension already reports the new page, Windows still shows the old one.
        labeler.OnWindows([W(1, "News", "Work")]);
        Wait(3000);
        Assert.Equal(1, labeler.Waiting);
        desktop.Windows[10].Title = "News - Brave";
        labeler.OnTitleChanged(10);
        Wait(500);
        Assert.Equal("Work · News - Brave", Title(10));
        Assert.Equal(0, labeler.Waiting);

        // The same without any message about the change.
        labeler.OnWindows([W(1, "News", "Work"), W(2, "Maps", "Home")]);
        Wait(3000);
        desktop.Windows[20].Title = "Maps - Brave";
        Wait(1500);
        Assert.Equal("Home · Maps - Brave", Title(20));
    }

    [Fact]
    public void PutsAReplacedIconBackByItself()
    {
        labeler.OnIcon("k", [1]);
        labeler.OnWindows([W(1, "Mail", "Work", icon: "k")]);
        Wait(500);
        desktop.Windows[10].Icons = [7, 8];
        Wait(1100);
        Assert.Equal([100, 101], desktop.Windows[10].Icons);
    }

    [Fact]
    public void TurnedOffWindowsLookAsWithoutTheApp()
    {
        labeler.OnIcon("k", [1]);
        labeler.OnWindows([W(1, "Mail", "Work", icon: "k")]);
        Wait(500);
        labeler.Enabled = false;
        Assert.Equal("Mail - Brave", Title(10));
        Assert.Equal([1, 2], desktop.Windows[10].Icons);
        labeler.OnWindows([W(1, "Mail", "Office", icon: "k")]);
        Wait(2000);
        Assert.Equal("Mail - Brave", Title(10));
        Assert.Equal(0, labeler.Waiting);
        labeler.Enabled = true;
        Assert.Equal("Office · Mail - Brave", Title(10));
        Assert.Equal([100, 101], desktop.Windows[10].Icons);
    }

    [Fact]
    public void AnUnusableIconKeepsTheBrowsersIcon()
    {
        labeler.OnIcon("k", []);
        labeler.OnWindows([W(1, "Mail", "Work", icon: "k")]);
        Wait(500);
        Assert.Equal("Work · Mail - Brave", Title(10));
        Assert.Equal([1, 2], desktop.Windows[10].Icons);
    }

    [Fact]
    public void DoesNotRepeatTheNameLeftByAKilledCopy()
    {
        labeler.OnWindows([W(1, "Mail", "Work")]);
        Wait(500);
        system.Alive = false;
        var next = new Labeler(new Copy(desktop));
        next.OnWindows([W(1, "Mail", "Work")]);
        Wait(500, next);
        Assert.Equal("Work · Mail - Brave", Title(10));
        next.Dispose();
        Assert.Equal("Mail - Brave", Title(10));
    }

    [Fact]
    public void AnotherProfileNeverTakesALabeledWindow()
    {
        labeler.OnWindows([W(1, "Mail", "Work")]);
        Wait(500);
        // The other profile shows the same page, in a window that Windows does not show yet.
        var other = new Labeler(new Copy(desktop));
        other.OnWindows([W(1, "Mail", "Private")]);
        Wait(1000, other);
        other.Dispose();
        Assert.Equal("Work · Mail - Brave", Title(10));
    }

    [Fact]
    public void DoesNotRewriteTitlesThatAreAlreadyRight()
    {
        labeler.OnWindows([W(1, "Mail", "Work")]);
        Wait(500);
        var writes = system.TitleWrites;
        for (var i = 0; i < 5; i++)
        {
            labeler.OnWindows([W(1, "Mail", "Work")]);
            labeler.OnTitleChanged(10);
        }
        Assert.Equal(writes, system.TitleWrites);
    }

    [Fact]
    public void ClosedWindowsAreForgotten()
    {
        labeler.OnWindows([W(1, "Mail", "Work")]);
        Wait(500);
        desktop.Windows.Remove(10);
        labeler.OnWindows([]);
        labeler.Dispose();
        Assert.Equal("Docs - Brave", Title(20));
    }
}
