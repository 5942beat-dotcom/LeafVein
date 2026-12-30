using System;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Controls;
using MorningDew;

partial class Tests {
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]
    static extern bool CreateSymbolicLink(string link,string destination,int flags);
    static void Link(string name,string dest,bool directory=true) {
        if(!CreateSymbolicLink(name,dest,directory?3:2))throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
    }
    static bool IsLink(string name) => (File.GetAttributes(name)&FileAttributes.ReparsePoint)!=0;

    // Called only by linked_install.py with a freshly provisioned fake profile.
    static async Task RunMoved() {
        home=Path.Combine(Path.GetDirectoryName(report),"Home");
        Ensure(Path.GetFileName(Path.GetDirectoryName(home)).StartsWith("dew-links-")
            && File.Exists(Path.Combine(home,"fixture-only")),"disposable fixture required");
        client=new Mock();engine=new Installer(home,client);
        var before=Map(target);
        var upgrade=engine.Examine(Edition.Effects);
        Ensure(upgrade.Previous==Environment.GetEnvironmentVariable("DEW_TEST_PREVIOUS") && upgrade.Replace && !upgrade.Migrating,"previous release mismatch");
        Expect("P01",()=>engine.Install(upgrade,p=>{if(p==92)throw new IOException("fixture");}));
        Ensure(Matches(Map(target),before),"failed to restore previous contents");
        await Choose(false,"已找到现有副本");
        Ensure(Chosen("mode-short") && !Chosen("muted"),"expected defaults");
        Click("mode-full");Click("muted");Click("Next");await Until("晨露已安装");ResetWindow();
        Ensure(engine.Examine(Edition.Effects).Same && client.Starts==0,"linked upgrade");
        Passed(upgrade.Previous+" to "+typeof(Installer).Assembly.GetName().Version.ToString(3)+" across a moved directory, rollback, install and preferences");
    }
    static async Task RunLinks() {
        Home("links");
        string root=Path.Combine(home,".gemini");
        string one=Directory.CreateDirectory(Path.Combine(home,"新 目录")).FullName;
        string two=Directory.CreateDirectory(Path.Combine(home,"备用")).FullName;
        if(!CreateSymbolicLink(root,"新 目录",3)) {
            if(Marshal.GetLastWin32Error()!=1314)throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
            Console.WriteLine("SKIP directory symlinks (Windows privilege unavailable)");
            return;
        }
        var first=engine.Examine(Edition.Effects);
        Ensure(!Directory.EnumerateFileSystemEntries(one).Any(),"wrote through link on inspect");
        Directory.Delete(root,false);Link(root,two);
        var changed=Expect("P06",()=>Installed(first));
        Ensure(!Directory.EnumerateFileSystemEntries(one).Any() && !Directory.EnumerateFileSystemEntries(two).Any()
            && !changed.Summary.Contains(home),"stale review wrote files or exposed paths");
        Passed("directory symlink changed after review, neither destination touched");

        Directory.Delete(root,false);Link(root,"新 目录");
        var reviewed=engine.Examine(Edition.Effects);
        string saved=one+"-saved";
        Directory.Move(one,saved);
        Directory.CreateDirectory(one);
        Expect("P06",()=>Installed(reviewed));
        Ensure(!Directory.EnumerateFileSystemEntries(one).Any() && !Directory.EnumerateFileSystemEntries(saved).Any(),"replaced destination used");
        Passed("directory behind unchanged symlink replaced after review");
        string stage=Path.Combine(one,"config");
        Link(stage,two);
        Show();Click("Effects");Click("Next");await Until("可以安装");
        Ensure(Texts().Contains("已识别链接"),"link indicator missing");
        await Shot("02-links");Click("Location");
        string note=Tree(window).OfType<TextBox>().Single(x=>x.IsReadOnly).Text;
        Ensure(note.Contains(Path.Combine(two,@"plugins\rhinelab-dew")) && note.Contains(Path.Combine(one,"morning-dew-backups")),"missing actual paths");
        await Shot("02-links-detail");Click("Dismiss");ResetWindow();
        bool inUse=false;
        engine.Install(engine.Examine(Edition.Effects),p=>{
            if(p!=75)return;
            try {Directory.Delete(root,false);}
            catch(IOException){inUse=true;}
            catch(UnauthorizedAccessException){inUse=true;}
        });
        Ensure(inUse && IsLink(root),"reviewed link was not held during installation");
        Passed("link cannot be removed during staging");
        string actual=Path.Combine(two,@"plugins\rhinelab-dew");
        var original=Map(actual);
        Ensure(original.Count==28 && Matches(original,Map(target)) && IsLink(root) && IsLink(stage),"linked install");
        Ensure(engine.Examine(Edition.Effects).Same,"repeat on links");
        var next=engine.Examine(Edition.Voice);
        Expect("P01",()=>engine.Install(next,p=>{if(p==85)throw new IOException("fixture");}));
        Ensure(Matches(original,Map(actual)) && IsLink(root) && IsLink(stage),"linked rollback");
        Installed(next);
        Ensure(Map(actual).Count==43 && Matches(Map(Copies().Single()),original),"linked backup");
        Passed("relative .gemini and absolute config symlinks, UI, install, repeat, rollback and switch");

        string file=Path.Combine(actual,"file-link");
        Link(file,Path.Combine(actual,"plugin.json"),false);
        Expect("P06",()=>engine.Examine(Edition.Effects));
        Ensure(IsLink(file),"file link replaced");
        File.Delete(file);
        Home("bad-links");
        root=Path.Combine(home,".gemini");
        foreach(string dest in new[]{"missing",".gemini",@"\\localhost\invalid-dew-fixture",@"C:\"}) {
            Link(root,dest);
            var p=Expect("P06",()=>engine.Examine(Edition.Effects));
            Ensure(p.Summary.Contains(".gemini") && !p.Summary.Contains(home) && IsLink(root),"unsafe diagnostic");
            Directory.Delete(root,false);
        }
        Directory.CreateDirectory(Path.GetDirectoryName(target));
        string empty=Directory.CreateDirectory(Path.Combine(home,"external")).FullName;
        string privateDir=Directory.CreateDirectory(Path.Combine(home,@".gemini\antigravity\sidecar_data")).FullName;
        Directory.Delete(Path.GetDirectoryName(target),false);
        Link(Path.GetDirectoryName(target),privateDir);
        Expect("P06",()=>engine.Examine(Edition.Effects));
        Ensure(!Directory.EnumerateFileSystemEntries(privateDir).Any(),"followed link into sidecar data");
        Directory.Delete(Path.GetDirectoryName(target),false);
        Directory.CreateDirectory(Path.GetDirectoryName(target));
        Link(target,empty);
        Expect("P06",()=>engine.Examine(Edition.Effects));
        Directory.Delete(target,false);
        Link(history,empty);
        Expect("P06",()=>engine.Examine(Edition.Effects));
        Ensure(!Directory.EnumerateFileSystemEntries(empty).Any(),"followed plugin or history symlink");
        Passed("broken, looping, UNC, root, plugin, backup and internal file links refused");

        Home("app-link");
        var signed=new WindowsDesktop().Inspect();
        if(signed.Issue==null) {
            string install=Path.Combine(home,"App");
            Link(install,Path.GetDirectoryName(signed.Path));
            var selected=new WindowsDesktop{ChosenClient=Path.Combine(install,"Antigravity.exe")}.Inspect();
            Ensure(selected.Issue==null && selected.Path==signed.Path,"linked signed host not recognized");
            Directory.Delete(install,false);
            Passed("read-only signed AGY via installation directory symlink");
        }
        string exe=Path.Combine(home,"Antigravity.exe");
        Link(exe,typeof(Installer).Assembly.Location,false);
        Ensure(new WindowsDesktop{ChosenClient=exe}.Inspect().Issue?.Code=="P06","linked host file accepted");
        File.Delete(exe);
        Passed("executable symlink refused");
    }
}
