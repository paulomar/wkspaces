using System.Buffers.Binary;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace OpenWorkspaces.Companion;

internal sealed record Bounds(int Left, int Top, int Width, int Height);

/// <summary>
/// A browser window as the extension sees it. Name and IconKey are null without a workspace. Recent is the
/// place in the order of last use (0: used last), or null when the extension does not know it.
/// </summary>
internal sealed record SnapshotWindow(
    int Id, string Title, Bounds Bounds, string State, bool Focused, string? Name, string? IconKey, int? Recent = null);

/// <summary>Message from the extension; which fields are set depends on Type.</summary>
internal sealed record Incoming(string? Type, int? Protocol, string? Key, string? Png, SnapshotWindow[]? Windows);

internal sealed record HelloReply(string Type, int[] Protocols, string Version);
internal sealed record ErrorReply(string Type, string Code);
internal sealed record SimpleReply(string Type);
internal sealed record ModeReply(string Type, string Mode);

[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase)]
[JsonSerializable(typeof(Incoming))]
[JsonSerializable(typeof(HelloReply))]
[JsonSerializable(typeof(ErrorReply))]
[JsonSerializable(typeof(SimpleReply))]
[JsonSerializable(typeof(ModeReply))]
[JsonSerializable(typeof(HostManifest))]
internal sealed partial class Json : JsonSerializerContext;

/// <summary>Invalid input: the connection ends. The message never contains titles or names.</summary>
internal sealed class ProtocolException(string code) : Exception(code)
{
    public string Code { get; } = code;
}

/// <summary>Native Messaging framing (32-bit little-endian length, then UTF-8 JSON) and validation.</summary>
internal static class Wire
{
    public const int MaxMessageBytes = 2 * 1024 * 1024;
    public const int MaxWindows = 1000;
    public const int MaxNameLength = 1000;
    public const int MaxIconBytes = 64 * 1024;

    /// <summary>Returns null when the input closes.</summary>
    public static Incoming? Read(Stream input)
    {
        var header = new byte[4];
        if (input.ReadAtLeast(header, 4, throwOnEndOfStream: false) < 4) return null;
        var length = BinaryPrimitives.ReadInt32LittleEndian(header);
        if (length is <= 0 or > MaxMessageBytes) throw new ProtocolException("invalid-length");
        var body = new byte[length];
        if (input.ReadAtLeast(body, length, throwOnEndOfStream: false) < length) return null;
        Incoming? message;
        try { message = JsonSerializer.Deserialize(body, Json.Default.Incoming); }
        catch (JsonException) { throw new ProtocolException("invalid-json"); }
        if (!IsValid(message)) throw new ProtocolException("invalid-message");
        return message;
    }

    private static bool IsValid(Incoming? message) => message?.Type switch
    {
        "hello" => message.Protocol is not null,
        "icon" => !string.IsNullOrEmpty(message.Key) && message.Key.Length <= MaxNameLength
            && message.Png is { Length: > 0 and <= MaxIconBytes * 4 / 3 + 4 },
        "windows" => message.Windows is { Length: <= MaxWindows } windows && windows.All(w =>
            w is { Title: not null, Bounds: not null, State: not null }
            && (w.Name is null || (w.Name.Length is > 0 and <= MaxNameLength))),
        // A later version may add messages that older companions can ignore.
        not null => true,
        null => false,
    };

    public static void Write(Stream output, byte[] json)
    {
        var header = new byte[4];
        BinaryPrimitives.WriteInt32LittleEndian(header, json.Length);
        output.Write(header);
        output.Write(json);
        output.Flush();
    }

    public static byte[] Hello(string version) => JsonSerializer.SerializeToUtf8Bytes(
        new HelloReply("hello", [Session.Protocol], version), Json.Default.HelloReply);

    /// <summary>Asks the extension to show its settings page.</summary>
    public static byte[] OpenSettings() =>
        JsonSerializer.SerializeToUtf8Bytes(new SimpleReply("open-settings"), Json.Default.SimpleReply);

    /// <summary>Tells the extension that the user turned the app off or on, or quit it.</summary>
    public static byte[] ModeChanged(Mode mode) =>
        JsonSerializer.SerializeToUtf8Bytes(new ModeReply("mode", mode.Wire()), Json.Default.ModeReply);

    public static byte[] Error(string code) =>
        JsonSerializer.SerializeToUtf8Bytes(new ErrorReply("error", code), Json.Default.ErrorReply);
}
