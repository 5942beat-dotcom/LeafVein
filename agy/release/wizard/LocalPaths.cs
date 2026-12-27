// Also built into the ZIP tools. Keep this file compatible with Windows PowerShell 5.1 (C# 5).
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.Win32.SafeHandles;

namespace MorningDew {
    // Only these labels and fixed reasons can appear in a copied diagnostic.
    public sealed class PathIssue : Exception {
        public PathIssue(string area,string reason) : base(area+"："+reason) {}
    }

    // Resolve directory links before any mkdir, file access or volume check. Never
    // use this for the plugin itself, backup contents, executable or package files.
    public sealed class LocalPaths {
        public readonly string Gemini, Plugins, Target, History;
        public bool Redirected { get {return route.Length!=0;} }
        bool Split { get {return DifferentDrive(Gemini,Plugins);} }
        readonly string profile,route;
        static bool DifferentDrive(string a,string b) {
            return !String.Equals(Path.GetPathRoot(a),Path.GetPathRoot(b),StringComparison.OrdinalIgnoreCase);
        }
        static bool Inside(string path,string parent) {
            return (path+"\\").StartsWith(parent+"\\",StringComparison.OrdinalIgnoreCase);
        }
        LocalPaths(string home,Walk walk) {
            profile=home;
            // The Windows profile is the trust boundary. Only resolve user-moved subdirectories.
            string root=walk.Directory(home,"用户目录",true,false);
            Gemini=walk.Directory(Path.Combine(root,".gemini"),".gemini",false,true);
            string config=walk.Directory(Path.Combine(Gemini,"config"),".gemini\\config",false,true);
            Plugins=walk.Directory(Path.Combine(config,"plugins"),"config\\plugins",false,true);
            Target=Path.Combine(Plugins,"rhinelab-dew");
            // Keep directory renames on one drive. Never put the plugin itself or
            // a manifest directly in an AGY-discoverable backup folder.
            string normal=Path.Combine(Gemini,"morning-dew-backups");
            string privateData=Path.Combine(Gemini,"antigravity");
            if(Inside(root,Gemini)||Inside(Gemini,config)||Inside(config,Plugins)||
               Inside(Gemini,Plugins)||Inside(root,Plugins)||Inside(root,config)||
               Inside(Plugins,normal)||Inside(config,normal)||
               Inside(Plugins,privateData)||Inside(config,privateData))
                throw new PathIssue("插件目录","链接与上级目录、私有数据或备份位置重叠。");
            History=Split ? Path.Combine(Plugins,".morning-dew-backups") : normal;
            route=walk.Links.ToString();
        }
        public static LocalPaths Inspect(string home) {
            using(var walk=new Walk())return new LocalPaths(home,walk);
        }
        public static string Client(string file) {
            using(var walk=new Walk()) {
                string parent=walk.Directory(Path.GetDirectoryName(file),"Antigravity 安装目录",false,true);
                return Path.Combine(parent,Path.GetFileName(file));
            }
        }
        public static string DataRoot(string home) {
            using(var walk=new Walk()) {
                string root=walk.Directory(home,"用户目录",true,false);
                return walk.Directory(Path.Combine(root,".gemini"),".gemini",false,true);
            }
        }
        // Do not hold anything across a UI prompt. On confirmation re-walk the
        // original names and keep the existing directory handles until commit/rollback.
        public IDisposable Acquire() {
            var walk=new Walk();
            try {
                var now=new LocalPaths(profile,walk);
                if(Gemini!=now.Gemini || Plugins!=now.Plugins || History!=now.History || route!=now.route)
                    throw new PathIssue("安装位置","检查后目录链接已变化，请重新检查。");
                return walk;
            } catch {walk.Dispose();throw;}
        }

        sealed class Walk : IDisposable {
            const uint OpenExisting=3, OpenReparsePoint=0x00200000, BackupSemantics=0x02000000;
            const uint ReadAttributes=0x80, Traverse=0x20, GetReparsePoint=0x000900a8;
            const uint Junction=0xa0000003, Symlink=0xa000000c;
            [StructLayout(LayoutKind.Sequential)]
            struct Info {
                public FileAttributes Attributes;
                public System.Runtime.InteropServices.ComTypes.FILETIME Created,Accessed,Written;
                public uint Volume,SizeHigh,SizeLow,LinkCount,IndexHigh,IndexLow;
            }
            [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]
            static extern SafeFileHandle CreateFile(string path,uint access,FileShare share,
                IntPtr security,uint mode,uint flags,IntPtr template);
            [DllImport("kernel32.dll",SetLastError=true)]
            static extern bool GetFileInformationByHandle(SafeFileHandle file,out Info info);
            [DllImport("kernel32.dll",SetLastError=true)]
            static extern bool DeviceIoControl(SafeFileHandle file,uint control,IntPtr input,int size,
                [Out] byte[] data,int capacity,out int returned,IntPtr asyncResult);
            readonly List<SafeFileHandle> held=new List<SafeFileHandle>();
            internal readonly StringBuilder Links=new StringBuilder();
            int hops;
            public void Dispose() {
                foreach(var handle in held)handle.Dispose();
                held.Clear();
            }
            void Remember(Info info) {
                Links.Append(info.Volume).Append('/').Append(info.IndexHigh).Append('/').Append(info.IndexLow).Append(':');
            }
            static Exception Failure(int error) {
                if(error==5)return new UnauthorizedAccessException();
                return new IOException(new Win32Exception(error).Message,unchecked((int)0x80070000)|error);
            }
            // Read the substitute name from the link itself. Following it first
            // and inspecting the final path could already have accessed a share.
            static string Destination(SafeFileHandle file,string parent,string area) {
                byte[] data=new byte[16384];
                int used;
                if(!DeviceIoControl(file,GetReparsePoint,IntPtr.Zero,0,data,data.Length,out used,IntPtr.Zero) || used<16)
                    throw new PathIssue(area,"无法核实目录链接。");
                uint tag=BitConverter.ToUInt32(data,0);
                if(tag!=Junction && tag!=Symlink)
                    throw new PathIssue(area,"只支持本机目录联接或目录符号链接。");
                int first=tag==Symlink ? 20 : 16;
                int offset=first+BitConverter.ToUInt16(data,8),length=BitConverter.ToUInt16(data,10);
                if(length==0 || ((offset|length)&1)!=0 || offset+length>used)
                    throw new PathIssue(area,"目录链接无效。");
                string name=Encoding.Unicode.GetString(data,offset,length);
                bool relative=tag==Symlink && (BitConverter.ToUInt32(data,16)&1)!=0;
                if(!relative && name.StartsWith(@"\??\",StringComparison.Ordinal))name=name.Substring(4);
                if(relative ? Path.IsPathRooted(name) : !Local(name))
                    throw new PathIssue(area,"链接必须指向本机固定磁盘，不能指向网络或设备路径。");
                string tail=relative ? name : name.Substring(3);
                if(tail.IndexOfAny(new[]{':','/','\0','*','?','"','<','>','|'})>=0)
                    throw new PathIssue(area,"链接目标路径格式无效。");
                foreach(string part in tail.Split('\\'))
                    if(part!="." && part!=".." && part.TrimEnd(' ','.')!=part)
                        throw new PathIssue(area,"链接目标路径含有歧义。");
                string path=Path.GetFullPath(relative ? Path.Combine(parent,name) : name);
                if(path.Length<=3)throw new PathIssue(area,"链接不能直接指向磁盘根目录。");
                return path.TrimEnd('\\');
            }
            static bool Local(string path) {
                return path!=null && Regex.IsMatch(path,@"\A[A-Za-z]:\\");
            }
            internal string Directory(string path,string area,bool required,bool links) {
                if(!Local(path) || new DriveInfo(path.Substring(0,3)).DriveType!=DriveType.Fixed)
                    throw new PathIssue(area,"请使用本机固定磁盘上的目录。");
                path=Path.GetFullPath(path);
                string current=path.Substring(0,3);
                bool missing=false;
                foreach(string part in path.Substring(3).Split(new[]{'\\'},StringSplitOptions.RemoveEmptyEntries)) {
                    string next=Path.Combine(current,part);
                    if(missing){current=next;continue;}
                    // OPEN_REPARSE_POINT addresses the last component without
                    // following it. All preceding components are already physical.
                    // Attribute-only opens do not participate in Windows sharing
                    // checks. Request directory traversal to deny renames/deletion.
                    var handle=CreateFile(next,ReadAttributes|Traverse,FileShare.ReadWrite,IntPtr.Zero,OpenExisting,
                                          OpenReparsePoint|BackupSemantics,IntPtr.Zero);
                    if(handle.IsInvalid) {
                        int error=Marshal.GetLastWin32Error();
                        handle.Dispose();
                        if(error!=2 && error!=3)throw Failure(error);
                        if(required)throw new PathIssue(area,"目录或链接目标不存在，请检查搬家后的文件夹。");
                        missing=true;current=next;continue;
                    }
                    held.Add(handle);
                    Info info;
                    if(!GetFileInformationByHandle(handle,out info))throw Failure(Marshal.GetLastWin32Error());
                    if((info.Attributes&FileAttributes.Directory)==0)
                        throw new PathIssue(area,"同名文件占用了目录位置。");
                    // Record both the link and the existing directory it names.
                    // The destination can be replaced without editing the link.
                    if(required && links)Remember(info);
                    if((info.Attributes&FileAttributes.ReparsePoint)==0){current=next;continue;}
                    if(!links)throw new PathIssue(area,"Windows 用户目录本身需要是普通目录。");
                    if(++hops>16)throw new PathIssue(area,"目录链接循环或层数过多。");
                    string dest=Destination(handle,current,area);
                    Remember(info);
                    Links.Append(next).Append('>').Append(dest).Append('\n');
                    current=Directory(dest,area,true,true);
                }
                return current;
            }
        }
    }
}
