export const jobScript = String.raw`
public static class PrevueJob {
    [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern IntPtr CreateJobObject(IntPtr security, string name);
    [DllImport("kernel32", CharSet = CharSet.Unicode)]
    static extern IntPtr OpenJobObject(uint access, bool inherit, string name);
    [DllImport("kernel32")] static extern IntPtr OpenProcess(uint access, bool inherit, int pid);
    [DllImport("kernel32")] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
    [DllImport("kernel32")] static extern bool IsProcessInJob(IntPtr process, IntPtr job, out bool owned);
    [DllImport("kernel32")] static extern bool SetInformationJobObject(IntPtr job, int kind, byte[] info, int size);
    [DllImport("kernel32")] static extern bool CloseHandle(IntPtr handle);

    const int KillOnClose = 0x2000, SilentBreakaway = 0x1000;

    static bool Limits(IntPtr job, int flags) {
        const int ExtendedLimits = 9;
        byte[] limits = new byte[IntPtr.Size == 8 ? 144 : 112];
        BitConverter.GetBytes(flags).CopyTo(limits, 16);
        return SetInformationJobObject(job, ExtendedLimits, limits, limits.Length);
    }

    public static void Own(string id, int pid) {
        string name = Name(id);
        IntPtr job = CreateJobObject(IntPtr.Zero, name);
        if (job == IntPtr.Zero) return;
        try {
            if (Marshal.GetLastWin32Error() == 183 || !Limits(job, KillOnClose)) return;
            IntPtr process = OpenProcess(0x101, false, pid);
            if (process == IntPtr.Zero) return;
            try {
                if (!AssignProcessToJobObject(job, process)) return;
            } finally { CloseHandle(process); }
            Console.WriteLine("ready");
            if (Console.ReadLine() == "release") Limits(job, 0);
        } finally { CloseHandle(job); }
    }

    static bool Service(string name, bool detach) {
        IntPtr job = OpenJobObject(6, false, name);
        if (job == IntPtr.Zero) return false;
        try {
            bool owned;
            if (!IsProcessInJob(new IntPtr(-1), job, out owned) || !owned) return false;
            return Limits(job, detach ? KillOnClose | SilentBreakaway : KillOnClose);
        } finally { CloseHandle(job); }
    }

    static string Name(string id) {
        return "Local\\Prevue-" + Guid.Parse(id).ToString("N");
    }

    public static long Execute(string value) {
        string[] fields = value.Split(' ');
        return Service(Name(fields[1]), fields[0] == "detach") ? 1 : 0;
    }
}
`;
