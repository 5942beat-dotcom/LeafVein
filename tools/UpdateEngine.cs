using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using LeafCore;

namespace LeafVein {
    // No UI, network or account operations. All mutations are under the
    // host's per-user update gate. Only the external recovery copy switches
    // directories after the launcher and the verified client have exited.
    internal sealed class UpdateEngine {
        readonly UpdateStore store;
        readonly string publicKey;
        readonly Func<bool,bool> idle;
        readonly Func<string,long> available;
        readonly Action<string> observe;
        const long MiB=1024*1024;
        internal UpdateEngine(UpdateStore store,string key,Func<bool,bool> idle,
            Func<string,long> available,Action<string> observe) {
            this.store=store;
            publicKey=key;
            this.idle=idle;
            this.available=available;
            this.observe=observe;
        }
        static void Require(bool condition) {
            if (!condition) throw new InvalidDataException("无法确认版本、文件或原入口，已停止更新。");
        }
        void Step(string name) { if (observe!=null) observe(name); }
        internal UpgradeManifest Inspect(byte[] data,byte[] signature,string format) {
            var result=UpgradeManifest.VerifyOffer(data,signature,publicKey,"codex",DesktopHost.Edition,format);
            Require(result.Size<=1024*MiB && result.InstalledSize<=1024*MiB);
            return result;
        }
        internal UpgradeManifest Verify(UpdatePlan plan) {
            var offer=Inspect(Convert.FromBase64String(plan.Proof),Convert.FromBase64String(plan.Signature),plan.Format);
            Require(offer.IsNewerThan(plan.Previous.Version) && offer.Version==plan.Candidate.Version &&
                offer.TreeHash==plan.Candidate.Tree && (plan.Portable || (offer.Hash==plan.Candidate.FileHash &&
                UpdateStore.Same(plan.Candidate.Entry,Path.Combine(store.Folder(plan.Id),offer.FileName)))));
            return offer;
        }
        internal static void VerifyMetadata(string folder,string version) {
            var path=Path.Combine(folder,"LeafVein.build.json");
            using (var input=UpdateTree.OpenRegular(path,false))
            using (var reader=new StreamReader(input,new UTF8Encoding(false,true),false)) {
                Require(input.Length>0 && input.Length<=32768);
                var json=new JavaScriptSerializer {MaxJsonLength=32768,RecursionLimit=8};
                var info=json.DeserializeObject(reader.ReadToEnd()) as System.Collections.Generic.Dictionary<string,object>;
                Require(info!=null && Object.Equals(info["schema"],1) && Object.Equals(info["version"],version) &&
                    Object.Equals(info["edition"],DesktopHost.Edition) && Object.Equals(info["host"],"codex") &&
                    Object.Equals(info["architecture"],"x64"));
            }
        }
        static void ProgramFile(string path,string version,string hash,bool exclusive) {
            Require(UpdateTree.HashFile(path,exclusive)==hash);
            var file=FileVersionInfo.GetVersionInfo(path);
            Require(file.ProductVersion==version && file.ProductName=="LeafVein");
        }
        static void Folder(string path,UpdateImage expected,bool exclusive) {
            Require(UpdateTree.Fingerprint(path,exclusive)==expected.Tree);
            VerifyMetadata(path,expected.Version);
        }
        void Space(UpdateRun run,string storage,UpgradeManifest offer) {
            // ZIP stays on its original volume. Retaining the previous tree
            // is a rename; the new expanded tree is the additional cost.
            string data=Path.GetPathRoot(storage);
            string target=run.Format=="zip"?Path.GetPathRoot(run.Folder):data;
            long transfer=offer.Size+32*MiB;
            long expand=(run.Format=="zip"?offer.InstalledSize:Math.Max(offer.Size,offer.InstalledSize))+32*MiB;
            if (UpdateStore.Same(data,target) ? available(data)<transfer+expand :
                available(data)<transfer || available(target)<expand)
                throw new IOException("没有足够的空间保留原版并准备新版本。");
        }

        internal UpdatePlan Stage(UpdateRun run,byte[] data,byte[] signature,
            Action<UpgradeManifest,Stream> transfer,CancellationToken token) {
            token.ThrowIfCancellationRequested();
            Require(run!=null && (run.Format=="zip"||run.Format=="exe") && run.Version==DesktopHost.Version);
            var offer=Inspect(data,signature,run.Format);
            Require(offer.IsNewerThan(run.Version));
            bool portable=run.Format=="zip";
            string image=Path.Combine(run.Folder,"LeafVein.exe");
            Require(UpdateStore.Same(typeof(Launcher).Assembly.Location,image) && DesktopHost.Format=="zip" &&
                (portable ? UpdateStore.Same(run.Entry,image) : !UpdateStore.Same(run.Entry,image)));
            var previous=store.Find(run.Entry);
            Require(previous==null || previous.Phase=="confirmed" || previous.Phase=="restored");
            var plan=new UpdatePlan {Id=Guid.NewGuid().ToString("N"), Format=run.Format,
                Edition=DesktopHost.Edition,Isolated=run.Isolated,Prior=previous==null?null:previous.Id,
                Proof=Convert.ToBase64String(data),Signature=Convert.ToBase64String(signature),
                Previous=new UpdateImage {Version=run.Version,Entry=run.Entry,Folder=run.Folder},
                Candidate=new UpdateImage {Version=offer.Version,Tree=offer.TreeHash}
            };
            string storage=store.Folder(plan.Id);
            Space(run,storage,offer);
            VerifyMetadata(run.Folder,run.Version);
            plan.Previous.Tree=UpdateTree.Current(run.Folder);
            plan.Previous.FileHash=UpdateTree.HashFile(run.Entry,false);
            ProgramFile(run.Entry,run.Version,plan.Previous.FileHash,false);
            if (portable) {
                Require(!storage.StartsWith(run.Folder+"\\",StringComparison.OrdinalIgnoreCase));
                foreach(var part in new[]{"next","old","held"}) Empty(plan.Beside(part));
            }
            token.ThrowIfCancellationRequested();
            store.NewFolder(plan.Id);
            bool registered=false;
            try {
                string payload=UpdateStore.Canonical(Path.Combine(storage,offer.FileName));
                // This writable temporary file disappears even if the worker
                // is cancelled or terminated. Rewind for verification, then
                // expose the same handle as a read-only stream to the parser.
                string scratch=UpdateStore.Canonical(Path.Combine(storage,"download.partial"));
                using (var file=new FileStream(scratch,FileMode.CreateNew,FileAccess.ReadWrite,FileShare.None,
                    65536,FileOptions.DeleteOnClose)) {
                    transfer(offer,file);
                    token.ThrowIfCancellationRequested();
                    file.Flush(true);
                    file.Position=0;
                    using(var input=new FileStream(file.SafeFileHandle,FileAccess.Read,65536)) {
                        offer.CheckFile(input);
                        token.ThrowIfCancellationRequested();
                        input.Position=0;
                        if (portable) {
                            string name=Path.GetFileNameWithoutExtension(offer.FileName);
                            string next=plan.Beside("next");
                            Require(UpdateTree.ExpandedSize(input,name)==offer.InstalledSize);
                            input.Position=0;
                            UpdateTree.ExtractChecked(input,name,next,offer.TreeHash);
                            plan.Candidate.Folder=run.Folder;
                            plan.Candidate.Entry=run.Entry;
                            VerifyMetadata(next,offer.Version);
                            var nextExe=Path.Combine(next,"LeafVein.exe");
                            plan.Candidate.FileHash=UpdateTree.HashFile(nextExe,false);
                            ProgramFile(nextExe,offer.Version,plan.Candidate.FileHash,false);
                        } else {
                            UpdateTree.CopyNew(input,payload);
                            plan.Candidate.Entry=payload;
                            plan.Candidate.FileHash=offer.Hash;
                            ProgramFile(payload,offer.Version,offer.Hash,false);
                        }
                    }
                }
                Verify(plan);
                token.ThrowIfCancellationRequested();
                string helper=store.Helper(plan.Id);
                string helperHash=UpdateTree.HashFile(image,false);
                using(var source=UpdateTree.OpenRegular(image,false)) UpdateTree.CopyNew(source,helper);
                plan.HelperHash=helperHash;
                ProgramFile(helper,run.Version,plan.HelperHash,false);
                store.Change(()=>{
                    token.ThrowIfCancellationRequested();
                    if(previous!=null) store.Current(previous);
                    store.Write(plan,"ready");
                    store.Register(plan);
                    registered=true;
                    return true;
                });
                return plan;
            } finally {
                if(!registered) DiscardAttempt(plan);
            }
        }

        // Cleanup must never change the chosen version or mask the original
        // error. New files are transactional until closed. After that,
        // changed or busy files must be left in place.
        void DiscardAttempt(UpdatePlan plan) {
            try {
                if(plan.Candidate.Entry!=null) {
                    if(plan.Portable) UpdateTree.DiscardNext(plan.Beside("next"),plan.Candidate.Tree);
                    else UpdateTree.DiscardFile(plan.Candidate.Entry,plan.Candidate.FileHash);
                }
                if(plan.HelperHash!=null) UpdateTree.DiscardFile(store.Helper(plan.Id),plan.HelperHash);
                string folder=store.Folder(plan.Id);
                string state=Path.Combine(folder,"state");
                if(File.Exists(state) && store.Read(plan.Id).Phase=="ready" && !store.IsCurrent(plan))
                    File.Delete(UpdateStore.Canonical(state));
                Directory.Delete(folder,false);
            } catch (IOException) {} catch (UnauthorizedAccessException) {} catch (InvalidDataException) {}
        }
        internal void Cancel(UpdatePlan plan) {
            store.Change(()=>{store.Detach(plan);return true;});
            DiscardAttempt(plan);
        }
        static void Empty(string path) {
            Require(!Directory.Exists(path) && !File.Exists(path));
        }
        static void Move(string from,string to,UpdateImage expected) {
            // Every source and destination is canonical and on the same
            // volume. Never replace an existing folder, even during recovery.
            UpdateStore.Canonical(from);
            UpdateStore.Canonical(to);
            Require(UpdateStore.Same(Path.GetDirectoryName(from),Path.GetDirectoryName(to)));
            Empty(to);
            Folder(from,expected,true);
            Directory.Move(from,to);
            Folder(to,expected,false);
        }
        internal bool Idle(UpdatePlan plan) {
            bool free=idle(plan.Isolated);
            return SessionRules.Prepared(true,true,free?OwnerState.Absent:OwnerState.Unknown,
                free?OwnerState.Absent:OwnerState.Unknown,free)==UpgradeStep.Activate;
        }
        static bool PreviousAvailable(UpdatePlan plan) {
            try {
                string dir=plan.Portable?plan.Beside("old"):plan.Previous.Folder;
                string entry=plan.Portable?Path.Combine(dir,"LeafVein.exe"):plan.Previous.Entry;
                ProgramFile(entry,plan.Previous.Version,plan.Previous.FileHash,false);
                Folder(dir,plan.Previous,false);
                return true;
            } catch (InvalidDataException) {return false;}
              catch (IOException) {return false;}
              catch (UnauthorizedAccessException) {return false;}
        }
        internal bool RequestRollback(UpdatePlan plan) {
            return store.Change(()=>{
                store.Current(plan);
                if (plan.Phase=="restored" || plan.Phase=="undo" || plan.Phase=="revert") return true;
                // A voluntary restore must not strand an intact candidate, even
                // while sign-in is pending. Keep the exact prior confirmation
                // state across an interruption; a trial is never promoted here.
                if (plan.Phase=="revert-login" || plan.Phase=="revert-trial") return true;
                if (plan.Phase=="confirmed" || plan.Phase=="login" || plan.Phase=="trial") {
                    if (!PreviousAvailable(plan)) return false;
                    store.Write(plan,plan.Phase=="confirmed"?"revert":"revert-"+plan.Phase);
                    return true;
                }
                Require(plan.Phase=="ready" || plan.Phase=="moving" || plan.Phase=="failed");
                store.Write(plan,"undo");
                return true;
            });
        }

        // Before and after each rename, the state is recoverable from the
        // actual file trees. A crash never grants permission to overwrite one.
        internal string Advance(UpdatePlan plan) {
            return store.Change(()=>AdvanceLocked(plan));
        }
        string AdvanceLocked(UpdatePlan plan) {
            store.Current(plan);
            string helper=store.Helper(plan.Id);
            Require(UpdateStore.Same(typeof(Launcher).Assembly.Location,helper));
            ProgramFile(helper,plan.Previous.Version,plan.HelperHash,false);
            if (!Idle(plan)) return "wait";
            if (plan.Phase=="revert" || plan.Phase=="revert-login" || plan.Phase=="revert-trial") {
                // A deferred request can outlive the old file. Never use
                // this fallback after a failed boot or an incomplete swap.
                string resume=plan.Phase=="revert"?"confirmed":plan.Phase.Substring("revert-".Length);
                try {return Rollback(plan);}
                catch (InvalidDataException) {}
                catch (IOException) {}
                catch (UnauthorizedAccessException) {}
                VerifiedEntry(plan,true);
                store.Write(plan,resume);
                return "kept";
            }
            if (plan.Phase=="undo" || plan.Phase=="failed") return Rollback(plan);
            Require(plan.Phase=="ready" || plan.Phase=="moving");
            Verify(plan);
            if (plan.Phase=="ready") {
                // Recheck immutable content, space-independent file locks and
                // both signed identities, including a package moved on disk.
                ProgramFile(plan.Previous.Entry,plan.Previous.Version,plan.Previous.FileHash,true);
                Folder(plan.Previous.Folder,plan.Previous,true);
                if (plan.Portable) {
                    Empty(plan.Beside("old"));
                    Empty(plan.Beside("held"));
                    Folder(plan.Beside("next"),plan.Candidate,true);
                } else ProgramFile(plan.Candidate.Entry,plan.Candidate.Version,plan.Candidate.FileHash,true);
                if (!Idle(plan)) return "wait";
                store.Write(plan,"moving");
                Step("moving");
            }
            if (plan.Portable) {
                string root=plan.Previous.Folder, next=plan.Beside("next"), prior=plan.Beside("old");
                if (!Directory.Exists(prior)) {
                    Folder(next,plan.Candidate,true);
                    Move(root,prior,plan.Previous);
                    Step("old-away");
                }
                Folder(prior,plan.Previous,true);
                if (!Directory.Exists(root)) {
                    Move(next,root,plan.Candidate);
                    Step("new-in-place");
                }
                Empty(next);
                Folder(root,plan.Candidate,true);
            }
            ProgramFile(plan.Candidate.Entry,plan.Candidate.Version,plan.Candidate.FileHash,true);
            plan.Trial=Guid.NewGuid().ToString("N");
            store.Write(plan,"trial");
            Step("trial");
            return "trial";
        }
        string Rollback(UpdatePlan plan) {
            string root=plan.Previous.Folder;
            if (plan.Portable && Directory.Exists(plan.Beside("old"))) {
                string prior=plan.Beside("old");
                Folder(prior,plan.Previous,true);
                if (Directory.Exists(root)) {
                    Move(root,plan.Beside("held"),plan.Candidate);
                    Step("held");
                }
                Move(prior,root,plan.Previous);
                Step("restored");
            }
            Folder(root,plan.Previous,true);
            ProgramFile(plan.Previous.Entry,plan.Previous.Version,plan.Previous.FileHash,true);
            store.Write(plan,"restored");
            return "restored";
        }
        internal void Report(UpdatePlan plan,string token,string folder,string result) {
            store.Change(()=>{ReportLocked(plan,token,folder,result);return true;});
        }
        void ReportLocked(UpdatePlan plan,string token,string folder,string result) {
            store.Current(plan);
            Require((plan.Phase=="trial" || plan.Phase=="login") &&
                UpdateStore.ValidId(token) && token==plan.Trial && DesktopHost.Version==plan.Candidate.Version);
            Verify(plan);
            // Both host adapters only emit unsaved after the renderer
            // has passed the same readiness checks as active.
            bool active=result=="active" || result=="reused" || result=="unsaved";
            bool pending=result=="pending" || result=="waiting";
            if (!active && !pending) {
                store.Write(plan,"failed");
                return;
            }
            if (plan.Portable || plan.Candidate.Folder!=null) Require(UpdateStore.Same(plan.Candidate.Folder,folder));
            Folder(folder,plan.Candidate,false);
            plan.Candidate.Folder=folder;
            store.Register(plan);
            var observed=SessionRules.Observe(active?"active":"pending",true,active);
            var outcome=SessionRules.Trial(true,OwnerState.Ours,observed,false);
            store.Write(plan,outcome==UpgradeStep.Confirm?"confirmed":"login");
            Step(plan.Phase);
        }

        internal string VerifiedEntry(UpdatePlan plan,bool candidate) {
            if (candidate) Verify(plan);
            UpdateImage image=candidate?plan.Candidate:plan.Previous;
            ProgramFile(image.Entry,image.Version,image.FileHash,false);
            if (image.Folder!=null) Folder(image.Folder,image,false);
            return image.Entry;
        }
    }
}
