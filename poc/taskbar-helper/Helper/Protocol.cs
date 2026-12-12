using System.Buffers.Binary;
using System.Text.Json;

namespace TaskbarPoc;

public record Bounds(int Left, int Top, int Width, int Height);
public record Workspace(string Name, string Color, string? Letter);
public record SnapshotWindow(int Id, bool Focused, string State, Bounds Bounds, string Title, Workspace? Workspace);
public record Snapshot(SnapshotWindow[] Windows);

/// <summary>Native Messaging framing: 32-bit little-endian length followed by UTF-8 JSON.</summary>
public static class Protocol
{
    public const int MaxMessageBytes = 4 * 1024 * 1024;
    private static readonly JsonSerializerOptions Options = new() { PropertyNameCaseInsensitive = true };

    /// <summary>Returns null when the input closes; throws InvalidDataException on invalid input.</summary>
    public static Snapshot? Read(Stream input)
    {
        var header = new byte[4];
        if (input.ReadAtLeast(header, 4, throwOnEndOfStream: false) < 4) return null;
        var length = BinaryPrimitives.ReadInt32LittleEndian(header);
        if (length is <= 0 or > MaxMessageBytes) throw new InvalidDataException($"Invalid length {length}");
        var body = new byte[length];
        if (input.ReadAtLeast(body, length, throwOnEndOfStream: false) < length) return null;
        Snapshot? snapshot;
        try { snapshot = JsonSerializer.Deserialize<Snapshot>(body, Options); }
        catch (JsonException e) { throw new InvalidDataException("Invalid JSON", e); }
        if (snapshot?.Windows is null || snapshot.Windows.Any(w => w?.Bounds is null || w.Title is null || w.State is null
            || (w.Workspace is not null && (w.Workspace.Name is null || w.Workspace.Color is null))))
            throw new InvalidDataException("Invalid snapshot");
        return snapshot;
    }
}
