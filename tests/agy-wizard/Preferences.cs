using System;
using System.Linq;
using System.IO;
using System.Text;
using System.Windows.Controls;
using System.Threading.Tasks;
using MorningDew;
using Fields=System.Collections.Generic.Dictionary<string,object>;

partial class Tests {
    const string UserFile=@".gemini\antigravity\sidecar_data\rhinelab-dew\opening\data\settings.json";
    static string PreferenceFile=>Path.Combine(home,UserFile);
    static bool Chosen(string id)=>((System.Windows.Controls.Primitives.ToggleButton)Find(id)).IsChecked==true;
    static void Volume(string id,int value) {
        var slider=(Slider)Find(id);
        Ensure(slider.IsEnabled,"slider disabled "+id);slider.Value=value;
    }
    static async Task Choose(bool voice=true,string expected="可以安装") {
        Show();
        if(!voice)Click("Effects");
        Click("Next");await Until(expected);
        Click(expected=="已安装相同版本"?"Adjust":"Next");
    }
    static Fields ReadPrefs()=>JSON.Deserialize<Fields>(File.ReadAllText(PreferenceFile));
    static void SaveSample(string name)=>File.Copy(PreferenceFile,Path.Combine(report,name+".json"));
    static async Task RunPreferences() {
        Home("preferences");
        await Choose();
        Ensure(Chosen("mode-short") && Chosen("voice-ja") && !Chosen("muted") && !Find("volume").IsEnabled,"unexpected first-use audio");
        Click("mode-trace");Ensure(!Find("muted").IsEnabled && !Find("frame-auto").IsEnabled,"trace can enable sound");
        Click("mode-off");Ensure(!Find("live").IsEnabled,"off can enable water");
        Click("voice-en");Click("Undo");
        Ensure(Chosen("mode-short") && Chosen("voice-ja") && !Find("Undo").IsEnabled,"undo failed");
        Click("mode-full");Click("voice-zh");Click("muted");Volume("volume",62);Click("frame-contain");Click("live");
        Click("Back");Ensure(!Directory.EnumerateFileSystemEntries(home).Any(),"back wrote files");
        Click("Next");Ensure(Chosen("mode-full") && Chosen("voice-zh") && Chosen("muted"),"draft lost on back");
        await Shot("03-options");
        Click("Section-1");
        Ensure(!Chosen("whispers") && !Find("whisperMinutes-30").IsEnabled,"unexpected rest default");
        Click("whispers");Click("whisperMinutes-45");Volume("whisperVolume",25);Click("showTimer");
        Click("quietHoursEnabled");Click("quiet-1380");await Shot("03-rest");
        Click("Section-2");
        Ensure(!Chosen("completionEnabled") && !Find("completionSound").IsEnabled,"reminders default changed");
        Click("completionEnabled");Click("completionSound");Click("completionMinSec-60");Volume("completionVolume",40);
        await Shot("03-tasks");
        Click("Section-3");Click("switchMotion");Click("speed");Click("landing-new");Click("quota");Click("planTier-pro");
        await Shot("03-workspace");
        Click("Section-4");Click("look-dark");Click("bodyFont-wenkai");Click("codeFont-sarasa");
        Volume("fontScale",115);Volume("chatBacking",10);Volume("codeBacking",15);
        await Shot("03-appearance");
        Click("Section-0");Ensure(Chosen("mode-full") && Chosen("voice-zh") && Chosen("muted"),"edits lost between pages");
        Ensure(!Directory.EnumerateFileSystemEntries(home).Any(),"preferences wrote before install");
        Click("Next");await Until("晨露已安装");
        Ensure(client.Starts==0 && File.Exists(PreferenceFile),"no preferences after install");
        var initial=ReadPrefs();
        Ensure(Equals(initial["mode"],"full") && Equals(initial["enabled"],true) && Equals(initial["voice"],"zh") &&
            Equals(initial["muted"],false) && Equals(initial["whispers"],true) && Equals(initial["volume"],62),"saved fields differ");
        SaveSample("first-voice");
        Passed("five preference pages, defaults, undo, back, first install, no early write or launch");

        var before=Map(target);
        initial["unknown"]=new object[]{"keep",9};
        initial["layout"]=new Fields{{"v",2},{"portrait",new Fields{{"opacity",75}}}};
        initial["custom"]=true;
        ((Fields)initial["ext"])["greetingName"]="保留呼号";
        ((Fields)initial["ext"])["future"]=new Fields{{"flag",true}};
        File.WriteAllText(PreferenceFile,JSON.Serialize(initial));
        var unchanged=Hash(PreferenceFile);
        await Choose(true,"已安装相同版本");
        Ensure(Chosen("mode-full") && Chosen("muted") && Chosen("voice-zh"),"did not load saved values");
        Click("mode-off");Click("voice-ja");ResetWindow();
        Ensure(Hash(PreferenceFile)==unchanged && Matches(Map(target),before),"close committed edits");
        await Choose(true,"已安装相同版本");Click("mode-off");Click("Next");await Until("偏好已保存");
        var existing=ReadPrefs();
        Ensure(Equals(existing["mode"],"off") && Equals(existing["enabled"],false) &&
            Matches(Map(target),before) && Copies().Length==0,"settings-only change reinstalled");
        foreach(var kv in initial)if(kv.Key!="mode"&&kv.Key!="enabled")
            Ensure(JSON.Serialize(existing[kv.Key])==JSON.Serialize(kv.Value),"lost untouched field "+kv.Key);
        Passed("same edition settings-only save without reinstall, close discards edits and unrelated keys survive");

        await Choose(false,"可以切换版本");
        Ensure(Chosen("mode-off") && Find("voice-ja")==null && !Chosen("muted"),"FX should not inherit trilingual audio");
        Click("mode-short");Click("muted");Click("Section-1");
        Ensure(!Chosen("whispers") && Find("whisperVolume")==null,"FX whisper controls");
        Click("whispers");Click("Section-2");
        Ensure(Chosen("completionEnabled") && !Chosen("completionSound"),"FX task sounds inherited");
        Click("completionSound");Click("Next");await Until("晨露已安装");
        var switched=ReadPrefs();
        var fx=(Fields)switched["effectsAudio"];
        Ensure(Equals(fx["muted"],false) && Equals(fx["whispers"],true) && Equals(fx["completionSound"],true)
            && Equals(switched["voice"],"zh") && Equals(switched["muted"],false),"FX patch wrong");
        SaveSample("switched-effects");
        await Choose(true,"可以切换版本");Click("muted");Click("Section-1");Click("whispers");Click("Section-2");Click("completionSound");
        Click("Next");await Until("晨露已安装");
        var voice=ReadPrefs();
        Ensure(Equals(voice["muted"],true)&&Equals(voice["whispers"],false)
            && Equals(((Fields)voice["ext"])["completionSound"],false)
            && JSON.Serialize(voice["effectsAudio"])==JSON.Serialize(fx),"voice overwrote effects");
        SaveSample("switched-voice");
        Passed("voice and effects have distinct opening, rest and notification sound permissions");

        await Choose(true,"已安装相同版本");
        Click("mode-full");File.WriteAllText(PreferenceFile,"{\"mode\":\"trace\"}");
        var concurrent=Hash(PreferenceFile);Click("Next");await Until("S02");
        Ensure(Hash(PreferenceFile)==concurrent && Matches(Map(target),before),"overwrote independent edit");
        Passed("newer settings on disk block a stale wizard save");

        await Choose(false,"可以切换版本");
        Click("mode-short");
        File.SetAttributes(PreferenceFile,FileAttributes.ReadOnly);
        try{
            Click("Next");await Until("S03");
            Ensure(Matches(Map(target),before) && Hash(PreferenceFile)==concurrent &&
                Directory.GetFiles(Path.GetDirectoryName(PreferenceFile),"*.tmp").Length==0,"failed save did not roll back");
        }finally{File.SetAttributes(PreferenceFile,FileAttributes.Normal);}
        Passed("settings replace failure rolls back the edition and keeps the old file");

        await Choose(true,"已安装相同版本");
        Click("mode-full");client.Model.Running=true;Click("Next");await Until("H02");
        Ensure(Hash(PreferenceFile)==concurrent,"wrote while client was running");
        Passed("client restart blocks preference writes");

        Home("options-bad");
        string malformed=StageFile(UserFile,"{broken");
        await Choose(false);await Until("保留原有偏好");
        Ensure(Find("mode-short")==null,"invalid JSON could be replaced");
        Click("Next");await Until("晨露已安装");
        Ensure(File.ReadAllText(malformed)=="{broken","malformed settings lost");
        Passed("unreadable preferences allow an unchanged installation without resetting data");

        Home("options-link");
        Directory.CreateDirectory(Path.GetDirectoryName(PreferenceFile));
        var outside=StageFile("outside.json","{\"untouched\":true}");
        try {
            Link(PreferenceFile,outside,false);
            await Choose(false);await Until("保留原有偏好");Click("Next");await Until("晨露已安装");
            Ensure(IsLink(PreferenceFile)&&File.ReadAllText(outside)=="{\"untouched\":true}","settings link replaced");
            File.Delete(PreferenceFile);
            Passed("linked private settings are not followed");
        } catch(System.ComponentModel.Win32Exception err) when(err.NativeErrorCode==1314) {
            Console.WriteLine("SKIP file symlink privilege unavailable");
        }

        Home("options-custom");
        string prior=Environment.GetEnvironmentVariable("ANTIGRAVITY_EXECUTABLE_DATA_DIR");
        try {
            Environment.SetEnvironmentVariable("ANTIGRAVITY_EXECUTABLE_DATA_DIR",Path.Combine(home,"custom"));
            await Choose(false);await Until("保留原有偏好");Click("Next");await Until("晨露已安装");
            Ensure(!File.Exists(PreferenceFile)&&!Directory.Exists(Path.Combine(home,"custom")),"custom data changed");
        }finally{Environment.SetEnvironmentVariable("ANTIGRAVITY_EXECUTABLE_DATA_DIR",prior);}
        Passed("custom data directory skips the optional editor without writing a second profile");

        Home("options-small");Show(570,468,true);
        Click("Next");await Until("可以安装");Click("Next");
        Reveal("mode-full");Click("mode-full");Reveal("voice-zh");Click("voice-zh");
        Reveal("muted");Click("muted");Reveal("live");Reveal("Section-4");Click("Section-4");
        Reveal("bodyFont-pingfang");Reveal("codeFont-cascadia");Reveal("codeBacking");
        Ensure(Find("Next").IsEnabled,"footer missing");
        ResetWindow();
        Ensure(!File.Exists(PreferenceFile),"small-window edits leaked");
        Passed("preference controls reachable at minimum native size");
    }
}
