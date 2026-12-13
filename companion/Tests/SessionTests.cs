using System.Buffers.Binary;
using System.Text;
using System.Text.Json;

namespace OpenWorkspaces.Companion.Tests;

public class SessionTests
{
    private const string Window = """{"id":3,"title":"é","bounds":{"left":-5,"top":1,"width":2,"height":3},"state":"normal","focused":true,"name":"W","iconKey":"k"}""";
    private static readonly string Png = Convert.ToBase64String([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 1]);

    private sealed class Target : ISessionTarget
    {
        public readonly List<string> Calls = [];
        public void OnIcon(string key, byte[] png) => Calls.Add($"icon {key} {png.Length}");
        public void OnWindows(SnapshotWindow[] windows) => Calls.Add($"windows {windows.Length}");
    }

    private static MemoryStream Frame(string json, int? length = null)
    {
        var body = Encoding.UTF8.GetBytes(json);
        var head = new byte[4];
        BinaryPrimitives.WriteInt32LittleEndian(head, length ?? body.Length);
        return new MemoryStream([.. head, .. body]);
    }

    private static (List<string> Calls, List<string> Replies) Run(params string[] messages)
    {
        var target = new Target();
        var replies = new List<string>();
        var session = new Session("1.2.3", json => replies.Add(Encoding.UTF8.GetString(json)), target);
        foreach (var m in messages) session.Handle(Wire.Read(Frame(m))!);
        return (target.Calls, replies);
    }

    [Fact]
    public void AnswersHelloAndThenAcceptsIconsAndWindows()
    {
        var (calls, replies) = Run("""{"type":"hello","protocol":1,"extension":"1.6.0"}""",
            $$"""{"type":"icon","key":"k","png":"{{Png}}"}""", $$"""{"type":"windows","windows":[{{Window}}]}""");
        Assert.Equal("""{"type":"hello","protocols":[1],"version":"1.2.3"}""", Assert.Single(replies));
        Assert.Equal(["icon k 9", "windows 1"], calls);
    }

    [Fact]
    public void TellsTheModeAndReadsTheOrderOfUse()
    {
        Assert.Equal("""{"type":"mode","mode":"off"}""", System.Text.Encoding.UTF8.GetString(Wire.ModeChanged(Mode.Off)));
        var ranked = Window[..^1] + ""","recent":3}""";
        var windows = Wire.Read(Frame($$"""{"type":"windows","windows":[{{ranked}},{{Window}}]}"""))!.Windows!;
        Assert.Equal([3, null], windows.Select(w => w.Recent));
    }

    [Fact]
    public void CountsTheWindowsThatHaveAWorkspace()
    {
        var session = new Session("1", _ => { }, new Target());
        Assert.False(session.IsConnected);
        session.Handle(Wire.Read(Frame("""{"type":"hello","protocol":1}"""))!);
        Assert.True(session.IsConnected);
        var unnamed = Window.Replace("\"name\":\"W\"", "\"name\":null");
        session.Handle(Wire.Read(Frame($$"""{"type":"windows","windows":[{{Window}},{{unnamed}},{{Window}}]}"""))!);
        Assert.Equal(2, session.NamedWindows);
    }

    [Fact]
    public void LabelsNothingWithAnotherProtocol()
    {
        var (calls, replies) = Run("""{"type":"hello","protocol":2}""", $$"""{"type":"windows","windows":[{{Window}}]}""");
        Assert.Single(replies);
        Assert.Empty(calls);
    }

    [Fact]
    public void RefusesMessagesBeforeHello() =>
        Assert.Equal("hello-expected", Assert.Throws<ProtocolException>(() => Run("""{"type":"windows","windows":[]}""")).Code);

    [Fact]
    public void IgnoresUnknownMessagesAndFieldsOfLaterVersions() =>
        Assert.Empty(Run("""{"type":"hello","protocol":1,"new":1}""", """{"type":"later"}""").Calls);

    [Fact]
    public void RefusesIconsThatAreNotPng() =>
        Assert.Throws<ProtocolException>(() => Run("""{"type":"hello","protocol":1}""", """{"type":"icon","key":"k","png":"AAAA"}"""));

    [Fact]
    public void ReadsWindowsAndDetectsTheEnd()
    {
        var w = Wire.Read(Frame($$"""{"type":"windows","windows":[{{Window}}]}"""))!.Windows![0];
        Assert.Equal(new SnapshotWindow(3, "é", new(-5, 1, 2, 3), "normal", true, "W", "k"), w);
        Assert.Null(Wire.Read(new MemoryStream()));
        Assert.Null(Wire.Read(Frame("{}", 50)));
    }

    [Theory]
    [InlineData("{}", null)]
    [InlineData("nope", null)]
    [InlineData("null", null)]
    [InlineData("""{"type":"hello"}""", null)]
    [InlineData("""{"type":"icon","key":"k"}""", null)]
    [InlineData("""{"type":"windows"}""", null)]
    [InlineData("""{"type":"windows","windows":[null]}""", null)]
    [InlineData("""{"type":"windows","windows":[{"id":1}]}""", null)]
    [InlineData("{}", -1)]
    [InlineData("{}", int.MaxValue)]
    public void RejectsInvalidMessages(string json, int? length) =>
        Assert.Throws<ProtocolException>(() => Wire.Read(Frame(json, length)));

    [Fact]
    public void WritesFramedReplies()
    {
        var output = new MemoryStream();
        Wire.Write(output, Wire.Error("x"));
        var bytes = output.ToArray();
        Assert.Equal(bytes.Length - 4, BinaryPrimitives.ReadInt32LittleEndian(bytes));
        Assert.Equal("x", JsonDocument.Parse(bytes.AsMemory(4)).RootElement.GetProperty("code").GetString());
    }
}
