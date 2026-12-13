using System.Diagnostics;
using System.Runtime.InteropServices;

namespace OpenWorkspaces.Companion;

internal static class Win32
{
    public const uint WM_SETTEXT = 0x000C, WM_QUIT = 0x0012, WM_GETICON = 0x007F, WM_SETICON = 0x0080, WM_TIMER = 0x0113, WM_APP = 0x8000;
    public const uint EVENT_SYSTEM_FOREGROUND = 0x0003, EVENT_OBJECT_NAMECHANGE = 0x800C;
    public const uint MB_OK = 0, MB_YESNO = 4, MB_ICONERROR = 0x10, MB_ICONQUESTION = 0x20, MB_ICONINFORMATION = 0x40, MB_SETFOREGROUND = 0x10000;
    public const int IDYES = 6;
    private const uint SMTO_ABORTIFHUNG = 2;
    private const int GWL_EXSTYLE = -20, WS_EX_TOOLWINDOW = 0x80, GW_OWNER = 4;

    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
    [StructLayout(LayoutKind.Sequential)] public struct MSG { public nint Hwnd; public uint Message; public nint W, L; public uint Time; public int X, Y; }
    [StructLayout(LayoutKind.Sequential)]
    private struct PROCESS_BASIC_INFORMATION { public nint ExitStatus, Peb, Affinity, Priority, Pid, ParentPid; }

    public delegate bool EnumProc(nint hwnd, nint param);
    public delegate void WinEventProc(nint hook, uint ev, nint hwnd, int idObject, int idChild, uint thread, uint time);

    [DllImport("user32.dll")] private static extern bool EnumWindows(EnumProc callback, nint param);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(nint hwnd);
    [DllImport("user32.dll")] public static extern bool IsWindow(nint hwnd);
    [DllImport("user32.dll")] public static extern bool IsIconic(nint hwnd);
    [DllImport("user32.dll")] public static extern nint GetForegroundWindow();
    [DllImport("user32.dll")] private static extern nint GetWindow(nint hwnd, int command);
    [DllImport("user32.dll")] public static extern uint GetDpiForWindow(nint hwnd);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(nint hwnd, out RECT rect);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(nint hwnd, out uint pid);
    [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")] private static extern nint GetWindowLongPtr(nint hwnd, int index);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowTextW(nint hwnd, [Out] char[] text, int max);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetClassNameW(nint hwnd, [Out] char[] text, int max);
    [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "SendMessageTimeoutW")]
    private static extern nint SendText(nint hwnd, uint msg, nint w, string l, uint flags, uint timeout, out nint result);
    [DllImport("user32.dll", EntryPoint = "SendMessageTimeoutW")]
    private static extern nint SendPtr(nint hwnd, uint msg, nint w, nint l, uint flags, uint timeout, out nint result);
    [DllImport("user32.dll")]
    public static extern nint SetWinEventHook(uint min, uint max, nint module, WinEventProc callback, uint pid, uint thread, uint flags);
    [DllImport("user32.dll")] public static extern bool UnhookWinEvent(nint hook);
    [DllImport("user32.dll")]
    public static extern nint CreateIconFromResourceEx(byte[] data, uint size, bool icon, uint version, int width, int height, uint flags);
    [DllImport("user32.dll")] public static extern bool DestroyIcon(nint icon);
    [DllImport("user32.dll")] public static extern int GetSystemMetrics(int index);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern bool SetPropW(nint hwnd, string name, nint value);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern nint GetPropW(nint hwnd, string name);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern nint RemovePropW(nint hwnd, string name);
    [DllImport("user32.dll")] public static extern int GetMessageW(out MSG message, nint hwnd, uint min, uint max);
    [DllImport("user32.dll")] public static extern bool PeekMessageW(out MSG message, nint hwnd, uint min, uint max, uint remove);
    [DllImport("user32.dll")] public static extern nint DispatchMessageW(ref MSG message);
    [DllImport("user32.dll")] public static extern bool PostThreadMessageW(uint thread, uint message, nint w, nint l);
    [DllImport("user32.dll")] public static extern nuint SetTimer(nint hwnd, nuint id, uint milliseconds, nint callback);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int MessageBoxW(nint hwnd, string text, string caption, uint type);
    [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
    [DllImport("kernel32.dll")] public static extern ushort GetUserDefaultUILanguage();
    [DllImport("ntdll.dll")]
    private static extern int NtQueryInformationProcess(nint process, int info, ref PROCESS_BASIC_INFORMATION data, int size, out int length);

    public static string Title(nint hwnd)
    {
        var text = new char[4096];
        return new string(text, 0, GetWindowTextW(hwnd, text, text.Length));
    }

    public static void SetTitle(nint hwnd, string title) => SendText(hwnd, WM_SETTEXT, 0, title, SMTO_ABORTIFHUNG, 500, out _);

    public static nint Send(nint hwnd, uint msg, nint w, nint l)
    {
        SendPtr(hwnd, msg, w, l, SMTO_ABORTIFHUNG, 500, out var result);
        return result;
    }

    /// <summary>Visible top-level browser windows of a process (no tool, owned or untitled windows).</summary>
    public static List<nint> BrowserWindows(uint pid)
    {
        var found = new List<nint>();
        var name = new char[64];
        EnumWindows((hwnd, _) =>
        {
            GetWindowThreadProcessId(hwnd, out var owner);
            if (owner != pid || !IsWindowVisible(hwnd) || GetWindow(hwnd, GW_OWNER) != 0) return true;
            if ((GetWindowLongPtr(hwnd, GWL_EXSTYLE) & WS_EX_TOOLWINDOW) != 0) return true;
            if (new string(name, 0, GetClassNameW(hwnd, name, name.Length)) == "Chrome_WidgetWin_1" && Title(hwnd) != "") found.Add(hwnd);
            return true;
        }, 0);
        return found;
    }

    public static int ParentOf(Process process)
    {
        var data = new PROCESS_BASIC_INFORMATION();
        return NtQueryInformationProcess(process.Handle, 0, ref data, Marshal.SizeOf<PROCESS_BASIC_INFORMATION>(), out _) == 0 ? (int)data.ParentPid : 0;
    }
}

/// <summary>The windows of the browser process that started this copy.</summary>
internal sealed class WindowSystem(uint browserPid) : IWindowSystem
{
    private const string ClaimProperty = "OpenWorkspaces.Companion";
    private const int SM_CXICON = 11, SM_CXSMICON = 49;
    private readonly nint self = Environment.ProcessId;

    public long Now => Environment.TickCount64;
    public nint Foreground => Win32.GetForegroundWindow();
    public IReadOnlyList<nint> BrowserWindows() => Win32.BrowserWindows(browserPid);
    public bool Exists(nint window) => Win32.IsWindow(window);
    public string Title(nint window) => Win32.Title(window);
    public void SetTitle(nint window, string title) => Win32.SetTitle(window, title);

    public (Bounds Pixels, double Scale, bool Minimized) Placement(nint window)
    {
        Win32.GetWindowRect(window, out var r);
        return (new(r.Left, r.Top, r.Right - r.Left, r.Bottom - r.Top), Win32.GetDpiForWindow(window) / 96.0, Win32.IsIconic(window));
    }

    public nint SetIcon(nint window, int kind, nint icon) => Win32.Send(window, Win32.WM_SETICON, kind, icon);
    public nint GetIcon(nint window, int kind) => Win32.Send(window, Win32.WM_GETICON, kind, 0);

    public nint CreateIcon(byte[] png, int kind)
    {
        var size = Win32.GetSystemMetrics(kind == 0 ? SM_CXSMICON : SM_CXICON);
        return Win32.CreateIconFromResourceEx(png, (uint)png.Length, true, 0x00030000, size, size, 0);
    }

    public void DestroyIcon(nint icon) => Win32.DestroyIcon(icon);

    public bool Claim(nint window) => !ClaimedByOther(window) && Win32.SetPropW(window, ClaimProperty, self);
    public void Release(nint window) => Win32.RemovePropW(window, ClaimProperty);

    public bool ClaimedByOther(nint window)
    {
        var owner = Win32.GetPropW(window, ClaimProperty);
        if (owner == 0 || owner == self) return false;
        // A copy that was killed leaves its mark behind: it only counts while that copy runs.
        try
        {
            using var process = Process.GetProcessById((int)owner);
            using var current = Process.GetCurrentProcess();
            return process.ProcessName.Equals(current.ProcessName, StringComparison.OrdinalIgnoreCase);
        }
        catch (Exception e) when (e is ArgumentException or InvalidOperationException) { return false; }
    }
}
