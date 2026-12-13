using Microsoft.Win32;

namespace OpenWorkspaces.Companion;

/// <summary>What the user chose for the whole app, in all browsers.</summary>
internal enum Mode
{
    On,
    /// <summary>Windows look as without the app; its processes keep running.</summary>
    Off,
    /// <summary>No process stays running until the user opens the app again.</summary>
    Quit,
}

/// <summary>Keeps the choice in the registry, where every copy reads it. Survives restarts.</summary>
internal sealed class ModeStore(RegistryKey root)
{
    public const string KeyName = @"Software\OpenWorkspaces Companion";
    private const string ValueName = "Mode";

    public static ModeStore ForUser { get; } = new(Registry.CurrentUser);

    public Mode Current
    {
        get
        {
            using var key = root.OpenSubKey(KeyName);
            return (key?.GetValue(ValueName) as string) switch { "off" => Mode.Off, "quit" => Mode.Quit, _ => Mode.On };
        }
        set
        {
            if (value == Mode.On) { Clear(); return; }
            using var key = root.CreateSubKey(KeyName);
            key.SetValue(ValueName, value.Wire());
        }
    }

    /// <summary>The user opened the app: that ends Quit, but not Off.</summary>
    public void Reopen()
    {
        if (Current == Mode.Quit) Clear();
    }

    public void Clear() => root.DeleteSubKeyTree(KeyName, throwOnMissingSubKey: false);
}

internal static class Modes
{
    /// <summary>Name in the registry and in messages to the extension.</summary>
    public static string Wire(this Mode mode) => mode switch { Mode.Off => "off", Mode.Quit => "quit", _ => "on" };
}
