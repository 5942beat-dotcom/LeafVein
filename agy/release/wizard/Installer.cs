using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using Manifest = System.Collections.Generic.Dictionary<string,string>;

namespace MorningDew {
    public enum Phase { Absent, Running, Waiting, Connected, Panel }
    public interface IDesktop {
        DesktopInfo Inspect();
        bool Busy();
        void Start(DesktopInfo confirmed);
        Phase Probe(DateTime sinceUtc);
    }
    public sealed class DesktopInfo {
        public string Path, Version, Node;
        internal string OriginalPath;
        public bool Running, Managed;
        public Problem Issue;
        public bool Baseline => Version=="2.43.1" || Version=="2.43.1.0";
    }
    public sealed class Review {
        internal Payload Source;
        internal Preferences Choices;
        internal LocalPaths Paths;
        internal Manifest Original;
        internal Version Old;
        public DesktopInfo Host {get; internal set;}
        public Edition Selected => Source.Kind;
        public string EditionName => Selected==Edition.Voice?"三语版":"纯音效版";
        public string Previous => Old==null ? "尚未安装" : Old.ToString();
        public bool Same => Original!=null && Files.Same(Original,Source.Map);
        public bool Replace => Original!=null && !Same;
        public bool Migrating => Old!=null && Old>Version.Parse(Files.Release);
        public bool Switching => Replace && Old.ToString()==Files.Release &&
            Original.ContainsKey("media/zh/full.mp4")!=Source.Map.ContainsKey("media/zh/full.mp4");
        public long Space => (Source.Bytes+1048575L)/1048576L;
    }

    // Use the same target, guard and snapshot layout as the ZIP setup and Restore.cmd.
    public sealed class Installer {
        private readonly IDesktop desktop;
        private readonly string home;
        private const string Format="yyyyMMdd-HHmmss-fffffff";
        private const string Guard=@"Local\MorningDewInstall-rhinelab-dew";

        public Installer(string profile,IDesktop desktop) {
            if(String.IsNullOrEmpty(profile) || !Regex.IsMatch(profile,@"^[a-zA-Z]:\\")) throw Files.Unsafe();
            home=Path.GetFullPath(profile);
            this.desktop=desktop;
        }
        private static Mutex Exclusive() {
            var m=new Mutex(true,Guard,out bool created);
            if(created) return m;
            m.Dispose();
            throw new Problem("I02","另一项操作还在执行","请等另一个晨露安装或启动窗口完成，再重新检查。");
        }
        internal static Problem Busy() => new Problem("H02","Antigravity 仍在运行","先保存工作，右键单击系统托盘中的 Antigravity 图标并退出，再重新检查。向导不会关闭任何窗口。");
        private static Problem Changed() => new Problem("I03","检查后安装状态有变化","当前操作已停止。请重新检查版本和文件，再确认是否继续。");
        private void EnsureIdle() { if(desktop.Busy())throw Busy(); }
        // Pre-1.0 builds shipped higher numbers. Match the reviewed entry point,
        // never a version range that could also contain a future stable release.
        private static bool Legacy(Version version, Manifest map) {
            if(!map.TryGetValue("sidecars/opening/main.mjs",out var digest)) return false;
            switch(version.ToString()) {
                case "1.4.6": return digest=="83b5ff304fef45fc36ac42fc5e26ee649d0984f31d22121bb8e48998a6504564";
                case "1.4.7": return digest=="04506fe2e8cce45faf08d9bad2219e5ec04051cfb77d558fd4562a726a7f8a95" ||
                                      digest=="9ecd264a11183ad89be94a60d6443aaca24ed4134755564eb862cf2fdc9bc009";
                default: return false;
            }
        }
        private Manifest Installed(LocalPaths paths,out Version version) {
            string target=paths.Target;
            version=null;
            try { if(!Files.Folder(target))return null; }
            catch(Problem p) when(p.Code=="P06") {
                throw Files.Unsafe("rhinelab-dew 本身须是普通目录。请检查是否单独链接了插件，或有同名文件。");
            }
            version=Files.Plugin(target);
            var map=Files.HashTree(target);
            if(version>Version.Parse(Files.Release) && !Legacy(version,map))
                throw new Problem("I04","已装版本更新","已保留较新版本的晨露。请使用与其匹配的安装包。");
            return map;
        }
        private void CheckBeforeWrite(Review item) {
            string history=item.Paths.History,target=item.Paths.Target;
            try { Files.Folder(history); }
            catch(Problem p) when(p.Code=="P06") {
                throw Files.Unsafe("备份目录必须是普通目录，请检查是否被链接或同名文件占用。");
            }
            int max=item.Source.Map.Keys.Max(n=>n.Length);
            if(history.Length+max+54>=259 || target.Length+max+1>=259)
                throw new PathTooLongException();
            if(new DriveInfo(Path.GetPathRoot(target)).AvailableFreeSpace<item.Source.Bytes+4*1024*1024)
                throw Problem.NoSpace();
        }
        public Review Examine(Edition edition) {
            // Read-only: nothing is unpacked or installed in this step.
            var info=desktop.Inspect();
            var payload=new Payload(edition);
            var paths=LocalPaths.Inspect(home);
            var map=Installed(paths,out var old);
            var result=new Review{Paths=paths,Source=payload,Old=old,Original=map,Host=info};
            if(!result.Same) CheckBeforeWrite(result);
            return result;
        }
        private void Confirm(Review item) {
            if(!Files.Same(item.Original,Installed(item.Paths,out Version current)) || current!=item.Old)throw Changed();
        }
        private string ReserveBackup(Review item) {
            string history=item.Paths.History;
            DateTime stamp=DateTime.UtcNow;
            string last=new DirectoryInfo(history).EnumerateDirectories()
                .Select(x=>x.Name).Where(n=>Regex.IsMatch(n,@"\A[0-9]{8}-[0-9]{6}-[0-9]{7}-[a-f0-9]{8}\z"))
                .OrderByDescending(x=>x,StringComparer.Ordinal).FirstOrDefault();
            if(last!=null) {
                DateTime prior=DateTime.ParseExact(last.Substring(0,23),Format,CultureInfo.InvariantCulture);
                if(stamp<=prior)stamp=prior.AddTicks(1);
            }
            string dir=Path.Combine(history,stamp.ToString(Format,CultureInfo.InvariantCulture)+"-"+Guid.NewGuid().ToString("N").Substring(0,8));
            if(Files.Folder(dir))throw Changed();
            Files.Folder(dir,true);
            var record=new {product=Files.Id,version=item.Previous,reason="Install",files=item.Original};
            using(var outFile=new FileStream(Path.Combine(dir,"backup.json"),FileMode.CreateNew,FileAccess.Write,FileShare.None))
            using(var writer=new StreamWriter(outFile,new UTF8Encoding(true))) {
                writer.Write(new JavaScriptSerializer().Serialize(record));
                writer.Flush();
                outFile.Flush(true);
            }
            return Path.Combine(dir,Files.Id);
        }
        // Clean only a verified tree that we created. Unknown material must be preserved.
        private static void DiscardKnown(string root,Manifest expected) {
            try {
                if (!Files.Folder(root) || !Files.Same(Files.HashTree(root),expected))return;
                var dirs=new HashSet<string>();
                foreach(var item in expected) {
                    string file=Path.Combine(root,item.Key.Replace('/','\\'));
                    using(var s=Files.Open(file))
                        if(!String.Equals(Files.Digest(s),item.Value,StringComparison.OrdinalIgnoreCase))return;
                    File.Delete(file);
                    string parent=Path.GetDirectoryName(file);
                    while(parent!=root) {dirs.Add(parent);parent=Path.GetDirectoryName(parent);}
                }
                foreach(string dir in dirs.OrderByDescending(p=>p.Length)) if(Files.Folder(dir))Directory.Delete(dir,false);
                if(Files.Folder(root))Directory.Delete(root,false);
            } catch(Exception e) when(e is IOException || e is UnauthorizedAccessException || e is Problem) {
                // A failed cleanup must never overwrite or remove someone else's files.
            }
        }
        // Windows may report ERROR_ACCESS_DENIED when a reader has the last
        // extracted file open without delete sharing. Keep the install guard.
        // Apply the same bounded budget to re-reading a temporarily locked file.
        void MoveSnapshot(Review item,string source,string destination,Manifest expected,bool forward) {
            try {
                Files.OnSharingConflict(attempt=>{
                    using(var route=attempt>0 || !forward ? item.Paths.Acquire():null) {
                        if(route!=null) {
                            if(!Files.Folder(Path.GetDirectoryName(destination)) || Files.Folder(destination) ||
                               !Files.Same(Files.HashTree(source),expected))throw Changed();
                            if(forward)EnsureIdle();
                        }
                        Directory.Move(source,destination);
                    }
                });
            } catch(IOException e) when(Files.Busy(e)) {
                throw new Problem("P03","安装目录仍被占用或访问受限","请检查目录权限，关闭占用插件文件的程序，再重新检查。");
            }
        }
        public void Install(Review item,Action<int> progress) {
            if(item==null || item.Source==null)throw Changed();
            if(item.Host.Issue!=null)throw item.Host.Issue;
            if(item.Host.Running && !item.Same)throw Busy();
            using(var m=Exclusive()) {
                try {
                    using(var directories=item.Paths.Acquire()) {
                        string plugins=item.Paths.Plugins, target=item.Paths.Target, history=item.Paths.History;
                        Confirm(item);
                        var edits=item.Choices?.Changed==true?item.Choices:null;
                        if(item.Same && edits==null)return;
                        EnsureIdle();
                        edits?.Confirm();
                        if(item.Same) {
                            edits.Save();
                            return;
                        }
                        CheckBeforeWrite(item);
                        string staging=Path.Combine(history,"staging-"+Guid.NewGuid().ToString("N"));
                        if(Files.Folder(staging))throw Changed();
                        Files.Folder(staging,true);
                        bool movedOld=false, movedNew=false;
                        string backup=null;
                        try {
                            progress(6);
                            item.Source.Extract(staging,progress);
                            progress(75);
                            Files.Folder(plugins,true);
                            Confirm(item);
                            EnsureIdle();
                            if(item.Original!=null) {
                                backup=ReserveBackup(item);
                                MoveSnapshot(item,target,backup,item.Original,true);
                                movedOld=true;
                                if(!Files.Same(Files.HashTree(backup),item.Original))throw Changed();
                            }
                            progress(85);
                            EnsureIdle();
                            if(!Files.Folder(plugins) || !Files.Folder(staging))throw Files.Unsafe();
                            MoveSnapshot(item,staging,target,item.Source.Map,true);
                            movedNew=true;
                            progress(92);
                            if(!Files.Same(Installed(item.Paths,out _),item.Source.Map))throw Payload.Invalid();
                            if(edits!=null) {
                                progress(98);
                                EnsureIdle();
                                edits.Save();
                            }
                        } catch(Exception e) {
                            try {
                                if(movedNew) {
                                    if(!Files.Folder(target) || !Files.Folder(history)) throw Changed();
                                    MoveSnapshot(item,target,staging,item.Source.Map,false);
                                }
                                if(movedOld) {
                                    if(!Files.Folder(plugins) || !Files.Folder(backup))throw Changed();
                                    MoveSnapshot(item,backup,target,item.Original,false);
                                    if(!Files.Same(Files.HashTree(target),item.Original))throw Changed();
                                }
                            } catch {
                                throw new Problem("I07","安装中断，请保留备份","无法确认原目录已复原。请勿重复安装。保留插件文件及本次安装位置说明中的备份目录。");
                            }
                            DiscardKnown(staging,item.Source.Map);
                            if(movedOld) {
                                Problem reason=Problem.Describe(e);
                                throw new Problem(reason.Code,reason.Message+"，原版已放回",reason.Remedy);
                            }
                            throw;
                        }
                        progress(100);
                    }
                } finally {m.ReleaseMutex();}
            }
        }
        public DateTime Launch(Review item,bool accepted) {
            if(!accepted || item==null || item.Host.Managed)
                throw new Problem("L01","尚未授权本次启动","请继续使用原入口，或核对本机调试说明。");
            if(item.Host.Issue!=null)throw item.Host.Issue;
            using(var m=Exclusive()) {
                try {
                    using(var directories=item.Paths.Acquire()) {
                        EnsureIdle();
                        if(!Files.Same(Installed(item.Paths,out _),item.Source.Map))throw Changed();
                        DateTime since=DateTime.UtcNow;
                        desktop.Start(item.Host);
                        return since;
                    }
                } finally {m.ReleaseMutex();}
            }
        }
        public Phase CheckStatus(DateTime since) => desktop.Probe(since);
    }
}
