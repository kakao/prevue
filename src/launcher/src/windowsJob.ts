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
    [DllImport("kernel32")] static extern bool TerminateJobObject(IntPtr job, uint code);
    [DllImport("kernel32")] static extern bool CloseHandle(IntPtr handle);

    static readonly System.Collections.Generic.Dictionary<string, IntPtr> jobs = new System.Collections.Generic.Dictionary<string, IntPtr>();

    const int KillOnClose = 0x2000, SilentBreakaway = 0x1000;

    static bool Limits(IntPtr job, int flags) {
        const int ExtendedLimits = 9;
        byte[] limits = new byte[IntPtr.Size == 8 ? 144 : 112];
        BitConverter.GetBytes(flags).CopyTo(limits, 16);
        return SetInformationJobObject(job, ExtendedLimits, limits, limits.Length);
    }

    static bool Assign(string name, int pid) {
        IntPtr job = CreateJobObject(IntPtr.Zero, name);
        if (job == IntPtr.Zero) return false;
        try {
            if (Marshal.GetLastWin32Error() == 183 || !Limits(job, KillOnClose)) return false;
            IntPtr process = OpenProcess(0x101, false, pid);
            if (process == IntPtr.Zero) return false;
            try {
                if (!AssignProcessToJobObject(job, process)) return false;
            } finally { CloseHandle(process); }
            jobs.Add(name, job);
            job = IntPtr.Zero;
            return true;
        } finally { if (job != IntPtr.Zero) CloseHandle(job); }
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

    public static long Execute(string value) {
        string[] fields = value.Split(' ');
        string name = "Local\\Prevue-" + Guid.Parse(fields[1]).ToString("N");
        switch (fields[0]) {
            case "assign": return Assign(name, int.Parse(fields[2])) ? 1 : 0;
            case "detach": case "restore": return Service(name, fields[0] == "detach") ? 1 : 0;
            case "stop": return TerminateJobObject(jobs[name], 1) ? 1 : 0;
            case "release":
                IntPtr job = jobs[name];
                jobs.Remove(name);
                try { return Limits(job, 0) ? 1 : 0; }
                finally { CloseHandle(job); }
            default: return 0;
        }
    }
}
`;
