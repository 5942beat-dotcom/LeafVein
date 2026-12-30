using System;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Collections.Generic;
using System.Threading;
using MorningDew;

partial class Tests {
    static Dictionary<string,string> Map(string root) => Directory.GetFiles(root,"*",SearchOption.AllDirectories)
        .ToDictionary(s=>s.Substring(root.Length+1).Replace('\\','/'),Hash);
    static bool Matches(Dictionary<string,string> x,Dictionary<string,string> y) =>
        x.Count==y.Count && x.All(e=>y.TryGetValue(e.Key,out var v) && e.Value==v);
    static Problem Expect(string code, Action call) {
        try{call();}
        catch(Exception e) {
            var p=Problem.Describe(e);
            Ensure(p.Code==code,"expected "+code+" got "+p.Summary+" "+e);
            return p;
        }
        throw new Exception("did not refuse "+code);
    }
    static string StageFile(string name,string text) {
        string path=Path.Combine(home,name);
        Directory.CreateDirectory(Path.GetDirectoryName(path));
        File.WriteAllText(path,text);
        return path;
    }
    static string[] Copies() => !Directory.Exists(history)?new string[0]:
        Directory.GetDirectories(history).Select(d=>Path.Combine(d,"rhinelab-dew")).Where(Directory.Exists).ToArray();
    static void Installed(Review item) {
        var all=new List<int>();
        engine.Install(item,all.Add);
        Ensure(all.Count>0 && all.Last()==100 && all.SequenceEqual(all.OrderBy(i=>i)),"bad progress");
    }
    static Dictionary<string,string> Expected(string zipName,string pinned,int count) {
        using(var f=typeof(Installer).Assembly.GetManifestResourceStream(zipName)) {
            Ensure(Hash(f)==pinned,"embedded bytes "+zipName);zips[zipName]=pinned;
            f.Position=0;
            using(var z=new ZipArchive(f,ZipArchiveMode.Read)) {
                const string prefix="rhinelab-dew/";
                var manifest=new Dictionary<string,string>();
                foreach(var e in z.Entries.Where(a=>a.FullName.StartsWith(prefix) && a.Name.Length>0)) {
                    using(var content=e.Open())manifest.Add(e.FullName.Substring(prefix.Length),Hash(content));
                }
                Ensure(manifest.Count==count,"count "+zipName);
                return manifest;
            }
        }
    }
    static void RunEngine() {
        var fx=Expected("Effects.zip","4bf2c5fd841711f066398ada414f969cd7656e4f8ffd37c6eb4b50b3c4dc0255",28);
        var voice=Expected("Voice.zip","4e1c65e32d982914423c1c0437504f53030dee3ba1b7323faa3be4243c4e9287",43);
        Passed("both embedded ZIP hashes and independent file lists");
        Home("中文 空格 & [试用]");
        const string data=@".gemini\antigravity\sidecar_data\rhinelab-dew\opening\data\";
        var privateFiles=new[]{
            StageFile(data+"settings.json","{\"test\":\"preserve\"}"),StageFile(data+"custom.png","sample"),
            StageFile(data+@"usage-1.6.4\port.txt","test-only"),
            StageFile(@".gemini\config\plugins\untouched\other","sentinel"),
            StageFile(@"Desktop\existing.lnk","fixture")
        }.ToDictionary(x=>x,Hash);
        var first=engine.Examine(Edition.Effects);
        Ensure(!first.Same && !first.Replace && !Directory.Exists(target),"inspect wrote files");
        Expect("Z01",()=>engine.Examine((Edition)99));
        Expect("L01",()=>engine.Launch(first,false));
        Expect("I03",()=>engine.Launch(first,true));
        Ensure(client.Starts==0,"start before install");
        Passed("inspect without install and no implicit launch");
        using(var held=new Mutex(true,@"Local\MorningDewInstall-rhinelab-dew",out bool mine)) {
            Ensure(mine,"other installer already active");
            try {Expect("I02",()=>Installed(first));}finally{held.ReleaseMutex();}
        }
        Ensure(!Directory.Exists(target),"guard failed");Passed("ZIP operation guard");
        client.Model.Running=true;Expect("H02",()=>Installed(first));client.Model.Running=false;
        Expect("H02",()=>engine.Install(first,p=>{if(p==75)client.Model.Running=true;}));client.Model.Running=false;
        Ensure(!Directory.Exists(target) && !Directory.EnumerateFileSystemEntries(history).Any(),"busy staged");
        Passed("client starts during review or staging");
        Installed(first);Ensure(Matches(Map(target),fx),"pure install");
        var identical=engine.Examine(Edition.Effects);
        Ensure(identical.Same && !identical.Switching && Copies().Length==0,"same version");
        engine.Install(identical,p=>{throw new Exception("rewrite");});
        Ensure(Copies().Length==0 && Matches(Map(target),fx),"duplicate");
        Passed("pure install in non-ASCII path and exact repeat");
        client.Model.Running=true;Expect("H02",()=>engine.Launch(identical,true));
        client.Model.Running=false;client.Model.Managed=true;
        var managed=engine.Examine(Edition.Effects);
        Expect("L01",()=>engine.Launch(managed,true));
        client.Model.Managed=false;client.Model.Issue=new Problem("H04","unavailable","test");
        var blocked=engine.Examine(Edition.Voice);
        Expect("H04",()=>Installed(blocked));Expect("H04",()=>engine.Launch(blocked,true));
        client.Model.Issue=null;
        Ensure(client.Starts==0,"host safeguards");
        Passed("blocked, managed and busy launch guards");
        var exchange=engine.Examine(Edition.Voice);
        Ensure(exchange.Switching && exchange.Replace,"switch classification");
        foreach(int point in new[]{85,92}){
            bool reached=false;
            var p=Expect("P01",()=>engine.Install(exchange,x=>{
                if(x!=point)return;
                reached=true;
                throw new IOException("injected interruption");
            }));
            Ensure(reached && p.Message.Contains("原版已放回") && Matches(Map(target),fx) && Copies().Length==0,"rollback "+point);
            Ensure(!Directory.GetDirectories(history,"staging-*").Any(),"staging retained "+point);
            Passed("rollback at "+point+" percent with real directory moves");
        }
        var meta=Path.Combine(target,"plugin.json");
        using(var lockFile=new FileStream(meta,FileMode.Open,FileAccess.ReadWrite,FileShare.None))
            Expect("P03",()=>Installed(exchange));
        Ensure(Matches(Map(target),fx),"locked plugin changed");Passed("locked file preserved");
        string extra=Path.Combine(target,"notes.txt");File.WriteAllText(extra,"private change");
        var changed=Map(target);
        Expect("I03",()=>Installed(exchange));
        Expect("I03",()=>engine.Launch(identical,true));
        Ensure(Matches(Map(target),changed) && Copies().Length==0,"lost extra data");
        Passed("post-review file change blocks overwrite and launch");
        var repair=engine.Examine(Edition.Effects);
        Ensure(repair.Replace && !repair.Switching,"repair classification");
        Installed(repair);
        Ensure(Matches(Map(target),fx) && Matches(Map(Copies().Single()),changed),"unknown file backup");
        Passed("backup preserves entire previous tree including custom file");
        Installed(engine.Examine(Edition.Voice));
        Ensure(Matches(Map(target),voice) && Copies().Length==2 && Copies().Any(path=>Matches(Map(path),fx)),"voice upgrade");
        Ensure(privateFiles.All(e=>Hash(e.Key)==e.Value) && client.Starts==0,"changed private data");
        Passed("pure to voice, no mixed files, private data, other plugin and shortcut unchanged");
        var side=Path.Combine(target,@"sidecars\opening\sidecar.json");
        foreach(var f in new[]{meta,side}){
            File.WriteAllText(f,File.ReadAllText(f).Replace("1.0.2","1.0.3"));
        }
        var newer=Map(target);
        Expect("I04",()=>engine.Examine(Edition.Effects));
        Ensure(Matches(Map(target),newer),"downgraded");Passed("no downgrade");
        foreach(var f in new[]{meta,side})
            File.WriteAllText(f,File.ReadAllText(f).Replace("1.0.3","1.4.7"));
        var unverified=Map(target);
        Expect("I04",()=>engine.Examine(Edition.Voice));
        Ensure(Matches(Map(target),unverified),"misidentified unverified 1.4.7");
        Passed("a higher number alone does not prove a legacy build");
        File.WriteAllText(meta,"{\"name\":\"other\",\"version\":\"1.0.2\"}");
        Expect("P07",()=>engine.Examine(Edition.Effects));
        File.WriteAllText(meta,"{");
        Expect("P07",()=>engine.Examine(Edition.Voice));
        Ensure(File.ReadAllText(meta)=="{","unknown replaced");Passed("foreign and invalid plugin identity");
        Home("special");
        var obstacle=StageFile(".gemini","file in the way");
        Expect("P06",()=>engine.Examine(Edition.Effects));
        Expect("P06",()=>new Installer("relative",client));
        Ensure(File.ReadAllText(obstacle)=="file in the way","obstruction destroyed");
        Passed("non-directory and relative profile refusal");
        Ensure(Directory.Exists(linkHome),"junction fixture");
        var redirect=new Installer(linkHome,client);
        Expect("P06",()=>redirect.Examine(Edition.Effects));
        Ensure(!Directory.EnumerateFileSystemEntries(linkHome).Any(),"followed link");
        Passed("junction target preserved");
        Home("blocked-rollback");
        Installed(engine.Examine(Edition.Effects));
        var swap=engine.Examine(Edition.Voice);
        Expect("I07",()=>engine.Install(swap,p=>{
            if(p!=85)return;
            Directory.CreateDirectory(target);
            File.WriteAllText(Path.Combine(target,"added.txt"),"someone else's file");
            throw new IOException("blocked rollback");
        }));
        Ensure(Matches(Map(Copies().Single()),fx) && File.ReadAllText(Path.Combine(target,"added.txt"))=="someone else's file","intervening files");
        Passed("blocked rollback preserves original snapshot and intervening file");
        RunMoves();
    }
    static void RunMoves() {
        foreach(var mode in new[]{"short","exclusive","blocked","changed"}) {
            Home("move-"+mode);
            var plan=engine.Examine(Edition.Effects);
            FileStream held=null;
            Thread release=null;
            void TryInstall() {
                engine.Install(plan,progress=>{
                    if(progress!=85)return;
                    var pending=Directory.GetDirectories(history,"staging-*").Single();
                    held=new FileStream(Path.Combine(pending,"plugin.json"),FileMode.Open,FileAccess.Read,
                        mode=="exclusive"?FileShare.None:FileShare.Read);
                    if(mode=="blocked")return;
                    release=new Thread(()=>{
                        if(mode=="changed")File.WriteAllText(Path.Combine(pending,"added.txt"),"keep");
                        Thread.Sleep(75);
                        held.Dispose();
                    });
                    release.Start();
                });
            }
            try {
                if(mode=="short"||mode=="exclusive")TryInstall();
                else Expect(mode=="blocked"?"P03":"I03",TryInstall);
            } finally {release?.Join();held?.Dispose();}
            Ensure(held!=null&&((mode=="short"||mode=="exclusive")?engine.Examine(Edition.Effects).Same:!Directory.Exists(target)),
                "unsafe rename after "+mode);
            if(mode=="changed")
                Ensure(File.ReadAllText(Path.Combine(Directory.GetDirectories(history,"staging-*").Single(),"added.txt"))=="keep",
                    "removed an intervening file");
            Passed("staging rename with "+mode+" reader, no client or user directory");
        }
        Home("move-modified-backup");
        Installed(engine.Examine(Edition.Effects));
        var swap=engine.Examine(Edition.Voice);
        Expect("I07",()=>engine.Install(swap,p=>{
            if(p!=85)return;
            File.WriteAllText(Path.Combine(Copies().Single(),"added.txt"),"preserve this change");
            throw new IOException("backup modified during install");
        }));
        Ensure(!Directory.Exists(target)&&Copies().Length==1&&
            File.ReadAllText(Path.Combine(Copies().Single(),"added.txt"))=="preserve this change",
            "changed backup must stay in the backup directory");
        Passed("an altered backup is never promoted into the active directory");
    }
    static void RunUpgrade() {
        foreach(var fixture in new[]{
            new[]{ "1.0.1","30f63ce517abc1012e8c6bbd49fd7127a898dc66d196bd95d1d8e996b8bc7f03","DEW_STABLE_VOICE" },
            new[]{ "1.0.1","8b6558823782fa4c68895797d0691fd3faf2fd974c77a0d0ec3e5bb1879c5c59","DEW_STABLE_FX" },
            new[]{ "1.4.6","82f332e6bad474e21943b3d7d3fcba08b549e1d807bf364b4a08e8930fbab774","DEW_LOCAL_146" },
            new[]{ "1.4.7","120229055644706e10085fc7026d2d620f6a3a984088df1f3f0a02fb153206e2","DEW_LOCAL_147" },
            new[]{ "1.4.7","e815528a0cdb128e638b8031a19434e621f5e1f04cd87d8cd18c4c4683f37edb","DEW_PUBLIC_VOICE" },
            new[]{ "1.4.7","3ebfa624f5b6bfdf5870bf99f6647031b8c1043af940d7373b24b481cf79b5a0","DEW_PUBLIC_FX" }
        }){
            string source=Environment.GetEnvironmentVariable(fixture[2]);
            if(String.IsNullOrEmpty(source)){Console.WriteLine("SKIP optional archive "+fixture[2]);continue;}
            Ensure(Hash(source)==fixture[1],"fixture hash");
            bool legacy=fixture[0]=="1.4.6" || fixture[0]=="1.4.7";
            CheckUpgrade(source,fixture[2],fixture[0],Edition.Voice,legacy);
            if(!legacy)CheckUpgrade(source,fixture[2],fixture[0],Edition.Effects,false);
        }
    }
    static void CheckUpgrade(string source,string id,string version,Edition edition,bool legacy) {
        Home("old-"+id+"-"+edition);
        using(var stream=File.OpenRead(source))
        using(var zip=new ZipArchive(stream,ZipArchiveMode.Read)){
            const string prefix="rhinelab-dew/";
            foreach(var item in zip.Entries.Where(k=>k.FullName.StartsWith(prefix) && k.Name.Length>0)) {
                string path=Path.GetFullPath(Path.Combine(target,item.FullName.Substring(prefix.Length)));
                Ensure(path.StartsWith(target+@"\",StringComparison.OrdinalIgnoreCase),"fixture escaped");
                Directory.CreateDirectory(Path.GetDirectoryName(path));
                using(var input=item.Open())
                using(var output=File.Open(path,FileMode.CreateNew,FileAccess.Write,FileShare.None))input.CopyTo(output);
            }
        }
        var original=Map(target);
        string settings=StageFile(@".gemini\antigravity\sidecar_data\rhinelab-dew\opening\data\settings.json",
            JSON.Serialize(new{voice="zh",mode="full",effectsAudio=new{muted=true},fixtureKey="keep"}));
        var before=Hash(settings);
        var x=engine.Examine(edition);
        Ensure(x.Previous==version && x.Replace && x.Migrating==legacy && !x.Switching,"old version "+version);
        Installed(x);
        Ensure(Matches(Map(Copies().Single()),original) && engine.Examine(edition).Same,"upgrade failed");
        Ensure(Hash(settings)==before && client.Starts==0,"private files or startup changed");
        Passed(id+" ("+original.Count+" files) to "+edition+", original and preferences preserved");
    }
}
