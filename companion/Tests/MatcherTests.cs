namespace OpenWorkspaces.Companion.Tests;

public class MatcherTests
{
    private static readonly Dictionary<int, nint> None = new();

    private static SnapshotWindow W(int id, string title, Bounds? b = null, bool focused = false, string state = "normal", int? recent = null) =>
        new(id, title, b ?? new(0, 0, 800, 600), state, focused, null, null, recent);

    private static NativeWindow N(int handle, string title, Bounds? b = null, double scale = 1, bool min = false, bool fg = false) =>
        new(handle, title, b ?? new(0, 0, 800, 600), scale, min, fg);

    private static Dictionary<int, nint> Match(SnapshotWindow[] w, NativeWindow[] n, Dictionary<int, nint>? mem = null, bool settled = true, bool held = false) =>
        Matcher.Match(w, n, mem ?? None, settled, held);

    [Fact]
    public void MatchesUniqueTitlesWithBrowserSuffix() =>
        Assert.Equal(new Dictionary<int, nint> { [1] = 10, [2] = 20 },
            Match([W(1, "Mail"), W(2, "Docs")], [N(20, "Docs - Brave"), N(10, "Mail - Brave")]));

    [Fact]
    public void DoesNotConfuseTitlesThatStartAlike() =>
        Assert.Empty(Match([W(1, "Page 1")], [N(10, "Page 10 - Brave")]));

    [Fact]
    public void EqualTitlesAreSettledByBoundsIncludingNegativeCoordinates()
    {
        Bounds left = new(-1920, 0, 1920, 1080), right = new(0, 0, 1920, 1080);
        Assert.Equal(new Dictionary<int, nint> { [1] = 10, [2] = 20 },
            Match([W(1, "Same", left), W(2, "Same", right)], [N(20, "Same - Brave", right), N(10, "Same - Brave", left)]));
    }

    [Fact]
    public void BoundsAreConvertedForDisplayScaling() =>
        Assert.Equal(new Dictionary<int, nint> { [1] = 10, [2] = 20 },
            Match([W(1, "Same", new(100, 100, 800, 600)), W(2, "Same", new(500, 100, 800, 600))],
                [N(10, "Same", new(150, 150, 1200, 900), 1.5), N(20, "Same", new(750, 150, 1200, 900), 1.5)]));

    [Fact]
    public void EqualTitlesAndBoundsStayUnlabeled() =>
        Assert.Empty(Match([W(1, "Same"), W(2, "Same")], [N(10, "Same"), N(20, "Same")]));

    [Fact]
    public void OrderOfUseSettlesEqualTitlesAndBounds()
    {
        // Windows lists the window used last first.
        Assert.Equal(new Dictionary<int, nint> { [3] = 30, [1] = 10, [2] = 20 },
            Match([W(1, "Same", recent: 2), W(2, "Same", recent: 1), W(3, "Mail", recent: 0)], [N(30, "Mail"), N(20, "Same"), N(10, "Same")]));
        Assert.Empty(Match([W(1, "Same", recent: 1), W(2, "Same", recent: 0)], [N(10, "Same"), N(20, "Same")], settled: false));
    }

    [Fact]
    public void OrderOfUseNeedsACompleteGroup()
    {
        SnapshotWindow a = W(1, "Same", recent: 1), b = W(2, "Same", recent: 0);
        Assert.Empty(Match([a, b], [N(10, "Same"), N(20, "Same"), N(99, "Same")])); // A window of another profile.
        Assert.Empty(Match([a, b, W(3, "Same")], [N(10, "Same"), N(20, "Same"), N(30, "Same")])); // Order unknown.
        Assert.Empty(Match([a, b], [N(10, "Same"), N(20, "Same", min: true)]));
        Assert.Empty(Match([a, W(2, "Same", recent: 1)], [N(10, "Same"), N(20, "Same")]));
    }

    [Fact]
    public void OrderOfUseIsIgnoredWhenIdentifiedWindowsContradictIt() =>
        Assert.Equal(new Dictionary<int, nint> { [3] = 30, [4] = 40 },
            Match([W(1, "Same", recent: 0), W(2, "Same", recent: 1), W(3, "Mail", recent: 2), W(4, "Docs", recent: 3)],
                [N(40, "Docs"), N(30, "Mail"), N(10, "Same"), N(20, "Same")]));

    [Fact]
    public void FocusCorrectsTwoWindowsWithEachOthersName()
    {
        SnapshotWindow[] w = [W(1, "Same", focused: true), W(2, "Same")];
        NativeWindow[] n = [N(10, "Same", fg: true), N(20, "Same")];
        Dictionary<int, nint> wrong = new() { [1] = 20, [2] = 10 };
        Assert.Equal(new Dictionary<int, nint> { [1] = 10, [2] = 20 }, Match(w, n, wrong, held: true));
        Assert.Equal(wrong, Match(w, n, wrong)); // The two sides may still describe different moments.
    }

    [Fact]
    public void FocusSettlesEqualTitlesAndLeavesTheOtherByElimination() =>
        Assert.Equal(new Dictionary<int, nint> { [1] = 10, [2] = 20 },
            Match([W(1, "Same", focused: true), W(2, "Same")], [N(10, "Same", fg: true), N(20, "Same")]));

    [Fact]
    public void FocusIsIgnoredUntilItSettles() =>
        Assert.Empty(Match([W(1, "Same", focused: true), W(2, "Same")], [N(10, "Same"), N(20, "Same", fg: true)], settled: false));

    [Fact]
    public void FocusNeedsAFittingTitle() =>
        Assert.Empty(Match([W(1, "Mail", focused: true)], [N(10, "Docs - Brave", fg: true)]));

    [Fact]
    public void MinimizedWindowsMatchByTitleButNotByBounds()
    {
        Assert.Single(Match([W(1, "Mail", state: "minimized")], [N(10, "Mail", new(-32000, -32000, 160, 28), min: true)]));
        Assert.Empty(Match([W(1, "Same", state: "minimized"), W(2, "Same", state: "minimized")], [N(10, "Same", min: true), N(20, "Same", min: true)]));
    }

    [Fact]
    public void AnUnknownWindowWithTheSameTitleMakesItAmbiguous() =>
        Assert.Empty(Match([W(1, "Same")], [N(10, "Same"), N(99, "Same")]));

    [Fact]
    public void RemembersAMatchWhenTitlesBecomeEqualOrLag() =>
        Assert.Equal(new Dictionary<int, nint> { [1] = 10, [2] = 20 },
            Match([W(1, "Same"), W(2, "Same")], [N(10, "Same"), N(20, "Old")], new() { [1] = 10, [2] = 20 }));

    [Fact]
    public void ForgetsClosedWindowsAndContradictedMatches()
    {
        Assert.Empty(Match([W(1, "Mail")], [N(20, "Docs")], new() { [1] = 10 }));
        Assert.Equal(new Dictionary<int, nint> { [1] = 20 },
            Match([W(1, "Mail")], [N(10, "Docs"), N(20, "Mail")], new() { [1] = 10 }));
    }

    [Theory]
    [InlineData(1.25)]
    [InlineData(1.5)]
    [InlineData(2)]
    public void EqualTitlesAreSettledByBoundsAtEveryScale(double scale)
    {
        Bounds a = new(101, 53, 801, 603), b = new(501, 53, 801, 603);
        Bounds Pixels(Bounds x) => new((int)(x.Left * scale), (int)(x.Top * scale), (int)(x.Width * scale), (int)(x.Height * scale));
        Assert.Equal(new Dictionary<int, nint> { [1] = 10, [2] = 20 },
            Match([W(1, "Same", a), W(2, "Same", b)], [N(20, "Same", Pixels(b), scale), N(10, "Same", Pixels(a), scale)]));
    }
}
