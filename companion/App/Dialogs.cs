using System.Diagnostics;
using System.Runtime.InteropServices;

namespace OpenWorkspaces.Companion;

/// <summary>Text that changes while a dialog is open.</summary>
internal sealed record DialogText(string Instruction, string Content);

/// <summary>A page of the Windows task dialog. Links use &lt;a href="https://..."&gt;.</summary>
internal sealed record DialogPage(DialogText Text, (int Id, string Label)[] Buttons)
{
    /// <summary>Large buttons; a second line in the label explains the choice.</summary>
    public bool CommandLinks { get; init; }
    public bool HasCancel { get; init; }
    public bool HasClose { get; init; }
    public bool IsError { get; init; }
    public string? Details { get; init; }
    public string? ShowDetails { get; init; }
    public string? HideDetails { get; init; }
    public string? Footer { get; init; }
    /// <summary>Called about five times a second while the dialog is open.</summary>
    public Func<DialogText>? Current { get; init; }
}

/// <summary>Windows' own dialog for setup and status (TaskDialogIndirect).</summary>
internal static class Dialogs
{
    private const int EnableLinks = 0x1, UseIconHandle = 0x2, AllowCancel = 0x8, UseCommandLinks = 0x10, CallbackTimer = 0x800;
    private const int CancelButton = 0x8, CloseButton = 0x20;
    private const uint Created = 0, LinkClicked = 3, Timer = 4;
    private const uint SetElementText = 0x0400 + 108;
    private const int ContentElement = 0, InstructionElement = 3;
    private const int ErrorIcon = 0xFFFE;
    private const int CloseId = 8;
    private const int WidthInDialogUnits = 270;

    [StructLayout(LayoutKind.Sequential, Pack = 1)]
    private struct Config
    {
        public int Size;
        public nint Parent, Instance;
        public int Flags, CommonButtons;
        public nint WindowTitle, MainIcon, Instruction, Content;
        public int ButtonCount;
        public nint Buttons;
        public int DefaultButton, RadioCount;
        public nint Radios;
        public int DefaultRadio;
        public nint Verification, Details, HideDetails, ShowDetails, FooterIcon, Footer, Callback, CallbackData;
        public int Width;
    }

    [StructLayout(LayoutKind.Sequential, Pack = 1)]
    private struct Button { public int Id; public nint Label; }

    private delegate int Callback(nint window, uint notification, nint w, nint l, nint data);

    [DllImport("comctl32.dll")] private static extern int TaskDialogIndirect(ref Config config, out int button, nint radio, nint verification);
    [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "SendMessageW")]
    private static extern nint SendText(nint window, uint message, nint w, string text);

    /// <summary>Window of the dialog that is open in this process, or 0.</summary>
    public static nint Open { get; private set; }

    /// <summary>Returns the id of the chosen button.</summary>
    public static int Show(DialogPage page)
    {
        var memory = new List<nint>();
        nint Text(string? value)
        {
            if (value is null) return 0;
            memory.Add(Marshal.StringToHGlobalUni(value));
            return memory[^1];
        }

        var size = Marshal.SizeOf<Button>();
        var buttons = Marshal.AllocHGlobal(size * Math.Max(1, page.Buttons.Length));
        memory.Add(buttons);
        for (var i = 0; i < page.Buttons.Length; i++)
            Marshal.StructureToPtr(new Button { Id = page.Buttons[i].Id, Label = Text(page.Buttons[i].Label) }, buttons + i * size, false);

        var shown = page.Text;
        Callback callback = (window, notification, _, l, _) =>
        {
            if (notification == Created)
            {
                Open = window;
                Win32.SetForegroundWindow(window);
            }
            else if (notification == LinkClicked) OpenLink(Marshal.PtrToStringUni(l));
            else if (notification == Timer && page.Current is { } current && current() is var next && next != shown)
            {
                if (next.Instruction != shown.Instruction) SendText(window, SetElementText, InstructionElement, next.Instruction);
                if (next.Content != shown.Content) SendText(window, SetElementText, ContentElement, next.Content);
                shown = next;
            }
            return 0;
        };
        var icon = page.IsError ? 0 : Icons.Load(Icons.Connected, Win32.GetSystemMetrics(Win32.SM_CXICON));
        var config = new Config
        {
            Size = Marshal.SizeOf<Config>(),
            Flags = EnableLinks | AllowCancel | (icon != 0 ? UseIconHandle : 0)
                | (page.CommandLinks ? UseCommandLinks : 0) | (page.Current is null ? 0 : CallbackTimer),
            CommonButtons = (page.HasCancel ? CancelButton : 0) | (page.HasClose ? CloseButton : 0),
            WindowTitle = Text(Texts.Title),
            MainIcon = icon != 0 ? icon : ErrorIcon,
            Instruction = Text(page.Text.Instruction),
            Content = Text(page.Text.Content),
            ButtonCount = page.Buttons.Length,
            Buttons = buttons,
            Details = Text(page.Details),
            ShowDetails = Text(page.ShowDetails),
            HideDetails = Text(page.HideDetails),
            Footer = Text(page.Footer),
            // Enter must not press one of the page's own buttons by accident.
            DefaultButton = page.HasClose ? CloseId : 0,
            Callback = Marshal.GetFunctionPointerForDelegate(callback),
            Width = WidthInDialogUnits,
        };
        try
        {
            Marshal.ThrowExceptionForHR(TaskDialogIndirect(ref config, out var chosen, 0, 0));
            return chosen;
        }
        finally
        {
            Open = 0;
            GC.KeepAlive(callback);
            foreach (var block in memory) Marshal.FreeHGlobal(block);
            if (icon != 0) Win32.DestroyIcon(icon);
        }
    }

    private static void OpenLink(string? address)
    {
        if (address?.StartsWith("https://", StringComparison.Ordinal) == true)
            Process.Start(new ProcessStartInfo(address) { UseShellExecute = true })?.Dispose();
    }
}
