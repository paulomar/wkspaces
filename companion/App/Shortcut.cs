using System.Runtime.InteropServices;

namespace OpenWorkspaces.Companion;

/// <summary>
/// Creates a .lnk file through the Windows shell. The interfaces are called by the position of their
/// methods, because ahead-of-time compilation has no automatic COM support.
/// </summary>
internal static unsafe class Shortcut
{
    private static readonly Guid ShellLink = new("00021401-0000-0000-C000-000000000046");
    private static readonly Guid IShellLinkW = new("000214F9-0000-0000-C000-000000000046");
    private static readonly Guid IPersistFile = new("0000010B-0000-0000-C000-000000000046");
    private const int SetDescription = 7, SetPath = 20, Save = 6;

    [DllImport("ole32.dll")] private static extern int CoInitializeEx(nint reserved, uint apartment);
    [DllImport("ole32.dll")] private static extern int CoCreateInstance(in Guid type, nint outer, uint context, in Guid iid, out nint instance);

    public static void Create(string file, string target, string description)
    {
        _ = CoInitializeEx(0, 2); // Harmless when this thread is already initialized.
        Marshal.ThrowExceptionForHR(CoCreateInstance(ShellLink, 0, 1, IShellLinkW, out var link));
        try
        {
            CallWithText(link, SetDescription, description);
            CallWithText(link, SetPath, target);
            Marshal.ThrowExceptionForHR(Marshal.QueryInterface(link, in IPersistFile, out var persist));
            try
            {
                fixed (char* path = file)
                    Marshal.ThrowExceptionForHR(((delegate* unmanaged<nint, char*, int, int>)Method(persist, Save))(persist, path, 1));
            }
            finally { Marshal.Release(persist); }
        }
        finally { Marshal.Release(link); }
    }

    private static void CallWithText(nint instance, int method, string text)
    {
        fixed (char* value = text)
            Marshal.ThrowExceptionForHR(((delegate* unmanaged<nint, char*, int>)Method(instance, method))(instance, value));
    }

    private static nint Method(nint instance, int index) => (*(nint**)instance)[index];
}
