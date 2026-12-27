using System;
using System.IO;
using System.Diagnostics;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Globalization;
using System.Linq;
using System.Management;
using System.Text.RegularExpressions;
using System.Security.Principal;

namespace MorningDew {
    // Process state is independent of window visibility (including the tray).
    public sealed class WindowsDesktop : IDesktop {
        private readonly string local,programs,profile;
        private readonly int session;
        private bool managed;
        public string ChosenClient {get;set;}
        public WindowsDesktop() {
            profile=Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            local=Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            programs=Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            using(var p=Process.GetCurrentProcess()) session=p.SessionId;
        }
        private string Data => Path.Combine(LocalPaths.DataRoot(profile),@"antigravity\sidecar_data\rhinelab-dew\opening\data");
        private static bool HasFile(string path) {
            return Files.Folder(Path.GetDirectoryName(path)) && Files.Attr(path,false);
        }
        // RunAs and Fast User Switching make a session ID insufficient to identify a profile.
        // Use one owner-qualified snapshot for the install guard, route check and handshake.
        [StructLayout(LayoutKind.Sequential)]
        private struct ProcessRow {
            internal int Session, Id;
            internal IntPtr Image, Owner;
        }
        [DllImport("wtsapi32.dll",ExactSpelling=true,SetLastError=true)]
        private static extern bool WTSEnumerateProcessesW(IntPtr server,int reserved,int version,out IntPtr rows,out int count);
        [DllImport("wtsapi32.dll",ExactSpelling=true)]
        private static extern void WTSFreeMemory(IntPtr rows);
        private static Problem NoInventory()=>new Problem("H06","无法确认当前用户的进程",
            "请检查 Windows 能否列出自己的进程，再重新检查。向导未关闭任何客户端。");
        private sealed class LocalProcesses {
            internal readonly List<int> Clients=new List<int>();
            internal readonly HashSet<int> Workers=new HashSet<int>();
            internal bool InSession;
            internal LocalProcesses(int session) {
                int self;
                SecurityIdentifier sid;
                using(var me=Process.GetCurrentProcess())self=me.Id;
                using(var identity=WindowsIdentity.GetCurrent())sid=identity.User;
                if(sid==null || !WTSEnumerateProcessesW(IntPtr.Zero,0,1,out IntPtr rows,out int count))throw NoInventory();
                try {
                    if(rows==IntPtr.Zero || count<1)throw NoInventory();
                    var stride=Marshal.SizeOf(typeof(ProcessRow));
                    bool foundSelf=false;
                    for(int index=0;index<count;index++) {
                        var r=Marshal.PtrToStructure<ProcessRow>(IntPtr.Add(rows,checked(index*stride)));
                        if(r.Owner==IntPtr.Zero)continue;
                        if(r.Id==self){foundSelf=sid.Equals(new SecurityIdentifier(r.Owner));continue;}
                        string image=Marshal.PtrToStringUni(r.Image);
                        bool client=String.Equals(image,"Antigravity.exe",StringComparison.OrdinalIgnoreCase);
                        if(!client && !String.Equals(image,"node.exe",StringComparison.OrdinalIgnoreCase))continue;
                        if(!sid.Equals(new SecurityIdentifier(r.Owner)))continue;
                        if(client)Clients.Add(r.Id);
                        if(r.Session!=session)continue;
                        Workers.Add(r.Id);
                        if(client)InSession=true;
                    }
                    if(!foundSelf)throw NoInventory();
                } finally {WTSFreeMemory(rows);}
            }
        }
        private bool Running(bool inspectRoute) {
            var own=new LocalProcesses(session);
            if(own.Clients.Count==0)return false;
            if(!inspectRoute || managed)return true;
            // Scope command-line lookup to confirmed client processes belonging to this profile.
            try {
                string filter=String.Join(" OR ",own.Clients.Select(id=>"ProcessId="+id.ToString(CultureInfo.InvariantCulture)));
                using(var query=new ManagementObjectSearcher("SELECT ProcessId, CommandLine FROM Win32_Process WHERE Name='Antigravity.exe' AND ("+filter+")")) {
                    query.Options.Timeout=TimeSpan.FromSeconds(3);
                    using(var apps=query.Get()) foreach(ManagementObject p in apps)using(p) {
                        string cmd=p["CommandLine"] as string;
                        if(String.IsNullOrWhiteSpace(cmd)) {managed=true;continue;}
                        if(!cmd.Contains("--type=") && Regex.IsMatch(cmd,@"--(?:proxy-server|proxy-pac-url|proxy-auto-detect|remote-debugging-port)(?:=|\s|$)",RegexOptions.IgnoreCase))
                            managed=true;
                    }
                }
            } catch(Exception e) when(e is ManagementException || e is UnauthorizedAccessException ||
                e is System.Runtime.InteropServices.COMException || e is InvalidOperationException) {
                managed=true;
            }
            return true;
        }
        public bool Busy()=>Running(false);
        private bool ProxyHint() {
            if(managed) return true;
            try {
                // A marker in a private CLI directory is a hint, not an authorization
                // to read the port, change it, or run a replacement proxy.
                return HasFile(Path.Combine(Data,@"usage-1.6.4\port.txt"));
            } catch(Exception e) when(e is IOException || e is Problem || e is PathIssue || e is UnauthorizedAccessException) {return true;}
        }
        private static string NodeHint() {
            foreach(string raw in (Environment.GetEnvironmentVariable("PATH")??"").Split(';')) {
                string dir=raw.Trim().Trim('"');
                if(!Regex.IsMatch(dir,@"\A[A-Za-z]:[\\/]"))continue;
                try {
                    if(new DriveInfo(dir.Substring(0,3)).DriveType!=DriveType.Fixed)continue;
                    var node=Path.Combine(Path.GetFullPath(dir),"node.exe");
                    if(!HasFile(node))continue;
                    var facts=FileVersionInfo.GetVersionInfo(node);
                    if(!(facts.ProductName??"").StartsWith("Node.js",StringComparison.OrdinalIgnoreCase))continue;
                    var version=facts.ProductVersion;
                    if(Version.TryParse((version??"").TrimStart('v'),out var v))return v.ToString();
                } catch(Exception e) when(e is IOException || e is Problem || e is UnauthorizedAccessException ||
                    e is ArgumentException || e is NotSupportedException || e is System.ComponentModel.Win32Exception){}
            }
            return null;
        }
        public DesktopInfo Inspect() {
            var info=new DesktopInfo();
            if(!Environment.Is64BitProcess || !Environment.Is64BitOperatingSystem ||
                !String.Equals(Environment.GetEnvironmentVariable("PROCESSOR_ARCHITECTURE"),"AMD64",StringComparison.OrdinalIgnoreCase))
                throw new Problem("H00","需要 Windows x64","此安装包仅适配 Windows x64 桌面端。");
            info.Running=Running(true);
            info.Managed=ProxyHint();
            info.Node=NodeHint();
            var paths=ChosenClient==null ? new[]{
                Path.Combine(local,@"Programs\Antigravity\Antigravity.exe"),
                Path.Combine(programs,@"Antigravity\Antigravity.exe")} : new[]{ChosenClient};
            foreach(string candidate in paths) {
                try {
                    string file=LocalPaths.Client(candidate);
                    if(!HasFile(file))continue;
                    using(var opened=Files.Open(file))info.Version=Signature.Version(opened);
                    info.Path=file;
                    info.OriginalPath=candidate;
                    return info;
                } catch(PathIssue err) {info.Issue=Problem.Describe(err);return info;}
                  catch(Problem err) {
                    info.Issue=err.Code=="P06" ? Files.Unsafe("请选择原版 Antigravity.exe。程序本身不能是文件链接。") : err;
                    return info;
                  }
                  catch(Exception e) when(e is System.Security.SecurityException || e is IOException || e is UnauthorizedAccessException) {
                    info.Issue=new Problem("H04","无法读取桌面端","确认原版应用可正常打开，并选择本机已安装的 Antigravity.exe。无需调整系统权限。");
                    return info;
                }
            }
            info.Issue=new Problem("H01","未找到 Antigravity","请先安装 Windows 版 Google Antigravity，至少打开一次。若已安装到其他位置，请手动选择 Antigravity.exe。");
            return info;
        }
        public void Start(DesktopInfo confirmed) {
            if(confirmed==null || confirmed.Issue!=null || confirmed.Managed || ProxyHint())
                throw new Problem("L02","请保留原有入口","发现自定义启动或代理线索。请使用原入口打开 Antigravity，确认它支持本机调试。");
            if(Busy())throw Installer.Busy();
            if(LocalPaths.Client(confirmed.OriginalPath)!=confirmed.Path)
                throw new Problem("H05","安装位置已改变","请重新检查 Antigravity 的位置。");
            using(var opened=Files.Open(confirmed.Path)) {
                if(Signature.Version(opened)!=confirmed.Version)
                    throw new Problem("H05","桌面端已变化","请重新检查应用版本和签名，再启动。");
                if(Busy())throw Installer.Busy();
                var start=new ProcessStartInfo {
                    FileName=opened.Name,WorkingDirectory=Path.GetDirectoryName(opened.Name),
                    UseShellExecute=false,Arguments="--remote-debugging-address=127.0.0.1 --remote-debugging-port=0"
                };
                using(var child=Process.Start(start)) {
                    if(child==null)throw new Problem("L03","系统没有返回启动进程","请检查 Windows 是否显示过启动提示，先确认原版能正常运行。");
                }
            }
        }
        public Phase Probe(DateTime sinceUtc) {
            var own=new LocalProcesses(session);
            if(!own.InSession)return Phase.Absent;
            return ReadStatus(Path.Combine(Data,"status.json"),session,sinceUtc,own);
        }
        public static Phase ReadStatus(string file,int session,DateTime sinceUtc) =>
            ReadStatus(file,session,sinceUtc,new LocalProcesses(session));
        private static Phase ReadStatus(string file,int session,DateTime sinceUtc,LocalProcesses own) {
            try {
                if(!HasFile(file) || new FileInfo(file).Length>65536)return Phase.Running;
                var record=Files.ReadFile(file);
                if(Files.Value(record,"version")!=Files.Release || !record.TryGetValue("pid",out var raw) ||
                    !(raw is int id) || id<=0 || !own.Workers.Contains(id))return Phase.Running;
                if(!DateTime.TryParseExact(Files.Value(record,"at"),"yyyy-MM-dd'T'HH:mm:ss.fff'Z'",CultureInfo.InvariantCulture,
                   DateTimeStyles.AssumeUniversal|DateTimeStyles.AdjustToUniversal,out DateTime at)
                   || at>DateTime.UtcNow || at<sinceUtc.AddMilliseconds(sinceUtc==DateTime.MinValue?0:-1))return Phase.Running;
                using(var side=Process.GetProcessById(id)) {
                    if(side.SessionId!=session || side.HasExited ||
                        !(String.Equals(side.ProcessName,"node",StringComparison.OrdinalIgnoreCase) ||
                          String.Equals(side.ProcessName,"Antigravity",StringComparison.OrdinalIgnoreCase)) ||
                        at<side.StartTime.ToUniversalTime().AddMilliseconds(-1))return Phase.Running;
                }
                switch(Files.Value(record,"phase")) {
                    case "ready": return Phase.Panel;
                    case "connected":case "native-logo":case "play-requested":case "saved":return Phase.Connected;
                    case "waiting-for-app":return Phase.Waiting;
                }
            } catch(Exception e) when(e is IOException || e is UnauthorizedAccessException ||
                e is ArgumentException || e is Problem || e is InvalidOperationException ||
                e is InvalidDataException || e is System.ComponentModel.Win32Exception) {}
            return Phase.Running;
        }
    }
}
