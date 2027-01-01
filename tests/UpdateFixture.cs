using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Threading;

// Compile as a separate .NET Framework x64 executable. Only synthetic, freshly
// created folders are accepted. Each AppDomain loads one actual package or
// recovery executable and unloads it before the next potentially moving step.
// Neither the client, the DPAPI user profile nor a live release feed is used.
public sealed class UpdateFixture : MarshalByRefObject {
    const BindingFlags All=BindingFlags.Static|BindingFlags.Instance|BindingFlags.NonPublic|BindingFlags.Public;
    Assembly image;
    string asset,root,feed,format,edition,scenario;
    object store,engine;
    bool idle=true,low;
    string stop,transfer;
    int downloads;
    static readonly UTF8Encoding Utf8=new UTF8Encoding(false,true);

    static void Check(bool ok,string name) {
        if(!ok) throw new InvalidOperationException("test failed: "+name);
    }
    static Exception Cause(Exception ex) {
        while(ex is TargetInvocationException && ex.InnerException!=null) ex=ex.InnerException;
        return ex;
    }
    static void Reject<T>(string tag,Action test) where T:Exception {
        try { test(); }
        catch(Exception error) {
            if(Cause(error) is T) {Console.WriteLine("rejected "+tag+" "+Cause(error).GetType().Name);return;}
            throw;
        }
        throw new InvalidOperationException("accepted "+tag);
    }
    // Synthetic storage with context binding, no platform account or keys.
    static byte[] Seal(byte[] bytes,byte[] entropy) {
        return entropy.Concat(bytes).ToArray();
    }
    static byte[] Open(byte[] bytes,byte[] entropy) {
        if(!bytes.Take(entropy.Length).SequenceEqual(entropy)) throw new InvalidDataException();
        return bytes.Skip(entropy.Length).ToArray();
    }
    Type Kind(string name) {return image.GetType("LeafVein."+name,true);}
    object New(string type,params object[] fields) {return Activator.CreateInstance(Kind(type),All,null,fields,null);}
    static object Call(object target,string name,params object[] args) {
        Type t=target as Type ?? target.GetType();
        return t.GetMethod(name,All).Invoke(target is Type?null:target,args);
    }
    static object Get(object obj,string name) {
        var t=obj as Type ?? obj.GetType();
        return t.GetProperty(name,All).GetValue(obj is Type?null:obj,null);
    }
    static string Text(object obj,string prop) {return (string)Get(obj,prop);}
    static void Set(object obj,string name,object value) {obj.GetType().GetProperty(name,All).SetValue(obj,value,null);}
    string Local {get{return Path.Combine(root,"local");}}
    string Home {get{return Path.Combine(Local,"LeafVein");}}
    string PathOf(string name){return Path.Combine(root,name);}
    void Put(string name,string value) {File.WriteAllText(PathOf(name),value,Utf8);}
    string Read(string name) {return File.ReadAllText(PathOf(name),Utf8);}
    byte[] Data(string name) {return File.ReadAllBytes(Path.Combine(feed,name));}
    string Id {get{return Read("id");}}
    object ReadPlan(){return Call(store,"Read",Id);}

    object Router() {
        var route=New("DesktopUpdate",Local);
        route.GetType().GetField("store",All).SetValue(route,store);
        route.GetType().GetField("engine",All).SetValue(route,engine);
        return route;
    }
    string Destination(params string[] args) {
        return (string)Call(Router(),"Destination",(object)args);
    }
    void Consent() {
        var choices=New("DesktopPreferences",Home);
        Check(Text(choices,"Meter")=="Off" && Text(choices,"Mode")=="Workspace","local consent");
        Check(Read(@"local\LeafVein\leafvein.meters.v1")=="{\"quota\":true}","quota visibility");
        bool allowed=Text(choices,"Meter")=="On";
        // Each step loads the old or new package in its own AppDomain.
        // Exercise that package's consent gate without opening a client.
        if (Kind("DesktopHost").GetMethod("Usage",All)!=null) {
            Check(Call(Kind("DesktopHost"),"Usage",null,allowed)==null,"no authorization, no lookup");
        } else {
            int callbacks=0;
            Action<string> check=path=>callbacks++;
            Action denied=()=>callbacks++;
            Check(Call(Kind("WorkspaceStore"),"UsageCli",PathOf(@"app\ChatGPT.exe"),allowed,check,denied)==null
                && callbacks==0,"no authorization, no lookup");
        }
        Check(Read(@"local\LeafVein\wallpaper")=="keep-local-only","wallpaper");
        if(File.Exists(PathOf("edited"))) Check(Read(@"local\LeafVein\later")=="new choice","later edits survived");
    }
    void Observe(string name) {
        Console.WriteLine("checkpoint "+name);
        if(stop==name) throw new ApplicationException("simulated stop");
    }
    public void Download(object offer,Stream file) {
        downloads++;
        Check(Path.GetFileName(asset)==Text(offer,"FileName"),"selected correct edition and format");
        if(transfer=="offline") throw new IOException("synthetic offline");
        if(transfer=="short"){file.WriteByte(0);return;}
        using(var input=File.OpenRead(asset)) input.CopyTo(file);
    }
    object Stage(object owner,byte[] input,byte[] sig,CancellationToken token) {
        var type=engine.GetType().GetMethod("Stage",All).GetParameters()[3].ParameterType;
        var transferAction=Delegate.CreateDelegate(type,this,GetType().GetMethod("Download"));
        return Call(engine,"Stage",owner,input,sig,transferAction,token);
    }
    // Fail after the output already contains bytes. No real volume is
    // filled, and no additional failure switch exists in the product.
    sealed class InterruptedInput : FileStream {
        readonly string output;
        readonly bool exit;
        internal bool interrupted;
        internal InterruptedInput(string file,string output,bool exit):base(file,FileMode.Open,FileAccess.Read,FileShare.Read) {
            this.output=output;
            this.exit=exit;
        }
        public override int Read(byte[] buffer,int offset,int count) {
            bool written=File.Exists(output) && Position>0;
            if(written || (Directory.Exists(output) &&
                Directory.EnumerateFiles(output,"*",SearchOption.AllDirectories).Skip(1).Any())) {
                interrupted=true;
                if(exit) {
                    Console.WriteLine("exit during copy at "+Position);
                    Console.Out.Flush();
                    Environment.Exit(73);
                }
                throw new IOException("synthetic mid-copy I/O failure");
            }
            return base.Read(buffer,offset,Math.Min(count,16384));
        }
    }
    void IncompleteWrite(bool exit=false) {
        string destination=PathOf(format=="zip"?"scratch-next":"scratch.exe");
        var tree=Kind("UpdateTree");
        using(var input=new InterruptedInput(asset,destination,exit)) {
            if(format=="zip") Reject<IOException>("ZIP interrupted after first member",()=>
                Call(tree,"Extract",input,Path.GetFileNameWithoutExtension(asset),destination));
            else Reject<IOException>("EXE interrupted after first block",()=>Call(tree,"CopyNew",input,destination));
            Check(input.interrupted,"I/O failure reached the live copy");
        }
        Check(!Directory.Exists(destination) && !File.Exists(destination),"partial output removed");
        if(format=="exe") {
            File.WriteAllText(destination,"existing",Utf8);
            using(var input=File.OpenRead(asset)) Reject<IOException>("occupied EXE",()=>Call(tree,"CopyNew",input,destination));
            Check(File.ReadAllText(destination,Utf8)=="existing","never remove an occupied file");
        }
    }
    void FeedCheck(byte[] offer, byte[] signature) {
        // This fixture, like the shipped launcher, is built by Framework csc.exe.
        // PowerShell's own target framework can hide a legacy TLS default.
        Call(Kind("UpdateTransfer"),"ConfigureTransport");
        Check(System.Net.ServicePointManager.SecurityProtocol==System.Net.SecurityProtocolType.SystemDefault,
              "standalone updater uses OS TLS selection");
        foreach (var scenario in new[]{"missing","signature","offline","invalid","cancel","current","next"}) {
            int calls=0;
            Func<string,long,byte[]> fetch=(name,limit)=>{
                bool first=++calls==1;
                Check(calls<=2 && name==(first?"LeafVein.updates":"LeafVein.updates.sig") &&
                      limit==(first?65536:2048),"bounded metadata request");
                if (scenario=="missing" || (scenario=="signature" && !first))
                    throw (Exception)New("UpdateTransfer+MissingAsset");
                if (scenario=="offline") throw new IOException("private path");
                if (scenario=="cancel") throw new OperationCanceledException();
                if (scenario=="current") return Data(first?"previous.updates":"previous.updates.sig");
                if (scenario=="invalid" && !first) return new byte[signature.Length];
                return first?offer:signature;
            };
            var fields=new object[]{engine,format,fetch,null,null};
            try {
                var result=Call(Kind("DesktopUpdate"),"ReadOffer",fields);
                Check((scenario=="current" || scenario=="next") && calls==2 &&
                      (bool)Call(result,"IsNewerThan","0.5.0")==(scenario=="next"),"signed result");
                if (scenario=="next") Check(fields[3]==offer && fields[4]==signature,"keep verified bytes");
            } catch(Exception wrapped) {
                var error=Cause(wrapped);
                if (scenario=="cancel" && error is OperationCanceledException) continue;
                string message=scenario=="missing"?"\u5c1a\u672a\u63d0\u4f9b":scenario=="signature"?"\u7f3a\u5c11":
                    scenario=="offline"?"\u7f51\u7edc":scenario=="invalid"?"\u7b7e\u540d\u9a8c\u8bc1\u5931\u8d25":null;
                if (message==null || error.GetType()!=Kind("DesktopUpdate+CheckProblem") ||
                    !error.Message.Contains(message) || error.Message.Contains("private path") ||
                    calls!=((scenario=="signature"||scenario=="invalid")?2:1)) throw;
            }
        }
        Console.WriteLine("PASS unsigned feed, missing signature, offline, tamper, cancel, current and newer");
    }
    void StageTest(string version) {
        Check(Text(Kind("DesktopHost"),"Format")=="zip","inner portable launcher");
        var request=New("UpdateRun");
        string entry=Read("original"),dir=Read("folder"),run=Guid.NewGuid().ToString("N");
        Set(request,"Entry",entry);
        Set(request,"Run",run);
        Set(request,"Folder",dir);
        Set(request,"Version",version);
        Set(request,"Isolated",format=="exe");
        Set(request,"Format",format);
        Call(store,"Remember",request);
        Check((Call(store,"Original",dir)!=null)==(format=="exe"),"original binding");
        Reject<InvalidDataException>("wrong owner",()=>Call(store,"Owner",new string('e',32),dir));
        object owner=Call(store,"Owner",run,dir);
        byte[] offer=Data("LeafVein.updates"),signature=Data("LeafVein.updates.sig");
        if(scenario=="normal") {
            FeedCheck(offer,signature);
            IncompleteWrite();
            Reject<OperationCanceledException>("cancel",()=>Stage(owner,offer,signature,new CancellationToken(true)));
            byte[] bad=(byte[])signature.Clone();bad[0]^=1;
            Reject<CryptographicException>("wrong signature",()=>Stage(owner,offer,bad,CancellationToken.None));
            Reject<InvalidDataException>("no version change",()=>Stage(owner,Data("previous.updates"),Data("previous.updates.sig"),CancellationToken.None));
            low=true;
            Reject<IOException>("no space",()=>Stage(owner,offer,signature,CancellationToken.None));
            low=false;
            string note=Path.Combine(dir,"keep-me.txt");
            using(var f=File.Open(note,FileMode.CreateNew,FileAccess.Write)){f.WriteByte(33);}
            Reject<InvalidDataException>("unmanaged file",()=>Stage(owner,offer,signature,CancellationToken.None));
            Check(File.ReadAllBytes(note).Single()==33,"original file intact");
            File.Delete(note);
            Check(downloads==0,"matched metadata required before transfer");
            transfer="offline";
            Reject<IOException>("network",()=>Stage(owner,offer,signature,CancellationToken.None));
            transfer="short";
            Reject<InvalidDataException>("damaged file",()=>Stage(owner,offer,signature,CancellationToken.None));
            Check(downloads==2 && Call(store,"Find",entry)==null,"failed transfer never registered");
            transfer=null;
            var root=Path.Combine(Home,"updates-v2",edition);
            Check(!Directory.GetDirectories(root).Any(),"incomplete downloads cleaned");
            object staged=Stage(owner,offer,signature,CancellationToken.None);
            string next=format=="zip"?(string)Call(staged,"Beside","next"):Text(Get(staged,"Candidate"),"Entry");
            Check(Directory.Exists(next)||File.Exists(next),"verified payload");
            Call(engine,"Cancel",staged);
            // Losing the current index must not resurrect the just-cancelled plan.
            File.Delete(Text(store,"Index"));
            Check(Call(store,"Find",entry)==null && !Directory.Exists(next) && !File.Exists(next) &&
                !Directory.GetDirectories(root).Any(),"cancel restored original routing and discarded only staged files");
        }
        var plan=Stage(owner,offer,signature,CancellationToken.None);
        Put("id",Text(plan,"Id"));
        Put("helper",(string)Call(store,"Helper",Id));
        Put("target",Text(Get(plan,"Candidate"),"Entry"));
        Check(Text(ReadPlan(),"Phase")=="ready" && Text(Call(store,"Find",entry),"Id")==Id,"ready");
        Check(Text(Call(store,"Find",image.Location),"Id")==Id,"registered shortcut");
        string copy=PathOf("unrelated.exe");
        File.Copy(image.Location,copy,false);
        Check(Call(store,"Find",copy)==null,"old copy unbound");
        Check((string)Call(engine,"VerifiedEntry",plan,false)==entry,"old still available");
        idle=false;
        Check(Destination()=="here","activation while busy goes through original");
        idle=true;
        Check(Destination()=="activate" && Destination("--settings")=="here","scheduled update only on next open");
        Console.WriteLine("prepared "+Id);
    }
    void AdvanceTest(string action) {
        var plan=ReadPlan();
        if(action=="advance") {
            idle=false;
            Check((string)Call(engine,"Advance",plan)=="wait" && Text(ReadPlan(),"Phase")=="ready","wait for original");
            idle=true;
            using(var held=File.Open(Read("original"),FileMode.Open,FileAccess.Read,FileShare.Read)) {
                Reject<IOException>("file in use",()=>Call(engine,"Advance",plan));
                Check(Text(ReadPlan(),"Phase")=="ready","blocked, unchanged");
            }
        }
        if(action.StartsWith("break-")) {
            stop=action.Substring(6);
            var earlier=ReadPlan();
            Reject<ApplicationException>("interrupted "+stop,()=>Call(engine,"Advance",plan));
            if (stop=="moving") {
                Reject<InvalidDataException>("stale cancel",()=>Call(engine,"Cancel",earlier));
                Check(Text(ReadPlan(),"Phase")=="moving","preserve active swap");
            }
            return;
        }
        bool undo=action=="restore";
        string expected=undo?"restored":"trial";
        Check((string)Call(engine,"Advance",plan)==expected && Text(ReadPlan(),"Phase")==expected,expected);
    }
    void CandidateTest(string action) {
        object plan=ReadPlan();
        string token=Text(plan,"Trial");
        string folder=(string)Call(Kind("Launcher"),"Prepare",Local,new Action<int>(i=>{}));
        Check(Text(Kind("DesktopHost"),"Version")=="0.5.1","real updated launcher");
        Check(Text(Call(store,"Find",Read("original")),"Id")==Id,"original entry follows new version");
        Check((string)Call(engine,"VerifiedEntry",plan,true)==image.Location,"bound to actual candidate");
        Check(Text(Call(store,"Find",image.Location),"Id")==Id,"new entry");
        if (Text(plan,"Phase")=="trial") {
            Check(Destination()=="confirming","repeat click while testing does not launch");
            Reject<InvalidDataException>("wrong routing token",()=>Destination("--update-trial",Id,"bad"));
            Check(Destination("--update-trial",Id,token)=="trial","only the pending trial can enter");
        } else Check(Destination()=="here","reopen login without second switch");
        if(action=="cancel-launch") {
            var route=Router();
            Check((string)Call(route,"Destination",(object)new[]{"--update-trial",Id,token})=="trial","entered actual trial");
            Call(route,"Opened",folder,new string('a',32),null,"cancelled");
            Call(route,"Finished",0);
            // The recovery agent treats a child left in trial as a failed boot
            // and would reopen the previous version after the user cancelled.
            Check(Text(ReadPlan(),"Phase")=="login" && Destination()=="here",
                  "cancelling a verified trial must not restart or confirm either program");
            Check(format!="zip"||!Directory.Exists((string)Call(plan,"Beside","held")),"no abandoned candidate on cancel");
            return;
        }
        if(action=="login") {
            Reject<InvalidDataException>("different trial",()=>Call(engine,"Report",plan,new string('0',32),folder,"active"));
            Call(engine,"Report",plan,token,folder,"pending");
            Check(Text(ReadPlan(),"Phase")=="login","pending login retained");
            Put("newfolder",folder);
            return;
        }
        if(action=="boot-failure") {
            Call(engine,"Report",plan,token,folder,"failed");
            Check(Text(ReadPlan(),"Phase")=="failed","failed retained");
        } else {
            Check(folder==Read("newfolder") && Text(plan,"Phase")=="login","login continued");
            stop="confirmed";
            Reject<ApplicationException>("after success checkpoint",()=>Call(engine,"Report",plan,token,folder,"reused"));
            plan=ReadPlan();
            Check(Text(plan,"Phase")=="confirmed","only after activation");
            Check(Text(Call(store,"Find",Path.Combine(folder,"LeafVein.exe")),"Id")==Id,"new inner registered");
            Reject<InvalidDataException>("repeat report",()=>Call(engine,"Report",plan,token,folder,"active"));
        }
        Put(@"local\LeafVein\later","new choice");
        Put("edited","1");
    }
    void PendingRestore() {
        var plan=ReadPlan();
        var previous=format=="exe"?Read("original"):Path.Combine((string)Call(plan,"Beside","old"),"LeafVein.exe");
        Check(Text(plan,"Phase")=="login" && Path.GetFullPath(previous).StartsWith(root+"\\",StringComparison.OrdinalIgnoreCase),
            "pending recovery fixture");
        using(File.Open(previous,FileMode.Open,FileAccess.Read,FileShare.None)) {
            Check(!(bool)Call(engine,"RequestRollback",plan) && Text(ReadPlan(),"Phase")=="login",
                "busy original does not block sign-in or normal reopening");
        }
        Check((bool)Call(engine,"RequestRollback",plan),"available previous version accepted");
        using(File.Open(previous,FileMode.Open,FileAccess.Read,FileShare.None)) {
            Check((string)Call(engine,"Advance",ReadPlan())=="kept" && Text(ReadPlan(),"Phase")=="login",
                "late lock leaves the unconfirmed login usable, never confirmed");
        }
    }
    void CheckIndex() {
        string path=Text(store,"Index"),copy=Text(store,"Replica");
        Check(Path.GetFullPath(path).StartsWith(root+"\\",StringComparison.OrdinalIgnoreCase) &&
            Path.GetDirectoryName(path)==Path.GetDirectoryName(copy) && File.Exists(copy),"synthetic routing");
        var good=File.ReadAllBytes(path);
        using(File.Open(path,FileMode.Truncate,FileAccess.Write,FileShare.None)) {}
        Check(Destination()=="here" && Text(Call(store,"Find",Read("original")),"Id")==Id &&
            File.ReadAllBytes(path).SequenceEqual(good),"current and previous entry survive truncated index");
        File.Delete(path);
        Check(Destination("--settings")=="here" && File.Exists(path),"restore missing routing index");
        File.WriteAllBytes(path,new byte[]{1});
        var replica=File.ReadAllBytes(copy);
        File.WriteAllBytes(copy,new byte[]{2});
        try {
            Reject<InvalidDataException>("unverifiable pair",()=>Destination());
        } finally {File.WriteAllBytes(copy,replica);}
        Check(Destination()=="here" && Text(ReadPlan(),"Phase")=="confirmed","restore only from sealed copy");
    }
    void UnstoredSetup() {
        var plan=ReadPlan();
        bool voice=edition=="voice";
        var prefs=New("DesktopPreferences",Home);
        var ticket=Call(prefs,"Begin","Workspace",voice,"{\"mode\":\"short\",\"sound\":false}");
        Call(prefs,"Save","Workspace","Off",true,true);
        var route=Router();
        var folder=(string)Call(Kind("Launcher"),"Prepare",Local,new Action<int>(i=>{}));
        Check((string)Call(route,"Destination",(object)new[]{"--update-trial",Id,Text(plan,"Trial")})=="trial","trial started");
        var state=Call(Kind("DesktopHost"),"Coordinate",New("DesktopPreferences",Home),voice,false,new Action(()=>{}),null,
            new Func<string,bool,string,string>((mode,consent,payload)=>{
                Check(!consent && payload==(string)ticket,"setup preserved");return "unsaved";
            }),new Action(()=>{throw new InvalidOperationException();}));
        Check((string)state=="unsaved","separate wizard result");
        Call(route,"Opened",folder,new string('a',32),"Workspace",state);
        Call(route,"Finished",0);
        Check(Text(ReadPlan(),"Phase")=="confirmed" && Destination()=="here" &&
            (string)Call(New("DesktopPreferences",Home),"Begin","Workspace",voice,null)==(string)ticket,
            "a valid workspace keeps the update and the unsaved ticket");
    }
    void MissingSource(bool scheduled) {
        var plan=ReadPlan();
        string original=format=="exe"?Read("original"):Path.Combine((string)Call(plan,"Beside","old"),"LeafVein.exe");
        Check(Path.GetFullPath(original).StartsWith(root+"\\",StringComparison.OrdinalIgnoreCase) &&
            File.Exists(original) && !File.Exists(original+".away"),"synthetic original");
        if(scheduled) {
            idle=false;
            Call(engine,"RequestRollback",plan);
            Check((string)Call(engine,"Advance",plan)=="wait","defer rollback while busy");
            idle=true;
        }
        File.Move(original,original+".away");
        try {
            if(scheduled) Check((string)Call(engine,"Advance",plan)=="kept","stale scheduled rollback cancelled");
            else Check(!(bool)Call(engine,"RequestRollback",plan),"unavailable backup refused");
            var current=ReadPlan();
            Console.WriteLine("missing "+format+" source scheduled="+scheduled+" phase="+Text(current,"Phase"));
            Check(Text(current,"Phase")=="confirmed","missing source leaves confirmed app usable");
            Check((string)Call(engine,"VerifiedEntry",current,true)==Read("target"),"confirmed entry verified");
            Check(Text(Call(store,"Find",Path.Combine(Read("newfolder"),"LeafVein.exe")),"Phase")=="confirmed",
                "current shortcut still works");
        } finally {File.Move(original+".away",original);}
    }
    void BeginRollback() {
        var plan=ReadPlan();
        Call(engine,"RequestRollback",plan);
        Check(Text(ReadPlan(),"Phase")=="revert","voluntary rollback requested");
        idle=false;
        Check((string)Call(engine,"Advance",plan)=="wait" && Text(ReadPlan(),"Phase")=="revert","wait for new window");
        idle=true;
        if(format=="zip") {
            string note=Path.Combine(Read("folder"),"my notes.txt");
            using(var f=File.Open(note,FileMode.CreateNew,FileAccess.Write)){f.WriteByte(25);}
            Reject<InvalidDataException>("post-install user document",()=>Call(engine,"Advance",plan));
            Check(File.ReadAllBytes(note).Single()==25,"new document retained");
            File.Delete(note);
        }
    }
    public void Step(string[] input,string file,string action) {
        root=input[0];feed=input[1];asset=input[3];edition=input[4];format=input[5];scenario=input[6];
        image=Assembly.LoadFile(file);
        var host=Kind("DesktopHost");
        string version=Text(host,"Version");
        Check(Text(host,"Edition")==edition,"edition");
        store=New("UpdateStore",Home,new Func<byte[],byte[],byte[]>(Seal),new Func<byte[],byte[],byte[]>(Open));
        string key=(string)Call(Kind("DesktopUpdate"),"PublicKey");
        Check(key==File.ReadAllText(Path.Combine(feed,"public.xml")),"embedded verification key");
        engine=New("UpdateEngine",store,key,new Func<bool,bool>(isolated=>{
            Check(isolated==(format=="exe"),"check owner type");
            return idle;
        }),new Func<string,long>(v=>low?1L:8L*1024*1024*1024),new Action<string>(Observe));
        Console.WriteLine("test "+action+" "+version);
        if(action=="old" || action=="restored"){
            Check(Destination()=="here","current launcher");
            string folder=(string)Call(Kind("Launcher"),"Prepare",Local,new Action<int>(i=>{}));
            Check(version=="0.5.0" && Text(host,"Format")==format,"real old package");
            if(action=="old") Put("folder",folder);
            else {
                var plan=ReadPlan();
                Check(Text(plan,"Phase")=="restored" && folder==Read("folder"),"old path restored");
                Check((string)Call(engine,"VerifiedEntry",plan,false)==image.Location,"verified old program");
                Check(Text(Call(store,"Find",image.Location),"Id")==Id,"restored binding");
            }
        } else if(action=="original-link" || action=="one-click") {
            var plan=ReadPlan();
            Check(Destination()=="candidate" && Destination("--settings")=="candidate" &&
                (string)Call(engine,"VerifiedEntry",plan,true)==Read("target"),"old entry and tools resolve to confirmed EXE");
        } else if(action=="new-machine") {
            string blank=PathOf("blank");
            string folder=(string)Call(Kind("Launcher"),"Prepare",blank,new Action<int>(i=>{}));
            var other=New("UpdateStore",Path.Combine(blank,"LeafVein"),new Func<byte[],byte[],byte[]>(Seal),new Func<byte[],byte[],byte[]>(Open));
            var prefs=New("DesktopPreferences",Path.Combine(blank,"LeafVein"));
            Check(version=="0.5.1" && folder==Path.GetDirectoryName(file) && Call(other,"Find",file)==null &&
                Get(prefs,"Meter")==null && Get(prefs,"Mode")==null && !Directory.Exists(blank),"no settings copied");
        } else if(action=="stage") StageTest(version);
        else if(action=="login" || action=="confirm" || action=="boot-failure" || action=="cancel-launch") CandidateTest(action);
        else if(action=="pending-restore") PendingRestore();
        else if(action=="check-index") CheckIndex();
        else if(action=="unstored-setup") UnstoredSetup();
        else if(action=="undo") BeginRollback();
        else if(action=="missing-source" || action=="lost-source") MissingSource(action=="lost-source");
        else if(action=="usable") Check(Destination()=="here" && Destination("--settings")=="here",
            "confirmed entry routes normally after failed rollback");
        else AdvanceTest(action);
        Consent();
    }

    static void Run(string[] input,string file,string action) {
        var domain=AppDomain.CreateDomain("LeafVein-"+action);
        try {
            var runner=(UpdateFixture)domain.CreateInstanceAndUnwrap(typeof(UpdateFixture).Assembly.FullName,typeof(UpdateFixture).FullName);
            runner.Step(input,file,action);
        } finally {AppDomain.Unload(domain);}
    }
    public static int Main(string[] args) {
        try {
            Check(args.Length==7,"arguments");
            string root=Path.GetFullPath(args[0]),feed=Path.GetFullPath(args[1]),format=args[5];
            Check(root==args[0] && Directory.GetParent(root).FullName==feed && File.ReadAllText(Path.Combine(feed,".synthetic-update"))=="offline" &&
                !Directory.Exists(root) && !File.Exists(root) && (format=="exe" || format=="zip") &&
                (args[4]=="effects" || args[4]=="voice") &&
                (args[6]=="normal" || args[6]=="failed" || args[6]=="setup" || args[6]=="exit"),"synthetic root");
            Directory.CreateDirectory(root);
            if(args[6]=="exit") {
                string package=Path.Combine(feed,"packages");
                Check(Path.GetDirectoryName(Path.GetFullPath(args[2]))==package &&
                    Path.GetDirectoryName(Path.GetFullPath(args[3]))==package,"synthetic package pair");
                var launcher=Path.Combine(Path.ChangeExtension(args[2],null),"LeafVein.exe");
                var worker=new UpdateFixture {root=root,format=format,asset=args[3],image=Assembly.LoadFile(launcher)};
                worker.IncompleteWrite(true);
                throw new InvalidOperationException("worker should have exited mid-copy");
            }
            string home=Path.Combine(root,"local","LeafVein");
            Directory.CreateDirectory(home);
            File.WriteAllText(Path.Combine(home,"consent-v1.txt"),"Off",Utf8);
            File.WriteAllText(Path.Combine(home,"launch-mode-v1.txt"),"Workspace",Utf8);
            File.WriteAllText(Path.Combine(home,"leafvein.meters.v1"),"{\"quota\":true}",Utf8);
            File.WriteAllText(Path.Combine(home,"wallpaper"),"keep-local-only",Utf8);
            Func<string,string> read=name=>File.ReadAllText(Path.Combine(root,name));
            string old;
            if(format=="zip") {
                ZipFile.ExtractToDirectory(args[2],root);
                string dir=Path.Combine(root,Path.GetFileNameWithoutExtension(args[2]));
                old=Path.Combine(dir,"LeafVein.exe");
            } else {
                old=Path.Combine(root,"Original.exe");
                File.Copy(args[2],old,false);
            }
            File.WriteAllText(Path.Combine(root,"original"),old,Utf8);
            Run(args,old,"old");
            Run(args,Path.Combine(read("folder"),"LeafVein.exe"),"stage");
            string helper=read("helper"),target=read("target");
            if(args[6]=="normal") {
                Run(args,helper,"break-moving");
                if(format=="zip"){
                    Run(args,helper,"break-old-away");
                    Run(args,helper,"break-new-in-place");
                }
                Run(args,helper,"break-trial");
                Run(args,target,"cancel-launch");
                Run(args,target,"login");
                Run(args,helper,"pending-restore");
                Run(args,target,"confirm");
                Run(args,target,"check-index");
                Run(args,helper,"missing-source");
                Run(args,helper,"lost-source");
                Run(args,target,"usable");
                if(format=="exe") {
                    Run(args,old,"one-click");
                    Run(args,Path.Combine(read("folder"),"LeafVein.exe"),"original-link");
                }
                if(format=="zip") {
                    string dir=read("folder"),copy=Path.Combine(root,"copied");
                    foreach(string file in Directory.GetFiles(dir,"*",SearchOption.AllDirectories)){
                        string name=Path.Combine(copy,file.Substring(dir.Length+1));
                        Directory.CreateDirectory(Path.GetDirectoryName(name));
                        File.Copy(file,name,false);
                    }
                    Run(args,Path.Combine(copy,"LeafVein.exe"),"new-machine");
                }
                Run(args,helper,"undo");
                if(format=="zip"){
                    Run(args,helper,"break-held");
                    Run(args,helper,"break-restored");
                }
            } else if(args[6]=="setup") {
                Run(args,helper,"advance");
                Run(args,target,"unstored-setup");
                Run(args,helper,"undo");
            } else {
                Run(args,helper,"advance");
                Run(args,target,"boot-failure");
            }
            Run(args,helper,"restore");
            Run(args,old,"restored");
            Console.WriteLine("PASS "+args[4]+" "+args[5]+" "+args[6]+" quota visible/denied, new settings preserved");
            return 0;
        } catch(Exception e) {Console.WriteLine(e);return 1;}
    }
}
