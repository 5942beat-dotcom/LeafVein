// Use only the two verified, embedded Morning Dew ZIPs. Do not execute archive entries.
using System;
using System.IO;
using System.Collections.Generic;
using System.IO.Compression;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using Fields = System.Collections.Generic.Dictionary<string,object>;
using Manifest = System.Collections.Generic.Dictionary<string,string>;

namespace MorningDew {
    public sealed class Problem : Exception {
        public readonly string Code, Remedy;
        public Problem(string code,string why,string remedy) : base(why) { Code=code; Remedy=remedy; }
        public string Summary => "晨露 1.0.2 · "+Code+" · "+Message+Environment.NewLine+Remedy;
        public static Problem Describe(Exception e,bool launch=false) {
            if (e is Problem known) return known;
            if (e is PathIssue route) return Files.Unsafe(route.Message);
            if (launch && e is System.ComponentModel.Win32Exception os) {
                if(os.NativeErrorCode==5 || os.NativeErrorCode==1260 || os.NativeErrorCode==740)
                    return new Problem("L04","Windows 已阻止启动","请先确认原版可用，按本机策略处理。无需提权或更改防护设置。");
                return new Problem("L05","桌面端未启动","请先用日常入口检查原版能否正常打开，再检查安装路径。");
            }
            if (e is PathTooLongException)
                return new Problem("P04","本地路径过长","检查 Windows 用户目录长度。不要移动已有的插件目录。");
            if (e is UnauthorizedAccessException || e is System.Security.SecurityException)
                return new Problem("P02","Windows 拒绝访问","确认当前用户对插件目录有读写权限。若受组织策略限制，请联系管理员，不要关闭系统防护。");
            if (e is IOException) {
                int err=e.HResult & 0xffff;
                if (err==112 || err==39) return NoSpace();
                if (err==32 || err==33) return new Problem("P03","文件正在被占用","保存工作，从托盘退出 Antigravity，关闭占用插件文件的程序，再重新检查。");
                return new Problem("P01","文件读写未完成","检查本地路径、空间与文件占用。请保留原插件和本地备份。");
            }
            return launch ? new Problem("L09","无法确认启动结果","请先检查原版窗口和托盘，不要重复启动。")
                          : new Problem("I09","未能完成操作","请重新打开向导检查文件。若再次出现，反馈本页短码和操作步骤。");
        }
        internal static Problem NoSpace() => new Problem("P05","空间不足","请为当前用户所在磁盘留出安装空间，再重新检查。");
    }

    internal static class Files {
        internal static bool Busy(IOException e) =>
            e.HResult==unchecked((int)0x80070005) || e.HResult==unchecked((int)0x80070020) ||
            e.HResult==unchecked((int)0x80070021);
        // The callback may only read, or perform a single final rename.
        // Never retry a settings write or an entire install transaction.
        internal static void OnSharingConflict(Action<int> action) {
            int[] pauses={30,90,240};
            for(int attempt=0;;attempt++) {
                try {action(attempt);return;}
                catch(IOException e) when(attempt<pauses.Length && Busy(e)) {
                    System.Threading.Thread.Sleep(pauses[attempt]);
                }
            }
        }
        internal const string Id="rhinelab-dew", Release="1.0.2";
        internal static string DataDirectory(string gemini)=>Path.Combine(gemini,@"antigravity\sidecar_data\rhinelab-dew\opening\data");
        internal static Problem Unsafe(string hint="请检查插件或备份目录内的链接、同名文件及异常条目。") =>
            new Problem("P06","安装路径不受支持",hint);
        internal static Problem Unknown() => new Problem("P07","无法确认原有的晨露副本","插件结构与支持的版本不符，请核对原安装来源。向导不会覆盖这个目录。");
        internal static string Digest(Stream s) {
            using(var sha=SHA256.Create()) return BitConverter.ToString(sha.ComputeHash(s)).Replace("-","").ToLowerInvariant();
        }
        internal static bool Attr(string path,bool directory) {
            FileAttributes a;
            try { a=File.GetAttributes(path); }
            catch (FileNotFoundException) { return false; }
            catch (DirectoryNotFoundException) { return false; }
            if ((a&FileAttributes.ReparsePoint)!=0 || ((a&FileAttributes.Directory)!=0)!=directory) throw Unsafe();
            return true;
        }
        // Inspect all existing ancestors before creating a directory or accessing a file.
        internal static bool Folder(string path,bool make=false) {
            var dir=new DirectoryInfo(path);
            if (dir.Parent==null) {
                if (dir.FullName.Length!=3 || dir.FullName[1]!=':' || new DriveInfo(dir.FullName).DriveType!=DriveType.Fixed) throw Unsafe();
            } else if (!Folder(dir.Parent.FullName,make)) return false;
            if (Attr(dir.FullName,true)) return true;
            if (!make) return false;
            Directory.CreateDirectory(dir.FullName);
            if (!Attr(dir.FullName,true)) throw Unsafe();
            return true;
        }
        internal static FileStream Open(string path) {
            if (!Folder(Path.GetDirectoryName(path)) || !Attr(path,false)) throw new FileNotFoundException();
            return new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.Read,65536,FileOptions.SequentialScan);
        }
        internal static Fields ReadJson(Stream stream,long size) {
            if(size<=0 || size>1024*1024) throw new InvalidDataException();
            using(var rd=new StreamReader(stream,new UTF8Encoding(false,true),true,1024,true)) {
                var ser=new JavaScriptSerializer{MaxJsonLength=1024*1024,RecursionLimit=12};
                return ser.DeserializeObject(rd.ReadToEnd()) as Fields ?? throw new InvalidDataException();
            }
        }
        internal static Fields ReadFile(string path) {
            using(var s=Open(path)) return ReadJson(s,s.Length);
        }
        internal static string Value(Fields obj,string name) => obj.TryGetValue(name,out var v) ? v as string : null;
        internal static bool Same(Manifest a,Manifest b) {
            if(a==null || b==null) return a==b;
            return a.Count==b.Count && a.All(kv=>b.TryGetValue(kv.Key,out string other) &&
                String.Equals(kv.Value,other,StringComparison.OrdinalIgnoreCase));
        }
        internal static Manifest HashTree(string path) {
            if(!Folder(path))throw Unknown();
            var map=new Manifest(StringComparer.Ordinal);
            var todo=new Stack<DirectoryInfo>();
            todo.Push(new DirectoryInfo(path));
            int count=0;
            long bytes=0;
            while(todo.Count>0) {
                var d=todo.Pop();
                if(!Folder(d.FullName))throw Unsafe();
                foreach(var x in d.EnumerateFileSystemInfos()) {
                    if(++count>512) throw Unsafe("插件目录超过 512 项，请检查是否混入了其他文件。");
                    if((x.Attributes&FileAttributes.ReparsePoint)!=0)throw Unsafe("插件内部含有链接，请保留原文件并核对来源。");
                    if((x.Attributes&FileAttributes.Directory)!=0){todo.Push(new DirectoryInfo(x.FullName));continue;}
                    using(var file=Open(x.FullName)) {
                        bytes+=file.Length;
                        if(bytes>512L*1024*1024)throw Unknown();
                        map.Add(x.FullName.Substring(path.Length+1).Replace('\\','/'),Digest(file));
                    }
                }
            }
            return map;
        }
        internal static Version Plugin(string dir) {
            try {
                var p=ReadFile(Path.Combine(dir,"plugin.json"));
                var side=ReadFile(Path.Combine(dir,@"sidecars\opening\sidecar.json"));
                string version=Value(p,"version");
                var args=side.TryGetValue("args",out var arg) ? arg as object[] : null;
                if(Value(p,"name")!=Id || version==null || !Regex.IsMatch(version,@"\A1\.[0-9]{1,6}\.[0-9]{1,6}\z") ||
                    Value(side,"command")!="node" || args==null || args.Length!=3 ||
                    (args[0] as string)!="--no-warnings" || (args[1] as string)!="main.mjs" ||
                    (args[2] as string)!=version) throw Unknown();
                return Version.Parse(version);
            } catch(Exception e) when(e is ArgumentException || e is InvalidOperationException ||
                 e is InvalidDataException || e is FileNotFoundException || e is DirectoryNotFoundException) { throw Unknown(); }
        }
    }

    public enum Edition { Voice, Effects }
    internal sealed class Payload {
        internal readonly Edition Kind;
        internal readonly Manifest Map;
        internal readonly long Bytes;
        private readonly string Resource;
        private const string Prefix=Files.Id+"/";
        private static readonly string[] Digests={
            "4e1c65e32d982914423c1c0437504f53030dee3ba1b7323faa3be4243c4e9287",
            "4bf2c5fd841711f066398ada414f969cd7656e4f8ffd37c6eb4b50b3c4dc0255"
        };
        internal static Problem Invalid() => new Problem("Z01","安装包校验未通过","请重新获取完整文件，并核对 SHA-256。不要继续使用此副本。");
        internal static Stream Embedded(string name) => typeof(Payload).Assembly.GetManifestResourceStream(name) ?? throw Invalid();
        internal Payload(Edition edition) {
            if (edition!=Edition.Voice && edition!=Edition.Effects) throw Invalid();
            Kind=edition; Resource=edition.ToString()+".zip";
            using(var s=Embedded(Resource)) {
                if(Files.Digest(s)!=Digests[(int)edition]) throw Invalid();
                s.Position=0;
                using(var zip=new ZipArchive(s,ZipArchiveMode.Read)) {
                    var met=zip.GetEntry("files.json") ?? throw Invalid();
                    Fields obj;
                    using(var st=met.Open()) obj=Files.ReadJson(st,met.Length);
                    var files=obj["files"] as Fields;
                    if(Files.Value(obj,"product")!=Files.Id || Files.Value(obj,"version")!=Files.Release ||
                        Files.Value(obj,"edition")!=(edition==Edition.Voice?"Trilingual":"Effects") ||
                        files==null || files.Count!=(edition==Edition.Voice?43:28)) throw Invalid();
                    Map=new Manifest(StringComparer.Ordinal);
                    foreach(var kv in files) {
                        string name=kv.Key;
                        if(name.Split('/').Any(x=>x.Length==0 || x=="." || x==".." ||
                            x.IndexOfAny(Path.GetInvalidFileNameChars())>=0 || x.TrimEnd(' ','.')!=x)) throw Invalid();
                        var item=zip.GetEntry(Prefix+name)??throw Invalid();
                        Bytes+=item.Length;
                        Map.Add(name,(string)kv.Value);
                    }
                    if(Bytes>512L*1024*1024) throw Invalid();
                }
            }
        }
        internal string LicenseText() {
            // Use the same verified edition-specific notices as the installed plugin.
            using(var raw=Embedded(Resource))
            using(var zip=new ZipArchive(raw,ZipArchiveMode.Read)) {
                string Notice(string name) {
                    var item=zip.GetEntry(Prefix+name) ?? throw Invalid();
                    if(!Map.ContainsKey(name) || item.Length<=0 || item.Length>128*1024) throw Invalid();
                    using(var input=item.Open())
                    using(var text=new StreamReader(input,new UTF8Encoding(false,true)))return text.ReadToEnd();
                }
                return "晨露 1.0.2  ·  "+(Kind==Edition.Voice?"三语版":"纯音效版")+"  ·  非官方同人插件\n"+
                    "游戏原声、美术和商标等由各自权利人保留权利。代码许可不涵盖第三方素材。\n\n"+
                    Notice("LICENSE")+"\n\n"+Notice("THIRD_PARTY_NOTICES.md")+
                    "\n\nRhineLabUI · 双环图形\n"+Notice("LICENSE-RhineLabUI.txt")+
                    "\n\nLeafVein\n"+Notice("LICENSE-LeafVein.txt");
            }
        }
        internal void Extract(string staging,Action<int> progress) {
            using(var raw=Embedded(Resource))
            using(var zip=new ZipArchive(raw,ZipArchiveMode.Read)) {
                long total=0;
                foreach(string n in Map.Keys) {
                    var item=zip.GetEntry(Prefix+n)??throw Invalid();
                    string dst=Path.Combine(staging,n.Replace('/','\\'));
                    Files.Folder(Path.GetDirectoryName(dst),true);
                    using(var input=item.Open())
                    using(var output=new FileStream(dst,FileMode.CreateNew,FileAccess.Write,FileShare.None,65536))
                        input.CopyTo(output);
                    total+=item.Length;
                    progress(10+(int)(60*total/Bytes));
                }
            }
            if(Files.Plugin(staging).ToString()!=Files.Release || !Files.Same(Files.HashTree(staging),Map)) throw Invalid();
        }
    }
}
