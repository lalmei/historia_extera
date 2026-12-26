using System.Diagnostics;
using System.Runtime.InteropServices;

namespace HistoryEngine.Windows;

/// <summary>
/// Ties the engine's life to the window's. Windows ends every process of the job when the last
/// handle to it closes, which happens even when this program is killed.
/// </summary>
internal sealed class ChildJob : IDisposable
{
    private const int ExtendedLimits = 9;
    private const uint KillOnClose = 0x2000;

    private readonly nint _job = CreateJobObjectW(0, null);

    public ChildJob()
    {
        var limits = new ExtendedLimitInformation { Flags = KillOnClose };
        if (_job != 0) SetInformationJobObject(_job, ExtendedLimits, ref limits, (uint)Marshal.SizeOf<ExtendedLimitInformation>());
    }

    public void Adopt(Process child)
    {
        // Refused only for a process that has already ended, which needs no ending.
        if (_job != 0) AssignProcessToJobObject(_job, child.Handle);
    }

    public void Dispose()
    {
        if (_job != 0) CloseHandle(_job);
    }

    // JOBOBJECT_EXTENDED_LIMIT_INFORMATION, with the fields this does not set left as padding.
    [StructLayout(LayoutKind.Sequential)]
    private struct ExtendedLimitInformation
    {
        public long ProcessTime;
        public long JobTime;
        public uint Flags;
        public nuint MinimumWorkingSet;
        public nuint MaximumWorkingSet;
        public uint ActiveProcesses;
        public nuint Affinity;
        public uint Priority;
        public uint Scheduling;
        public ulong Io0, Io1, Io2, Io3, Io4, Io5;
        public nuint ProcessMemory;
        public nuint JobMemory;
        public nuint PeakProcessMemory;
        public nuint PeakJobMemory;
    }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern nint CreateJobObjectW(nint attributes, string? name);

    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetInformationJobObject(nint job, int kind, ref ExtendedLimitInformation limits, uint length);

    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool AssignProcessToJobObject(nint job, nint process);

    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool CloseHandle(nint handle);
}
