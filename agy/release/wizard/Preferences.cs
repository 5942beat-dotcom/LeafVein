using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Web.Script.Serialization;
using Microsoft.Win32.SafeHandles;
using Fields = System.Collections.Generic.Dictionary<string,object>;

namespace MorningDew {
    // Mirror the release reader in sidecars/opening/bridge.mjs. The original
    // document stays private. Only edits to known controls enter the patch.
    internal sealed class Preferences {
        const int Limit=1024*1024;
        static readonly UTF8Encoding Utf8=new UTF8Encoding(false,true);
        static JavaScriptSerializer Json()=>new JavaScriptSerializer{MaxJsonLength=Limit,RecursionLimit=32};
        readonly Fields original=new Fields(), changes=new Fields();
        readonly bool effects;
        readonly string directory,file;
        readonly byte[] snapshot;
        internal bool Existing=>snapshot!=null;
        internal bool HasSunlight=>Equals(original["look"],"solar");
        internal bool Changed=>changes.Count!=0;
        internal T Get<T>(string name)=>(T)(changes.TryGetValue(name,out var v)?v:original[name]);
        internal void Set<T>(string name,T value) {
            if(Equals(original[name],value))changes.Remove(name);
            else changes[name]=value;
        }
        internal void Reset()=>changes.Clear();

        static Fields Parse(byte[] bytes) {
            if(bytes==null)return new Fields();
            var text=Utf8.GetString(bytes).Trim();
            if(!text.StartsWith("{",StringComparison.Ordinal)||!text.EndsWith("}",StringComparison.Ordinal))
                throw new InvalidDataException();
            return Json().DeserializeObject(text) as Fields ?? throw new InvalidDataException();
        }
        static Fields Child(Fields root,string name) {
            if(!root.TryGetValue(name,out object item))return new Fields();
            return item as Fields ?? throw new InvalidDataException();
        }
        static bool PrivateOverride()=>!String.IsNullOrEmpty(Environment.GetEnvironmentVariable("ANTIGRAVITY_EXECUTABLE_DATA_DIR"));
        internal static Preferences Read(Review review) {
            if(PrivateOverride())return null;
            using(review.Paths.Acquire()) {
                try {return new Preferences(review);}
                catch(Exception e) when(e is IOException || e is InvalidDataException || e is UnauthorizedAccessException ||
                    e is System.Security.SecurityException || e is Problem || e is ArgumentException ||
                    e is InvalidOperationException || e is FormatException || e is OverflowException) {
                    // A broken, linked or locked private file must never be silently reset.
                    return null;
                }
            }
        }
        Preferences(Review review) {
            effects=review.Selected==Edition.Effects;
            directory=Files.DataDirectory(review.Paths.Gemini);
            file=Path.Combine(directory,"settings.json");
            snapshot=ReadBytes();
            var root=Parse(snapshot);
            var ext=Child(root,"ext");
            var sound=effects?Child(root,"effectsAudio"):root;
            object Value(Fields group,string key)=>group.TryGetValue(key,out var v)?v:null;
            void Bool(string key,Fields group,bool fallback=false) {
                original[key]=Value(group,key) is bool b?b:fallback;
            }
            void Pick(string key,Fields group,params string[] choices) {
                var val=Value(group,key) as string;
                original[key]=choices.Contains(val)?val:choices[0];
            }
            void Number(string key,Fields group,int fallback,int min,int max,int step=1) {
                int v=Value(group,key) is int n?n:fallback;
                original[key]=step==1?(v>=min && v<=max?v:fallback):
                    (Math.Max(min,Math.Min(max,v))+step/2)/step*step;
            }
            void OneOf(string key,Fields group,params int[] choices) {
                original[key]=Value(group,key) is int n && choices.Contains(n)?n:choices[0];
            }
            Pick("mode",root,"short","full","trace","off");
            if(Equals(Value(root,"enabled"),false))original["mode"]="off";
            Pick("voice",root,"ja","zh","en");
            Pick("frame",root,"auto","contain","cover");
            Bool("live",root,true);
            Bool("muted",sound,true);
            Number("volume",root,45,1,100);
            Bool("whispers",sound);
            Bool("showTimer",root);
            OneOf("whisperMinutes",root,50,30,45,60,90);
            Number("whisperVolume",root,35,0,100);
            Bool("completionEnabled",ext);
            Bool("completionSound",effects?sound:ext);
            Bool("completionBackgroundOnly",ext,true);
            OneOf("completionMinSec",ext,15,30,60);
            Number("completionVolume",ext,30,0,100);
            Bool("quietHoursEnabled",ext);
            Number("quietHoursStart",ext,1320,0,1439);
            Number("quietHoursEnd",ext,480,0,1439);
            Bool("switchMotion",root,true);
            Pick("landing",root,"resume","new");
            Bool("quota",root);
            Bool("speed",root,!root.ContainsKey("speed") && Get<bool>("quota"));
            Pick("overviewAvoidance",ext,"avoid","keep");
            Pick("planTier",ext,"auto","free","pro","ultra","team");
            Bool("wallpaper",root,true);
            Bool("muelsyseGreeting",ext,true);
            Pick("look",root,"follow","light","dark","solar");
            Pick("bodyFont",ext,"default","yahei","noto","wenkai","pingfang");
            Pick("codeFont",ext,"default","cascadia","jetbrains","sarasa");
            Number("fontScale",ext,100,90,125,5);
            Number("chatBacking",ext,0,0,100,5);
            Number("codeBacking",ext,0,0,100,5);
        }
        byte[] Updated() {
            var root=Parse(snapshot);
            void Put(string group,string key,object value) {
                var target=Child(root,group);
                target[key]=value;root[group]=target;
            }
            // Only the selected edition's audio permissions change. Legacy readers
            // use the trilingual switches, including ext.completionSound.
            foreach(var pair in changes) {
                var k=pair.Key;
                switch(k) {
                    case "muted": case "whispers": case "completionSound":
                        if(effects)Put("effectsAudio",k,pair.Value);
                        else if(k=="completionSound")Put("ext",k,pair.Value);
                        else root[k]=pair.Value;
                        break;
                    case "completionEnabled": case "completionBackgroundOnly": case "completionMinSec":
                    case "completionVolume": case "quietHoursEnabled": case "quietHoursStart": case "quietHoursEnd":
                    case "overviewAvoidance": case "planTier": case "muelsyseGreeting": case "bodyFont":
                    case "codeFont": case "fontScale": case "chatBacking": case "codeBacking":
                        Put("ext",k,pair.Value);break;
                    case "mode":
                        root["enabled"]=(string)pair.Value!="off";
                        root[k]=pair.Value;break;
                    default:root[k]=pair.Value;break;
                }
            }
            // In older files an absent speed switch implicitly follows quota.
            if(changes.ContainsKey("quota")&&!root.ContainsKey("speed"))root["speed"]=Get<bool>("speed");
            byte[] bytes=Utf8.GetBytes(Json().Serialize(root));
            if(bytes.Length>Limit)throw new InvalidDataException();
            return bytes;
        }

        byte[] ReadBytes() {
            if(!Files.Folder(directory)||!Files.Attr(file,false))return null;
            using(var f=Files.Open(file)) {
                if(f.Length<=0 || f.Length>Limit)throw new InvalidDataException();
                using(var reader=new BinaryReader(f))return reader.ReadBytes((int)f.Length);
            }
        }
        internal void Confirm() {
            var fresh=ReadBytes();
            if(PrivateOverride() || (fresh==null)!=(snapshot==null) || fresh!=null&&!fresh.SequenceEqual(snapshot))
                throw new Problem("S02","检查后偏好设置有变化","已保留最新设置。请完全退出 Antigravity，重新检查后再选择偏好。");
        }

        [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]
        static extern SafeFileHandle CreateFile(string name,uint access,FileShare share,IntPtr security,uint mode,uint flags,IntPtr template);
        // LocalPaths already pins the reviewed link route. Keep the ordinary private
        // data directories in place as well, until the final same-folder rename.
        void WithDirectory(string folder,Action action) {
            string parent=Path.GetDirectoryName(folder);
            if(parent==null){action();return;}
            WithDirectory(parent,()=>{
                Files.Folder(folder,true);
                const uint Traverse=0x20, OpenExisting=3, BackupSemantics=0x02000000, OpenReparsePoint=0x00200000;
                using(var pin=CreateFile(folder,Traverse,FileShare.ReadWrite,IntPtr.Zero,OpenExisting,
                                         BackupSemantics|OpenReparsePoint,IntPtr.Zero)) {
                    if(pin.IsInvalid || !Files.Attr(folder,true))throw new IOException();
                    action();
                }
            });
        }
        // This is the last fallible operation of the installation. No settings
        // file is opened for writing when the user leaves the defaults untouched.
        internal void Save() {
            if(!Changed)return;
            try {
                byte[] bytes=Updated();
                WithDirectory(directory,()=>{
                    Confirm();
                    var temp=Path.Combine(directory,".dew-"+Guid.NewGuid().ToString("N")+".tmp");
                    bool created=false;
                    try {
                        using(var f=new FileStream(temp,FileMode.CreateNew,FileAccess.Write,FileShare.None)) {
                            created=true;f.Write(bytes,0,bytes.Length);f.Flush(true);
                        }
                        Confirm();
                        if(Existing)File.Replace(temp,file,null);
                        else File.Move(temp,file);
                        created=false;
                    } finally {if(created)File.Delete(temp);}
                });
            } catch(Problem){throw;}
            catch(Exception e) when(e is IOException || e is InvalidDataException || e is UnauthorizedAccessException ||
                e is System.Security.SecurityException || e is InvalidOperationException || e is ArgumentException) {
                throw new Problem("S03","无法保存偏好设置","请检查默认数据目录的权限、空间和占用。也可不调整偏好，安装后在双环中设置。");
            }
        }
    }
}
