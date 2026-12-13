// Test tool, not shipped: samples the titles and icons of all windows of one browser process every
// 10 ms and prints each change as a JSON line. Shares no code with the companion on purpose.
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;

var pid = uint.Parse(args[0]);
var last = new Dictionary<nint, string>();
timeBeginPeriod(1);
var stop = false;
new Thread(() => { Console.In.ReadToEnd(); stop = true; }) { IsBackground = true }.Start();
while (!stop)
{
    EnumWindows((hwnd, _) =>
    {
        GetWindowThreadProcessId(hwnd, out var owner);
        if (owner != pid || !IsWindowVisible(hwnd)) return true;
        var sb = new StringBuilder(4096);
        GetClassNameW(hwnd, sb, 256);
        if (sb.ToString() != "Chrome_WidgetWin_1") return true;
        GetWindowTextW(hwnd, sb, sb.Capacity);
        var title = sb.ToString();
        if (title == "" || GetWindow(hwnd, 4) != 0) return true;
        SendMessageTimeoutW(hwnd, 0x7F, 1, 0, 2, 100, out var icon);
        var state = $"{title}\0{icon != 0}";
        if (last.TryGetValue(hwnd, out var old) && old == state) return true;
        last[hwnd] = state;
        GetWindowRect(hwnd, out var r);
        Console.WriteLine(JsonSerializer.Serialize(new
        {
            t = DateTime.UtcNow.Subtract(DateTime.UnixEpoch).TotalMilliseconds,
            hwnd = (long)hwnd, title, icon = (long)icon, rect = new[] { r.L, r.T, r.R - r.L, r.B - r.T },
        }));
        return true;
    }, 0);
    Thread.Sleep(10);
}

[DllImport("winmm.dll")] static extern uint timeBeginPeriod(uint ms);
[DllImport("user32.dll")] static extern bool EnumWindows(EnumProc callback, nint param);
[DllImport("user32.dll")] static extern bool IsWindowVisible(nint hwnd);
[DllImport("user32.dll")] static extern nint GetWindow(nint hwnd, int command);
[DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(nint hwnd, out uint pid);
[DllImport("user32.dll")] static extern bool GetWindowRect(nint hwnd, out RECT rect);
[DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextW(nint hwnd, StringBuilder text, int max);
[DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassNameW(nint hwnd, StringBuilder text, int max);
[DllImport("user32.dll")] static extern nint SendMessageTimeoutW(nint hwnd, uint msg, nint w, nint l, uint flags, uint timeout, out nint result);

delegate bool EnumProc(nint hwnd, nint param);
struct RECT { public int L, T, R, B; }
