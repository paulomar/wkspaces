namespace OpenWorkspaces.Companion;

/// <summary>What the rest of the program does with accepted messages.</summary>
internal interface ISessionTarget
{
    void OnIcon(string key, byte[] png);
    void OnWindows(SnapshotWindow[] windows);
}

/// <summary>One connection with the extension: nothing is labeled before a compatible hello.</summary>
internal sealed class Session(string version, Action<byte[]> reply, ISessionTarget target)
{
    public const int Protocol = 1;
    private bool? compatible;

    /// <summary>Extension and app understand each other.</summary>
    public bool IsConnected => compatible == true;
    /// <summary>Windows with a workspace in the last update.</summary>
    public int NamedWindows { get; private set; }

    public void Handle(Incoming message)
    {
        if (message.Type == "hello")
        {
            compatible = message.Protocol == Protocol;
            reply(Wire.Hello(version));
            return;
        }
        if (compatible is null) throw new ProtocolException("hello-expected");
        if (compatible == false) return;
        if (message.Type == "icon")
        {
            var png = new byte[Wire.MaxIconBytes];
            if (!Convert.TryFromBase64String(message.Png!, png, out var length) || !IsPng(png.AsSpan(0, length)))
                throw new ProtocolException("invalid-icon");
            target.OnIcon(message.Key!, png[..length]);
        }
        else if (message.Type == "windows")
        {
            NamedWindows = message.Windows!.Count(w => w.Name is not null);
            target.OnWindows(message.Windows!);
        }
    }

    private static bool IsPng(ReadOnlySpan<byte> data) =>
        data.StartsWith((ReadOnlySpan<byte>)[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
}
