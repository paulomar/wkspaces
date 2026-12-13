namespace OpenWorkspaces.Companion.Tests;

public class MatcherTests
{
    private static readonly Dictionary<int, nint> None = new();

    private static SnapshotWindow W(int id, string title, Bounds? b = null, bool focused = false, string state = "normal") =>
        new(id, title, b ?? new(0, 0, 800, 600), state, focused, null, null);

    private static NativeWindow N(int handle, string title, Bounds? b = null, double scale = 1, bool min = false, bool fg = false) =>
        new(handle, title, b ?? new(0, 0, 800, 600), scale, min, fg);

    private static Dictionary<int, nint> Match(SnapshotWindow[] w, NativeWindow[] n, Dictionary<int, nint>? mem = null, bool settled = true) =>
        Matcher.Match(w, n, mem ?? None, settled);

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
