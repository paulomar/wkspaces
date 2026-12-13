using System.Buffers.Binary;

namespace OpenWorkspaces.Companion;

/// <summary>The app's icons, stored as .ico files with one PNG for each size.</summary>
internal static class Icons
{
    public const string Connected = "app.ico", Idle = "idle.ico";

    /// <summary>Returns 0 when the icon cannot be created. The caller destroys it.</summary>
    public static nint Load(string name, int size)
    {
        var png = Pick(Read(name), size);
        return Win32.CreateIconFromResourceEx(png, (uint)png.Length, true, 0x00030000, size, size, 0);
    }

    public static byte[] Read(string name)
    {
        using var stream = typeof(Icons).Assembly.GetManifestResourceStream(name)!;
        var bytes = new byte[stream.Length];
        stream.ReadExactly(bytes);
        return bytes;
    }

    /// <summary>The smallest picture that is not smaller than the wanted size, or the largest.</summary>
    public static byte[] Pick(ReadOnlySpan<byte> ico, int size)
    {
        var count = BinaryPrimitives.ReadUInt16LittleEndian(ico[4..]);
        (int Width, int Length, int Offset) best = default;
        for (var i = 0; i < count; i++)
        {
            var entry = ico.Slice(6 + i * 16, 16);
            var width = entry[0] == 0 ? 256 : entry[0];
            if (best.Length == 0 || (best.Width < size ? width > best.Width : width >= size && width < best.Width))
                best = (width, BinaryPrimitives.ReadInt32LittleEndian(entry[8..]), BinaryPrimitives.ReadInt32LittleEndian(entry[12..]));
        }
        return ico.Slice(best.Offset, best.Length).ToArray();
    }
}
