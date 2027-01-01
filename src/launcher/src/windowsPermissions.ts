import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { parentPort, Worker, workerData } from 'node:worker_threads';
import { jobScript } from './windowsJob.ts';

function serve(port: NonNullable<typeof parentPort>) {
  const source = String.raw`
using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using Microsoft.Win32.SafeHandles;

${jobScript}

public static class PrevuePermissions {
    static readonly SecurityIdentifier user = WindowsIdentity.GetCurrent().User;
    static readonly DirectorySecurity directory = new DirectorySecurity();
    static readonly FileSecurity file = new FileSecurity();

    static PrevuePermissions() {
        directory.SetSecurityDescriptorSddlForm("O:" + user + "D:P(A;OICI;FA;;;" + user + ")");
        file.SetSecurityDescriptorSddlForm("O:" + user + "D:P(A;;FA;;;" + user + ")");
    }

    static bool Check(string path, bool folder, bool trusted) {
        var attributes = File.GetAttributes(path);
        if ((attributes & FileAttributes.ReparsePoint) != 0 ||
            ((attributes & FileAttributes.Directory) != 0) != folder) return false;
        const AccessControlSections sections = AccessControlSections.Owner | AccessControlSections.Access;
        FileSystemSecurity security = folder ? (FileSystemSecurity)Directory.GetAccessControl(path, sections)
                                             : File.GetAccessControl(path, sections);
        var descriptor = new RawSecurityDescriptor(security.GetSecurityDescriptorBinaryForm(), 0);
        if (descriptor.Owner != user || descriptor.DiscretionaryAcl == null) return false;
        foreach (GenericAce ace in descriptor.DiscretionaryAcl) {
            if (ace.AceType == AceType.AccessDenied) continue;
            if (ace.AceType != AceType.AccessAllowed) return false;
            var sid = ((CommonAce)ace).SecurityIdentifier;
            if (sid == user) continue;
            if (!trusted || (sid.Value != "S-1-3-4" && sid.Value != "S-1-5-18" && sid.Value != "S-1-5-32-544")) return false;
        }
        return true;
    }

    [DllImport("kernel32.dll")]
    static extern bool SetFileInformationByHandle(SafeFileHandle handle, int kind, byte[] info, int size);

    static void Write(string path, byte[] data) {
        var temp = Path.Combine(Path.GetDirectoryName(path), ".write-" + Guid.NewGuid().ToString("N"));
        var rights = FileSystemRights.Write | FileSystemRights.Delete;
        var output = new FileStream(temp, FileMode.CreateNew, rights, FileShare.Read, 4096, FileOptions.None, file);
        try {
            using (output) {
                output.Write(data, 0, data.Length);
                output.Flush();
                const int FileRenameInfoEx = 22, ReplaceExisting = 1, PosixSemantics = 2;
                byte[] name = Encoding.Unicode.GetBytes(path);
                byte[] info = new byte[3 * IntPtr.Size + name.Length + 4];
                BitConverter.GetBytes(ReplaceExisting | PosixSemantics).CopyTo(info, 0);
                BitConverter.GetBytes(name.Length).CopyTo(info, 2 * IntPtr.Size);
                name.CopyTo(info, 2 * IntPtr.Size + 4);
                if (!SetFileInformationByHandle(output.SafeFileHandle, FileRenameInfoEx, info, info.Length))
                    throw new IOException();
            }
        } finally { File.Delete(temp); }
    }

    static long Execute(string[] fields) {
        string path = Encoding.UTF8.GetString(Convert.FromBase64String(fields[1]));
        switch (fields[0]) {
            case "job": return PrevueJob.Execute(path);
            case "process":
                using (var process = Process.GetProcessById(int.Parse(path)))
                    return process.StartTime.ToFileTimeUtc() / 10000 - 11644473600000L;
            case "unused":
                using (var socket = new Socket(AddressFamily.InterNetwork, SocketType.Stream, ProtocolType.Tcp)) {
                    socket.ExclusiveAddressUse = true;
                    socket.Bind(new IPEndPoint(IPAddress.Loopback, int.Parse(path)));
                    return 1;
                }
            case "trusted":
            case "private":
                Directory.CreateDirectory(path, directory);
                return Check(path, true, fields[0] == "trusted") ? 1 : 0;
            case "folder": return Check(path, true, false) ? 1 : 0;
            case "file": return Check(path, false, false) ? 1 : 0;
            case "write": Write(path, Convert.FromBase64String(fields[2])); return 1;
            default: return 0;
        }
    }

    public static void Run() {
        string line;
        while ((line = Console.ReadLine()) != null) {
            long result;
            try { result = Execute(line.Split(':')); }
            catch (Exception) { result = 0; }
            Console.WriteLine(result);
        }
    }
}
`;

  const exe = join(workerData.systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const script = `$ErrorActionPreference = 'Stop'
    Add-Type -TypeDefinition ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::ReadLine())))
    [PrevuePermissions]::Run()`;
  const child = spawn(exe, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script],
    { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
  let pending: BigInt64Array | undefined;
  let stopped = false;
  function finish(value: bigint) {
    if (!pending) return;
    Atomics.store(pending, 0, value);
    Atomics.notify(pending, 0);
    pending = undefined;
  }
  function stop() {
    stopped = true;
    finish(0n);
  }
  child.on('error', stop);
  child.on('exit', stop);
  child.stdin.on('error', stop);
  child.stdin.write(Buffer.from(source).toString('base64') + '\n');
  createInterface({ input: child.stdout }).on('line', line => {
    if (/^\d+$/.test(line)) finish(BigInt(line));
    else stop();
  });
  port.on('message', ({ command, result }) => {
    pending = result;
    if (stopped) finish(0n);
    else child.stdin.write(command);
  });
}

if (parentPort && workerData?.role === 'prevue-windows-permissions') serve(parentPort);

let worker: Worker | undefined;
function call(operation: string, value: string, text = '') {
  if (!worker) {
    worker = new Worker(new URL(import.meta.url), {
      workerData: { role: 'prevue-windows-permissions', systemRoot: process.env.SystemRoot }, execArgv: [],
    });
    worker.unref();
  }
  const result = new BigInt64Array(new SharedArrayBuffer(8));
  result[0] = -1n;
  const command = `${operation}:${Buffer.from(value).toString('base64')}:${Buffer.from(text).toString('base64')}\n`;
  worker.postMessage({ command, result });
  if (Atomics.wait(result, 0, -1n, 15000) === 'timed-out') {
    void worker.terminate();
    worker = undefined;
    return 0;
  }
  return Number(result[0]);
}

export function jobCommand(value: string) {
  return call('job', value);
}

export function processStart(pid: number) {
  return call('process', String(pid)) || undefined;
}

export function portUnused(port: number) {
  return call('unused', String(port)) === 1;
}

export function secureFolder(path: string, mode: 'trusted' | 'private' | 'folder') {
  return call(mode, resolve(path)) === 1;
}

export function readPrivateFile(path: string) {
  if (!call('file', resolve(path))) throw new Error('Unsafe Prevue authentication file');
  return readFileSync(path, 'utf8');
}

export function writePrivateFile(path: string, text: string) {
  if (!call('write', resolve(path), text)) throw new Error('Could not write a private Prevue file');
}
