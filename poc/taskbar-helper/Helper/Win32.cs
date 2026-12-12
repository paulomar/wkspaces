using System.Runtime.InteropServices;
using System.Text;

namespace TaskbarPoc;

internal static class Win32
{
    public const uint WM_SETTEXT = 0x000C, WM_GETICON = 0x007F, WM_SETICON = 0x0080;
    public const uint EVENT_SYSTEM_FOREGROUND = 0x0003, EVENT_OBJECT_NAMECHANGE = 0x800C;
    private const uint SMTO_ABORTIFHUNG = 2;
    private const int GWL_EXSTYLE = -20, WS_EX_TOOLWINDOW = 0x80, GW_OWNER = 4;

    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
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
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowTextW(nint hwnd, StringBuilder text, int max);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetClassNameW(nint hwnd, StringBuilder text, int max);
    [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "SendMessageTimeoutW")]
    private static extern nint SendText(nint hwnd, uint msg, nint w, string l, uint flags, uint timeout, out nint result);
    [DllImport("user32.dll", EntryPoint = "SendMessageTimeoutW")]
    private static extern nint SendPtr(nint hwnd, uint msg, nint w, nint l, uint flags, uint timeout, out nint result);
    [DllImport("user32.dll")]
    public static extern nint SetWinEventHook(uint min, uint max, nint module, WinEventProc callback, uint pid, uint thread, uint flags);
    [DllImport("user32.dll")] public static extern bool UnhookWinEvent(nint hook);
    [DllImport("ntdll.dll")]
    private static extern int NtQueryInformationProcess(nint process, int info, ref PROCESS_BASIC_INFORMATION data, int size, out int length);

    public static string Title(nint hwnd)
    {
        var sb = new StringBuilder(4096);
        GetWindowTextW(hwnd, sb, sb.Capacity);
        return sb.ToString();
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
        EnumWindows((hwnd, _) =>
        {
            GetWindowThreadProcessId(hwnd, out var owner);
            if (owner != pid || !IsWindowVisible(hwnd) || GetWindow(hwnd, GW_OWNER) != 0) return true;
            if ((GetWindowLongPtr(hwnd, GWL_EXSTYLE) & WS_EX_TOOLWINDOW) != 0) return true;
            var name = new StringBuilder(64);
            GetClassNameW(hwnd, name, name.Capacity);
            if (name.ToString() == "Chrome_WidgetWin_1" && Title(hwnd) != "") found.Add(hwnd);
            return true;
        }, 0);
        return found;
    }

    public static int ParentOf(System.Diagnostics.Process process)
    {
        var data = new PROCESS_BASIC_INFORMATION();
        return NtQueryInformationProcess(process.Handle, 0, ref data, Marshal.SizeOf(data), out _) == 0 ? (int)data.ParentPid : 0;
    }
}
