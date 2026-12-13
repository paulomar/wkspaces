using System.Buffers.Binary;

namespace OpenWorkspaces.Companion.Tests;

public class ConnectionsTests
{
    private readonly HashSet<int> running = [1, 2, 3];
    private Connections Create() => new(running.Contains);

    [Fact]
    public void AddsUpTheProfilesOfEachBrowser()
    {
        var connections = Create();
        Assert.True(connections.Add(new(1, 11, 100, Browser.Edge, 2)));
        Assert.True(connections.Add(new(2, 12, 200, Browser.Brave, 1)));
        Assert.True(connections.Add(new(3, 13, 100, Browser.Edge, 3)));
        Assert.Equal([new(Browser.Brave, 1), new(Browser.Edge, 5)], connections.Status);
        Assert.Equal(12, connections.Find(Browser.Brave)?.Thread);
        Assert.Null(connections.Find(Browser.Chrome));
    }

    [Fact]
    public void ReportsOnlyVisibleChanges()
    {
        var connections = Create();
        connections.Add(new(1, 11, 100, Browser.Edge, 2));
        Assert.False(connections.Add(new(1, 11, 100, Browser.Edge, 2)));
        Assert.True(connections.Add(new(1, 11, 100, Browser.Edge, 0)));
        Assert.False(connections.Prune());
    }

    [Fact]
    public void ForgetsCopiesThatEnded()
    {
        var connections = Create();
        connections.Add(new(1, 11, 100, Browser.Edge, 2));
        running.Remove(1);
        Assert.True(connections.Prune());
        Assert.Empty(connections.Status);
    }

    [Fact]
    public void TheStateSurvivesTheWindowMessage()
    {
        BrowserStatus[] all = [new(Browser.Brave, 0), new(Browser.Edge, 7), new(Browser.Chrome, 1), new(Browser.Chromium, 32767)];
        Assert.Equal(all, Connections.Unpack(Connections.Pack(all)));
        Assert.Empty(Connections.Unpack(0));
        Assert.Equal([new(Browser.Edge, 32767)], Connections.Unpack(Connections.Pack([new(Browser.Edge, 99999)])));
    }

    [Theory]
    [InlineData("brave", Browser.Brave)]
    [InlineData("MSEDGE", Browser.Edge)]
    [InlineData("chrome", Browser.Chrome)]
    public void KnowsBrowsersByTheirProcess(string process, object browser) => Assert.Equal(browser, Browsers.Of(process));

    [Fact]
    public void IgnoresOtherPrograms() => Assert.Null(Browsers.Of("explorer"));

    [Fact]
    public void DescribesTheStateInBothLanguages()
    {
        BrowserStatus[] two = [new(Browser.Brave, 1), new(Browser.Edge, 3)];
        Assert.Equal("Connected to Brave and Microsoft Edge", Texts.English.ConnectedTitle(two));
        Assert.Equal("Conectado ao Brave e ao Microsoft Edge", Texts.Portuguese.ConnectedTitle(two));
        Assert.Equal("Brave: 1 window with a workspace", Texts.English.BrowserLine(two[0]));
        Assert.Equal("Microsoft Edge: 3 janelas com espaço de trabalho", Texts.Portuguese.BrowserLine(two[1]));
        // Windows cuts the text of the icon at 127 characters.
        BrowserStatus[] all = [.. Enum.GetValues<Browser>().Select(b => new BrowserStatus(b, 1))];
        Assert.InRange($"{Texts.Title}\n{Texts.Portuguese.ConnectedTitle(all)}".Length, 1, 127);
    }

    [Theory]
    [InlineData(16, 16)]
    [InlineData(17, 20)]
    [InlineData(32, 32)]
    [InlineData(100, 256)]
    [InlineData(500, 256)]
    public void PicksTheIconPictureForTheSize(int wanted, int expected)
    {
        foreach (var name in new[] { Icons.Connected, Icons.Idle })
        {
            var png = Icons.Pick(Icons.Read(name), wanted);
            // The width follows the PNG signature and the header of the first chunk.
            Assert.Equal(expected, BinaryPrimitives.ReadInt32BigEndian(png.AsSpan(16)));
        }
    }
}
