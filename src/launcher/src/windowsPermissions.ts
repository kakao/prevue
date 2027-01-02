import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { parentPort, Worker, workerData } from 'node:worker_threads';
import { jobScript } from './windowsJob.ts';

const pending = -1n;
const broken = -2n;

export function startPowerShell(systemRoot: string, source: string, entry: string) {
  const exe = join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const script = `$ErrorActionPreference = 'Stop'
    Add-Type -TypeDefinition ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::ReadLine())))
    ${entry}`;
  const child = spawn(exe, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script],
    { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
  child.stdin.write(Buffer.from(source).toString('base64') + '\n');
  return child;
}

function serve(port: NonNullable<typeof parentPort>, state: BigInt64Array) {
  const source = String.raw`
using System;
using System.Diagnostics;
using System.IO;
using System.Net.NetworkInformation;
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
                int port = int.Parse(path);
                foreach (var listener in IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners())
                    if (listener.Port == port) return 0;
                return 1;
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

  const child = startPowerShell(workerData.systemRoot, source, '[PrevuePermissions]::Run()');
  function finish(value: bigint) {
    if (Atomics.compareExchange(state, 0, pending, value) === pending) Atomics.notify(state, 0);
  }
  function stop() {
    Atomics.store(state, 1, broken);
    finish(broken);
    port.close();
    child.kill();
  }
  child.once('error', stop);
  child.once('exit', stop);
  child.stdin.once('error', stop);
  const lines = createInterface({ input: child.stdout });
  lines.once('error', stop);
  lines.once('close', stop);
  lines.on('line', line => {
    if (/^\d+$/.test(line)) finish(BigInt(line));
    else stop();
  });
  port.on('message', command => {
    if (command === null) stop();
    else child.stdin.write(command);
  });
}

if (parentPort && workerData?.role === 'prevue-windows-permissions') serve(parentPort, workerData.state);

class Bridge {
  private readonly state = new BigInt64Array(new SharedArrayBuffer(16));
  private readonly worker = new Worker(import.meta.filename.endsWith('.ts')
    ? new URL(import.meta.url) : new URL('../launcher/windowsPermissions.js', import.meta.url), {
    workerData: { role: 'prevue-windows-permissions', systemRoot: process.env.SystemRoot, state: this.state }, execArgv: [],
  });

  constructor() {
    this.worker.once('error', () => this.close());
    this.worker.once('exit', () => this.close());
    this.worker.unref();
  }

  get closed() {
    return Atomics.load(this.state, 1) === broken;
  }

  close() {
    if (!this.closed) {
      Atomics.store(this.state, 1, broken);
      this.worker.postMessage(null);
    }
  }

  request(operation: string, value: string, text = '') {
    Atomics.store(this.state, 0, pending);
    if (this.closed) return 0;
    this.worker.postMessage(`${operation}:${Buffer.from(value).toString('base64')}:${Buffer.from(text).toString('base64')}\n`);
    if (Atomics.wait(this.state, 0, pending, 15000) === 'timed-out') {
      this.close();
      return 0;
    }
    const result = Atomics.load(this.state, 0);
    return result === broken ? 0 : Number(result);
  }
}

let shared: Bridge | undefined;
function call(operation: string, value: string, text = '') {
  if (!shared || shared.closed) shared = new Bridge();
  return shared.request(operation, value, text);
}

export function serviceJob(operation: 'detach' | 'restore', id: string) {
  return call('job', `${operation} ${id}`);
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
