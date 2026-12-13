using System.Diagnostics;
using System.Runtime.InteropServices;

namespace OpenWorkspaces.Companion;

internal static class Win32
{
    public const uint WM_SETTEXT = 0x000C, WM_QUIT = 0x0012, WM_GETICON = 0x007F, WM_SETICON = 0x0080, WM_TIMER = 0x0113, WM_APP = 0x8000;
    public const uint EVENT_SYSTEM_FOREGROUND = 0x0003, EVENT_OBJECT_NAMECHANGE = 0x800C;
    public const uint WM_CLOSE = 0x0010, WM_COPYDATA = 0x004A, WM_CONTEXTMENU = 0x007B;
    public const uint NIN_SELECT = 0x0400, NIN_KEYSELECT = 0x0401;
    public const uint NIM_ADD = 0, NIM_MODIFY = 1, NIM_DELETE = 2, NIM_SETVERSION = 4;
    public const uint NIF_MESSAGE = 1, NIF_ICON = 2, NIF_TIP = 4, NIF_INFO = 0x10, NIF_SHOWTIP = 0x80;
    public const uint MF_GRAYED = 1, MF_SEPARATOR = 0x800, TPM_RIGHTBUTTON = 2, TPM_RETURNCMD = 0x100;
    public const int SM_CXICON = 11, SM_CXSMICON = 49;
    private const uint SMTO_ABORTIFHUNG = 2;
    private const int GWL_EXSTYLE = -20, WS_EX_TOOLWINDOW = 0x80, GW_OWNER = 4;

    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
    [StructLayout(LayoutKind.Sequential)] public struct MSG { public nint Hwnd; public uint Message; public nint W, L; public uint Time; public int X, Y; }
    [StructLayout(LayoutKind.Sequential)]
    private struct PROCESS_BASIC_INFORMATION { public nint ExitStatus, Peb, Affinity, Priority, Pid, ParentPid; }

    [StructLayout(LayoutKind.Sequential)] public struct COPYDATASTRUCT { public nint Type; public int Length; public nint Data; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct WNDCLASSEX
    {
        public int Size, Style;
        public nint Procedure;
        public int ClassExtra, WindowExtra;
        public nint Instance, Icon, Cursor, Background;
        public string? MenuName;
        public string ClassName;
        public nint SmallIcon;
    }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct NOTIFYICONDATA
    {
        public int Size;
        public nint Window;
        public uint Id, Flags, Message;
        public nint Icon;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string Tip;
        public uint State, StateMask;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)] public string Info;
        public uint Version;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 64)] public string InfoTitle;
        public uint InfoFlags;
        public Guid Item;
        public nint BalloonIcon;
    }

    public delegate nint WindowProc(nint hwnd, uint message, nint w, nint l);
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
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern ushort RegisterClassExW(ref WNDCLASSEX type);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern nint CreateWindowExW(uint exStyle, string type, string title, uint style, int x, int y, int width, int height, nint parent, nint menu, nint instance, nint param);
    [DllImport("user32.dll")] public static extern nint DefWindowProcW(nint hwnd, uint message, nint w, nint l);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern nint FindWindowW(string type, string? title);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern uint RegisterWindowMessageW(string name);
    [DllImport("user32.dll")] public static extern bool PostMessageW(nint hwnd, uint message, nint w, nint l);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(nint hwnd);
    [DllImport("user32.dll")] public static extern bool AllowSetForegroundWindow(uint pid);
    [DllImport("user32.dll")] public static extern nint CreatePopupMenu();
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern bool AppendMenuW(nint menu, uint flags, nint id, string? text);
    [DllImport("user32.dll")] public static extern int TrackPopupMenu(nint menu, uint flags, int x, int y, int reserved, nint hwnd, nint rect);
    [DllImport("user32.dll")] public static extern bool DestroyMenu(nint menu);
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)] public static extern bool Shell_NotifyIconW(uint message, ref NOTIFYICONDATA data);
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

    /// <summary>Copies a small value to a window of another process.</summary>
    public static unsafe void SendData<T>(nint hwnd, T value) where T : unmanaged
    {
        var header = new COPYDATASTRUCT { Type = 1, Length = sizeof(T), Data = (nint)(&value) };
        Send(hwnd, WM_COPYDATA, 0, (nint)(&header));
    }

    /// <summary>Visible top-level browser windows of a process, front to back.</summary>
    public static List<nint> BrowserWindows(uint pid) =>
        BrowserWindows().Where(w => w.Pid == pid).Select(w => w.Window).ToList();

    public static HashSet<int> ProcessesWithBrowserWindows() => BrowserWindows().Select(w => (int)w.Pid).ToHashSet();

    /// <summary>Visible top-level windows of all browsers (no tool, owned or untitled windows).</summary>
    private static List<(nint Window, uint Pid)> BrowserWindows()
    {
        var found = new List<(nint, uint)>();
        var name = new char[64];
        EnumWindows((hwnd, _) =>
        {
            GetWindowThreadProcessId(hwnd, out var owner);
            if (!IsWindowVisible(hwnd) || GetWindow(hwnd, GW_OWNER) != 0) return true;
            if ((GetWindowLongPtr(hwnd, GWL_EXSTYLE) & WS_EX_TOOLWINDOW) != 0) return true;
            if (new string(name, 0, GetClassNameW(hwnd, name, name.Length)) == "Chrome_WidgetWin_1" && Title(hwnd) != "") found.Add((hwnd, owner));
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
        var size = Win32.GetSystemMetrics(kind == 0 ? Win32.SM_CXSMICON : Win32.SM_CXICON);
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
