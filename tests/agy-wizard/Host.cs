using System;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using MorningDew;

partial class Tests {
    static void RunHost() {
        Home("host");
        foreach(var x in new[]{5,740,1260,2}) {
            var p=Problem.Describe(new System.ComponentModel.Win32Exception(x),true);
            Ensure(p.Code==(x==2?"L05":"L04"),"launch error code "+x);
        }
        Ensure(Problem.Describe(new UnauthorizedAccessException()).Code=="P02" &&
              Problem.Describe(new System.IO.IOException("full",unchecked((int)0x80070070))).Code=="P05","storage diagnostics");
        Passed("Win32 refusal, missing executable, permission and insufficient space messages");
        var host=new WindowsDesktop();
        var real=host.Inspect();
        Console.WriteLine("OS "+Environment.OSVersion.VersionString+" 64-bit "+Environment.Is64BitProcess);
        Console.WriteLine("Read-only desktop check: "+(real.Issue?.Code??"verified")+" "+real.Version+
                          " running="+real.Running+" managed="+real.Managed+" node="+real.Node);
        if(real.Issue==null) {
            var chosen=new WindowsDesktop{ChosenClient=real.Path}.Inspect();
            Ensure(chosen.Issue==null && real.Version==chosen.Version && chosen.Path==real.Path,"manual location");
            Passed("read-only Google client signature, version, process and manual location");
        }
        var bad=new WindowsDesktop{ChosenClient=Path.Combine(home,"Antigravity.exe")};
        Ensure(bad.Inspect().Issue?.Code=="H01","no client");
        File.Copy(System.Reflection.Assembly.GetExecutingAssembly().Location,bad.ChosenClient);
        Ensure(bad.Inspect().Issue?.Code=="H03","wrong product");
        using(var locked=new FileStream(bad.ChosenClient,FileMode.Open,FileAccess.ReadWrite,FileShare.None)){
            Ensure(bad.Inspect().Issue?.Code=="H04","unreadable client");
        }
        Passed("missing, mismatched and locked client without launching it");
        string node=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),@"nodejs\node.exe");
        if(!File.Exists(node)){Console.WriteLine("SKIP optional Node status fixture");return;}
        string file=Path.Combine(home,"status.json");
        int session=Process.GetCurrentProcess().SessionId;
        var psi=new ProcessStartInfo(node,"-e \"process.stdin.resume();setTimeout(()=>process.exit(),10000).unref()\"") {
            UseShellExecute=false,CreateNoWindow=true,RedirectStandardInput=true,WorkingDirectory=home
        };
        psi.EnvironmentVariables.Remove("NODE_OPTIONS");
        using(var worker=Process.Start(psi)){
            try {
                int id=worker.Id;
                DateTime stamp=DateTime.UtcNow;
                void Write(string phase,string version="1.0.0",int delta=0,int? pid=null) {
                    File.WriteAllText(file,JSON.Serialize(new{version,phase,pid=pid??id,
                        at=stamp.AddSeconds(delta).ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'",CultureInfo.InvariantCulture)}));
                }
                Phase Read()=>WindowsDesktop.ReadStatus(file,session,DateTime.MinValue);
                Ensure(Read()==Phase.Running,"file absent");
                File.WriteAllText(file,"{");Ensure(Read()==Phase.Running,"invalid JSON");
                File.WriteAllText(file,new string('x',65537));Ensure(Read()==Phase.Running,"oversize record");
                Write("waiting-for-app");Ensure(Read()==Phase.Waiting,"waiting");
                foreach(var key in new[]{"connected","saved","native-logo","play-requested"}) {
                    Write(key);Ensure(Read()==Phase.Connected,key+" false ready");
                }
                Write("ready","1.4.6");Ensure(Read()==Phase.Running,"different plugin");
                Write("ready",delta:-180);Ensure(Read()==Phase.Running,"old record");
                Write("ready",delta:180);Ensure(Read()==Phase.Running,"future record");
                Write("ready",pid:Process.GetCurrentProcess().Id);Ensure(Read()==Phase.Running,"wrong executable");
                Write("ready");Ensure(Read()==Phase.Panel,"valid panel");
                Ensure(WindowsDesktop.ReadStatus(file,session+1,DateTime.MinValue)==Phase.Running,"wrong session");
                Ensure(WindowsDesktop.ReadStatus(file,session,stamp.AddSeconds(1))==Phase.Running,"before launch");
                Passed("status validation with live node process, session, timestamps, phase and version");
            } finally {worker.StandardInput.Close();Ensure(worker.WaitForExit(12000),"fixture did not exit");}
        }
        Ensure(WindowsDesktop.ReadStatus(file,session,DateTime.MinValue)==Phase.Running,"dead pid");
        Passed("exited worker no longer yields panel readiness");
    }
}
