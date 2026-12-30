using System;
using System.Collections.Generic;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;

namespace LeafVein {
    // A portable folder never contains a pointer to this user's machine.
    // Only the installed host knows how to find the local recovery journal.
    internal sealed class UpdateImage {
        public string Version {get;set;}
        public string Entry {get;set;}
        public string Folder {get;set;}
        public string FileHash {get;set;}
        public string Tree {get;set;}
    }

    internal sealed class UpdateRun {
        public string Run {get;set;}
        public string Format {get;set;}
        public string Entry {get;set;}
        public string Folder {get;set;}
        public string Version {get;set;}
        public bool Isolated {get;set;}
    }

    internal sealed class UpdatePlan {
        public string Id {get;set;}
        public string Phase {get;set;}
        public string Format {get;set;}
        public string Edition {get;set;}
        public bool Isolated {get;set;}
        public string Prior {get;set;}
        public string Proof {get;set;}
        public string Signature {get;set;}
        public string HelperHash {get;set;}
        public UpdateImage Previous {get;set;}
        public UpdateImage Candidate {get;set;}
        public string Trial {get;set;}

        internal bool Portable {get{return Format=="zip";}}
        internal string Beside(string purpose) {
            if (!Portable || (purpose!="next" && purpose!="old" && purpose!="held"))
                throw new InvalidDataException();
            var parent=Directory.GetParent(Previous.Folder);
            if (parent==null) throw new InvalidDataException();
            string path=Path.Combine(parent.FullName,".LeafVein-"+Id+"-"+purpose);
            Launcher.CheckPath(path);
            return path;
        }
    }

    internal sealed class UpdateBinding {
        public string Id {get;set;}
        public string Hash {get;set;}
    }

    internal sealed class UpdateStore {
        const int Limit=1024*1024;
        internal const string HelperName="LeafVein-Recover.exe";
        readonly string root;
        readonly Func<byte[],byte[],byte[]> protect,unprotect;
        readonly JavaScriptSerializer json=new JavaScriptSerializer {MaxJsonLength=Limit,RecursionLimit=8};
        static readonly UTF8Encoding Utf8=new UTF8Encoding(false,true);

        internal UpdateStore(string home):this(home,
            (plain,entropy)=>ProtectedData.Protect(plain,entropy,DataProtectionScope.CurrentUser),
            (sealedData,entropy)=>ProtectedData.Unprotect(sealedData,entropy,DataProtectionScope.CurrentUser)) {}

        // Tests use an ephemeral, isolated vault. There is no environment or
        // command line option to change what the production host trusts.
        internal UpdateStore(string home,Func<byte[],byte[],byte[]> seal,Func<byte[],byte[],byte[]> open) {
            root=Path.Combine(Canonical(home),"updates-v2",DesktopHost.Edition);
            protect=seal;
            unprotect=open;
        }
        internal static bool Same(string a,string b) {
            return String.Equals(a,b,StringComparison.OrdinalIgnoreCase);
        }
        internal static string Canonical(string value) {
            if (String.IsNullOrEmpty(value) || value.Length<4 || value[1]!=':' || value[2]!='\\' ||
                value.IndexOf(':',2)>=0 || value.EndsWith("\\",StringComparison.Ordinal) ||
                !Same(Path.GetFullPath(value),value)) throw new InvalidDataException();
            Launcher.CheckPath(value);
            return value;
        }
        internal static bool ValidId(string id) {
            return id!=null && Regex.IsMatch(id,@"\A[a-f0-9]{32}\z");
        }
        internal static string Key(string value) {
            using (var sha=SHA256.Create()) {
                return BitConverter.ToString(sha.ComputeHash(Utf8.GetBytes(Canonical(value).ToUpperInvariant())))
                    .Replace("-","").ToLowerInvariant();
            }
        }
        internal string Folder(string id) {
            if (!ValidId(id)) throw new InvalidDataException();
            return Canonical(Path.Combine(root,id));
        }
        internal string Helper(string id) {
            return Canonical(Path.Combine(Folder(id),HelperName));
        }
        internal string NewFolder(string id) {
            var path=Folder(id);
            if (Directory.Exists(path) || File.Exists(path)) throw new IOException();
            Directory.CreateDirectory(path);
            return Canonical(path);
        }
        byte[] Entropy(string path) {
            return Utf8.GetBytes("LeafVein/updates-v2/"+Key(path));
        }
        T Load<T>(string path) where T:class {
            Canonical(path);
            if (!File.Exists(path)) return null;
            using (var file=UpdateTree.OpenRegular(path,false)) {
                if (file.Length<=0 || file.Length>Limit) throw new InvalidDataException();
                byte[] data=new byte[(int)file.Length];
                for (int n=0;n<data.Length;) {
                    int read=file.Read(data,n,data.Length-n);
                    if (read==0) throw new EndOfStreamException();
                    n+=read;
                }
                T result=json.Deserialize<T>(Utf8.GetString(unprotect(data,Entropy(path))));
                if (result==null) throw new InvalidDataException();
                return result;
            }
        }
        void Save(string path,object value,Action beforePublish=null) {
            Canonical(path);
            byte[] data=protect(Utf8.GetBytes(json.Serialize(value)),Entropy(path));
            if (data.Length==0 || data.Length>Limit) throw new InvalidDataException();
            var parent=Path.GetDirectoryName(path);
            Directory.CreateDirectory(parent);
            var temp=Canonical(Path.Combine(parent,Guid.NewGuid().ToString("N")+".writing"));
            using (var file=new FileStream(temp,FileMode.CreateNew,FileAccess.Write,FileShare.None)) {
                file.Write(data,0,data.Length);
                file.Flush(true);
            }
            try {
                if (beforePublish!=null) beforePublish();
                if (File.Exists(Canonical(path))) File.Replace(temp,path,null);
                else File.Move(temp,path);
            } finally { if (File.Exists(temp)) File.Delete(Canonical(temp)); }
        }

        // The dialog, original launcher and recovery program are independent
        // processes. Never wait on the UI, network or client inside this lock.
        internal T Change<T>(Func<T> change) {
            using(var gate=new Mutex(false,@"Local\LeafVein.Update."+Key(root))) {
                bool held=false;
                try {
                    try {held=gate.WaitOne(3000);} catch(AbandonedMutexException) {held=true;}
                    if (!held) throw new IOException("更新状态正在变化，请稍后再试。");
                    return change();
                } finally {if (held) gate.ReleaseMutex();}
            }
        }
        internal void Current(UpdatePlan expected) {
            if (!IsCurrent(expected)) throw new InvalidDataException();
            var current=Read(expected.Id);
            if(current.Phase!=expected.Phase || current.Trial!=expected.Trial) throw new InvalidDataException();
        }

        // The run belongs to a verified renderer and the actual package used
        // for that run. An extracted launcher still updates the outer EXE.
        internal void Remember(UpdateRun run) {
            if (!ValidId(run.Run)) throw new InvalidDataException();
            if (run.Format=="exe") Save(Path.Combine(root,"source-"+Key(run.Folder)),run);
            Save(Path.Combine(root,"owner"),run);
        }
        internal UpdateRun Original(string package) {
            var source=Load<UpdateRun>(Path.Combine(root,"source-"+Key(package)));
            if (source!=null && (source.Format!="exe" || !Same(source.Folder,package)))
                throw new InvalidDataException();
            return source;
        }
        internal UpdateRun Owner(string token,string package) {
            var current=Load<UpdateRun>(Path.Combine(root,"owner"));
            if (!ValidId(token) || current==null || current.Run!=token ||
                current.Version!=DesktopHost.Version || !Same(current.Folder,package) ||
                (current.Format!="zip" && current.Format!="exe")) throw new InvalidDataException();
            Canonical(current.Entry);
            return current;
        }

        internal UpdatePlan Read(string id) {
            var result=Load<UpdatePlan>(Path.Combine(Folder(id),"state"));
            if (result==null || result.Id!=id || result.Edition!=DesktopHost.Edition ||
                (result.Format!="exe" && result.Format!="zip") ||
                result.Previous==null || result.Candidate==null) throw new InvalidDataException();
            Canonical(result.Previous.Entry);
            Canonical(result.Candidate.Entry);
            Canonical(result.Previous.Folder);
            if (result.Candidate.Folder!=null) Canonical(result.Candidate.Folder);
            if (result.Prior!=null && !ValidId(result.Prior)) throw new InvalidDataException();
            if (result.Portable && (!Same(result.Previous.Entry,result.Candidate.Entry) ||
                !Same(result.Previous.Folder,result.Candidate.Folder) ||
                !Same(result.Previous.Entry,Path.Combine(result.Previous.Folder,"LeafVein.exe"))))
                throw new InvalidDataException();
            return result;
        }

        internal void Write(UpdatePlan plan,string phase) {
            string previous=plan.Phase;
            plan.Phase=phase;
            try {Save(Path.Combine(Folder(plan.Id),"state"),plan);}
            catch {plan.Phase=previous;throw;}
        }
        string Index {get{return Path.Combine(root,"entries");}}
        string Replica {get{return Path.Combine(root,"entries.recovery");}}
        Dictionary<string,UpdateBinding> ReadIndex(string file) {
            var entries=Load<Dictionary<string,UpdateBinding>>(file);
            if (entries==null) return null;
            foreach (var row in entries) {
                if (row.Value==null || !ValidId(row.Value.Id) ||
                    !Regex.IsMatch(row.Key,@"\A[a-f0-9]{64}\z") ||
                    !Regex.IsMatch(row.Value.Hash??"", @"\A[a-f0-9]{64}\z"))
                    throw new InvalidDataException();
            }
            return entries;
        }
        // The replica is sealed separately for its own path. Retire the
        // superseded replica before changing the authoritative bindings.
        // A crash can leave one good index, never an older fallback able
        // to resurrect a cancelled update. No package or profile is copied.
        void Mirror(Dictionary<string,UpdateBinding> entries) {
            try { Save(Replica,entries); }
            catch (IOException) {} // primary committed; retry at next read
            catch (UnauthorizedAccessException) {}
        }
        void Publish(Dictionary<string,UpdateBinding> entries) {
            Save(Index,entries,()=>{
                if (File.Exists(Canonical(Replica))) {
                    using (UpdateTree.OpenRegular(Replica,false)) {}
                    File.Delete(Replica);
                }
            });
            Mirror(entries);
        }
        Dictionary<string,UpdateBinding> Entries() {
            return Change(()=>{
                var primary=Canonical(Index);
                var recovery=Canonical(Replica);
                Dictionary<string,UpdateBinding> current=null;
                bool damaged=false;
                try { current=ReadIndex(primary); }
                catch (InvalidDataException) {damaged=true;}
                catch (CryptographicException) {damaged=true;}
                catch (ArgumentException) {damaged=true;}
                catch (InvalidOperationException) {damaged=true;}
                if (current!=null) {
                    if (!File.Exists(recovery)) Mirror(current);
                    return current;
                }
                var copy=ReadIndex(recovery);
                if (copy==null) {
                    if (damaged || Directory.Exists(primary) || Directory.Exists(recovery))
                        throw new InvalidDataException("更新入口记录无法读取，请保留程序目录和恢复文件。");
                    return new Dictionary<string,UpdateBinding>();
                }
                // Never replace a linked or inaccessible file. A recovered
                // binding still goes through Read, file hashes and Verify.
                if (damaged) using (UpdateTree.OpenRegular(primary,false)) {}
                Save(primary,copy);
                return copy;
            });
        }
        internal UpdatePlan Find(string image) {
            if (!Directory.Exists(root)) return null;
            UpdateBinding binding;
            if (!Entries().TryGetValue(Key(image),out binding)) return null;
            var plan=Read(binding.Id);
            // An unregistered copy of the old EXE must not follow another
            // download's update. A replaced file at the same path is foreign.
            string actual=UpdateTree.HashFile(image,false);
            if (binding.Hash!=actual && !(plan.Portable && Same(plan.Candidate.Entry,image) &&
                (actual==plan.Candidate.FileHash || actual==plan.Previous.FileHash))) return null;
            return plan;
        }
        internal void Register(UpdatePlan plan) {
            var index=Entries();
            string key=Key(plan.Previous.Entry);
            UpdateBinding prior;
            if (index.TryGetValue(key,out prior) && prior.Id!=plan.Id) {
                var before=Read(prior.Id);
                if (prior.Id!=plan.Prior || (before.Phase!="confirmed" && before.Phase!="restored")) throw new IOException();
                var chosen=before.Phase=="confirmed"?before.Candidate:before.Previous;
                if (!Same(chosen.Entry,plan.Previous.Entry) || chosen.FileHash!=plan.Previous.FileHash)
                    throw new InvalidDataException();
                foreach(var link in index.Values) if(link.Id==before.Id) link.Id=plan.Id;
            }
            Action<string,string> bind=(location,hash)=>{
                string alias=Key(location);
                UpdateBinding current;
                if (index.TryGetValue(alias,out current) && current.Id!=plan.Id) throw new InvalidDataException();
                index[alias]=new UpdateBinding {Id=plan.Id,Hash=hash};
            };
            bind(plan.Previous.Entry,plan.Previous.FileHash);
            if (!plan.Portable) {
                string inner=Path.Combine(plan.Previous.Folder,"LeafVein.exe");
                bind(inner,UpdateTree.HashFile(inner,false));
                bind(plan.Candidate.Entry,plan.Candidate.FileHash);
                if (plan.Candidate.Folder!=null) {
                    inner=Path.Combine(plan.Candidate.Folder,"LeafVein.exe");
                    bind(inner,UpdateTree.HashFile(inner,false));
                }
            }
            Publish(index);
        }
        // Cancel only a not-yet-activated request. Reattach all original
        // aliases to their prior plan so its rollback option remains available.
        internal void Detach(UpdatePlan plan) {
            Current(plan);
            if (plan.Phase!="ready") throw new InvalidDataException();
            var index=Entries();
            var remove=new List<string>();
            string candidate=plan.Portable ? null : Key(plan.Candidate.Entry);
            foreach(var entry in index) {
                if(entry.Value.Id!=plan.Id) continue;
                if(plan.Prior==null || candidate==entry.Key) remove.Add(entry.Key);
                else entry.Value.Id=plan.Prior;
            }
            foreach(string key in remove) index.Remove(key);
            Publish(index);
        }
        internal bool IsCurrent(UpdatePlan plan) {
            UpdateBinding binding;
            return Entries().TryGetValue(Key(plan.Previous.Entry),out binding)&&binding.Id==plan.Id;
        }
    }
}
