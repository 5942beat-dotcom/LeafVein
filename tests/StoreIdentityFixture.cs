using System;
using System.IO;
using System.Reflection;
using LeafVein;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Principal;

// Compile with WorkspaceStore.cs instead of WinRT. Exercise the production
// selector and property reads without registering a package or launching it.
namespace Windows.System { enum ProcessorArchitecture { X64, X86 } }
namespace Windows.ApplicationModel { enum PackageSignatureKind { Store, None } }
namespace Windows.Management.Deployment {
    using Windows.ApplicationModel;
    using Windows.System;
    sealed class PackageManager {
        public PackageVolume[] FindPackageVolumes() { return new[] { new PackageVolume() }; }
        public StoreFixture[] FindPackagesForUser(string user, string family) {
            if (user != "" || family != StoreFixture.Family) throw new Exception("unexpected lookup");
            StoreFixture.lookups++;
            if (StoreFixture.scenario == "absent" ||
                (StoreFixture.scenario == "expired" && StoreFixture.lookups > 1)) return new StoreFixture[0];
            if (StoreFixture.scenario == "ambiguous") return new[] { new StoreFixture(), new StoreFixture() };
            return new[] { new StoreFixture() };
        }
    }

    sealed class PackageVolume {
        public bool IsOffline { get { return StoreFixture.scenario == "offline"; } }
        public string PackageStorePath { get {
            return StoreFixture.scenario == "unregistered" ? @"C:\other\WindowsApps" : StoreFixture.store;
        } }
        public StoreFixture[] FindPackageForUser(string user, string fullName) {
            if (user != "" || fullName != StoreFixture.Full || StoreFixture.scenario == "notHere") return new StoreFixture[0];
            if (StoreFixture.scenario == "deniedVolumeRegistration")
                throw new UnauthorizedAccessException(@"C:\Users\private\example");
            if (StoreFixture.scenario == "many") return new[] { new StoreFixture(), new StoreFixture() };
            return new[] { new StoreFixture() };
        }
    }

    sealed class StoreFixture {
        public const string Family = "OpenAI.Codex_2p2nqsd0c76g0";
        const string Private = @"C:\Users\private\package";
        internal const string Full = "OpenAI.Codex_1.2.3.4_x64__2p2nqsd0c76g0";
        internal static string scenario, store;
        internal static int lookups;
        static string root;
        const string Client = @"\app\ChatGPT.exe";
        const string Cli = @"\app\resources\codex.exe";
        public bool IsBundle=false, IsFramework=false, IsResourcePackage=false, IsOptional=false;
        public StoreFixture Id { get { return scenario=="Package.Id" ? null : this; } }
        public string Name { get { return scenario=="Name" ? "Other" : scenario=="case" ? "OPENAI.CODEX" : "OpenAI.Codex"; } }
        public string FamilyName { get { return scenario=="FamilyName" ? Family+"X" : scenario=="familyCase" ? Family.ToLowerInvariant() : Family; } }
        public string FullName { get { return scenario=="FullName" ? " " : Full; } }
        public ProcessorArchitecture Architecture { get { return scenario=="Architecture" ? ProcessorArchitecture.X86 : ProcessorArchitecture.X64; } }
        public bool IsDevelopmentMode { get { return scenario=="IsDevelopmentMode"; } }
        public PackageSignatureKind SignatureKind { get {
            if (scenario=="denied") throw new InvalidOperationException(Private, new COMException(Private, unchecked((int)0x80070005)));
            return scenario=="SignatureKind" ? PackageSignatureKind.None : PackageSignatureKind.Store;
        } }
        public StoreFixture Status { get { return scenario=="Status" ? null : this; } }
        public bool VerifyIsOK() {
            if (scenario=="unavailable") throw new COMException(Private, unchecked((int)0x80004001));
            return scenario!="Status.VerifyIsOK";
        }
        public string Publisher { get { return scenario=="Publisher" ? "" : "CN=Fixture"; } }
        public Version Version { get {
            if (scenario=="versionError") throw new InvalidOperationException(Private);
            return new Version(1,2,3,4);
        } }
        public StoreFixture InstalledLocation { get {
            if (scenario=="files") throw new UnauthorizedAccessException(Private);
            return this;
        } }
        public string Path { get { return root; } }

        static int failed;
        static void CheckRootFailure(string test, string expected) {
            scenario=test;
            try {
                WorkspaceStore.Resolve();
                throw new Exception("Unexpectedly accepted " + test);
            } catch (InvalidOperationException error) {
                Require(Object.Equals(error.Data["StoreCode"],"LV-STORE-ROOT") &&
                    Convert.ToString(error.Data["RootCheck"])==expected &&
                    Convert.ToString(error.Data["StoreVersion"])=="1.2.3.4" &&
                    Object.Equals(error.Data["AccessDenied"],true)==(test=="deniedVolumeRegistration") &&
                    !error.Message.Contains(root) && !error.Message.Contains(Private),
                    test+" reports "+expected+" without a path");
            }
        }
        static void Check(string test, params string[] parts) {
            scenario=test;
            string message="";
            try {
                typeof(LeafVein.WorkspaceStore).GetMethod("RegisteredApp", BindingFlags.Static|BindingFlags.NonPublic)
                    .Invoke(null, new object[] {null});
            } catch (TargetInvocationException ex) {
                if (!(ex.InnerException is InvalidOperationException)) throw;
                message=ex.InnerException.Message;
            }
            bool ok=(parts.Length==0)==(message=="") && !message.Contains("private")
                && message.Contains("HRESULT")==Array.Exists(parts, p=>p.StartsWith("0x"));
            foreach (var item in parts) ok &= message.Contains(item);
            if (!ok) failed++;
            Console.WriteLine("{0} {1} {2}",ok?"PASS":"FAIL",test,message);
        }
        static void Require(bool condition, string label) {
            if (!condition) throw new Exception("FAIL " + label);
            Console.WriteLine("PASS " + label);
        }

        static void RefuseMove(string source, Action<string,string> move) {
            string destination=source+".moved";
            try { move(source,destination); }
            catch (IOException) { return; }
            catch (UnauthorizedAccessException) { return; }
            move(destination,source);
            throw new Exception("A held usage component could be renamed");
        }

        static void WithDeniedDirectory(string path, Action check,
            FileSystemRights denied=FileSystemRights.Traverse | FileSystemRights.ReadAttributes) {
            // 只限制临时目录自身的句柄访问，子目录仍按原权限访问。
            var restricted=Directory.GetAccessControl(path, AccessControlSections.Access);
            var original=restricted.GetSecurityDescriptorBinaryForm();
            using (var user=WindowsIdentity.GetCurrent()) {
                restricted.AddAccessRule(new FileSystemAccessRule(user.User, denied, AccessControlType.Deny));
            }
            Directory.SetAccessControl(path, restricted);
            try { check(); }
            finally {
                restricted.SetSecurityDescriptorBinaryForm(original, AccessControlSections.Access);
                Directory.SetAccessControl(path, restricted);
            }
        }

        static void RestrictedPackage(string physical, string test) {
            // Reproduce a Store ACL which permits listing but denies opening
            // traversal handles on all three package directories at once.
            WithDeniedDirectory(physical, () =>
                WithDeniedDirectory(physical+@"\app", () =>
                    WithDeniedDirectory(physical+@"\app\resources", () => CheckUsage(test,physical),
                        FileSystemRights.Traverse), FileSystemRights.Traverse), FileSystemRights.Traverse);
        }

        // Exercise path selection separately from trust. No fixture is signed.
        static void CheckUsage(string test, string physical=null, string supplied=null) {
            scenario=test;
            lookups=0;
            string result=null;
            bool opened=false;
            using (var files=new WorkspaceStore.UsageFiles()) {
                try {
                    files.Open(supplied ?? root+Client);
                    opened=true;
                    if (physical!=null) {
                        Require(files.PhysicalCli==physical+Cli && files.PhysicalClient==physical+Client,
                            test+" physical files");
                        RefuseMove(files.PhysicalCli,File.Move);
                        RefuseMove(physical+@"\app\resources",Directory.Move);
                    }
                    result=files.Confirm();
                } catch (InvalidOperationException) { if (physical!=null) throw; }
                  catch (UnauthorizedAccessException) { if (physical!=null) throw; }
                  catch (InvalidDataException) { if (physical!=null) throw; }
            }
            Require(physical==null ? result==null : result==root+Cli,"usage "+test);
            if (test=="expired") Require(opened && lookups==2,"registration rechecked before hand-off");
        }

        static void CheckOptional(string physical) {
            scenario="registered-root";
            lookups=0;
            int checks=0;
            int denials=0;
            string checkedPath=null;
            Action<string> check=path=>{ checks++; checkedPath=path; };
            Action denied=()=>{ denials++; };
            Require(WorkspaceStore.UsageCli(root+Client,false,check,denied)==null && lookups==0 && checks==0 && denials==0,
                "disabled usage performs no lookup or path check");
            Require(WorkspaceStore.UsageCli(root+Client,true,check,denied)==null && checks==1 && denials==0 &&
                checkedPath==physical+Cli,"physical path checked and unsigned installation refused");
            try {
                WorkspaceStore.VerifySignature(physical+Cli);
                throw new Exception("An inert CLI passed signature verification");
            } catch (InvalidOperationException error) {
                Require(error.Message.Contains("Authenticode"),"unsigned CLI refused");
            }
            foreach (string name in new[] {"OpenAI","OpenAI OpCo","OpenAI, L.L.C.","OpenAI OpCo, LLC","OpenAI, LLC"})
                Require(WorkspaceStore.UsagePublisher(name),"accepted publisher "+name);
            foreach (string name in new[] {null,"","Other","OpenAI Software","OpenAI, LLC unexpected"})
                Require(!WorkspaceStore.UsagePublisher(name),"unapproved publisher refused");
            scenario="ambiguous";
            Require(WorkspaceStore.UsageCli(root+Client,true,check,denied)==null && checks==1 && denials==0,
                "ambiguous registration only disables usage");
            scenario="denied";
            Require(WorkspaceStore.UsageCli(root+Client,true,check,denied)==null && checks==1 && denials==1,
                "registration failure only disables usage");
            scenario="registered-root";
            WithDeniedDirectory(physical+@"\app\resources", () =>
                Require(WorkspaceStore.UsageCli(root+Client,true,check,denied)==null && checks==1 && denials==2,
                    "both directory access modes denied and reported once"),
                FileSystemRights.Traverse | FileSystemRights.ListDirectory);
            WithDeniedDirectory(physical+@"\app\resources", () =>
                Require(WorkspaceStore.UsageCli(root+Client,true,check,denied)==null && checks==2 && denials==2,
                    "recovered directory still checks path and rejects unsigned files"),
                FileSystemRights.Traverse);
            CheckUsage("restored-permissions",physical);
        }

        static void CheckReplacements(string physical) {
            string cli=physical+Cli;
            string resources=physical+@"\app\resources";
            File.Move(cli,cli+".saved");
            try {
                CheckUsage("missing-cli");
                int checks=0, denials=0;
                Require(WorkspaceStore.UsageCli(root+Client,true,p=>checks++,()=>denials++)==null &&
                    checks==0 && denials==0,"missing CLI does not report access denial");
                Directory.CreateDirectory(cli);
                try { CheckUsage("directory-as-cli"); }
                finally { Directory.Delete(cli); }
            } finally { File.Move(cli+".saved",cli); }
            Directory.Move(resources,resources+".saved");
            try {
                File.WriteAllText(resources,"inert fixture");
                try { CheckUsage("file-as-resources"); }
                finally { File.Delete(resources); }
            } finally { Directory.Move(resources+".saved",resources); }
            CheckUsage("restored-cli",physical);
        }

        public static int Main(string[] args) {
            root=args[0];
            Check("expected");
            Check("case");
            Check("familyCase");
            foreach (string field in new[] {"Package.Id","Name","FamilyName","FullName","Architecture","IsDevelopmentMode",
                "SignatureKind","Status","Status.VerifyIsOK","Publisher"})
                Check(field,"主包身份",field,"已停止操作");
            Check("denied","SignatureKind","读取权限不足","COMException","0x80070005");
            Check("unavailable","Status.VerifyIsOK","COMException","0x80004001");
            Check("versionError","Version","InvalidOperationException","0x80131509");
            Check("files","应用文件","读取权限不足");
            try {
                LeafVein.WorkspaceStore.DeclaresAlias("fixture");
                throw new Exception("Alias check lost the registration error");
            } catch (InvalidOperationException error) {
                if (!error.Message.Contains("读取权限不足") || error.Message.Contains("private")) throw;
                Console.WriteLine("PASS alias registration re-check");
            }
            store=args[1];
            string physical=store+"\\"+Full;
            CheckUsage("hard-linked-cli");
            root=physical;
            CheckUsage("ordinary-root",physical);
            WithDeniedDirectory(physical, () => CheckUsage("package-without-list",physical),
                FileSystemRights.ListDirectory);
            RestrictedPackage(physical,"restricted-package");
            WithDeniedDirectory(store, () => {
                CheckUsage("protected-traverse-store",physical);
                CheckUsage("unregistered");
                RestrictedPackage(physical,"protected-store-and-package");
            },FileSystemRights.Traverse);
            WithDeniedDirectory(global::System.IO.Path.GetDirectoryName(store),
                () => CheckUsage("non-store-traverse-denied"),FileSystemRights.Traverse);
            WithDeniedDirectory(store, () => {
                CheckUsage("protected-store",physical);
                CheckUsage("unregistered");
            });
            WithDeniedDirectory(global::System.IO.Path.GetDirectoryName(store), () => CheckUsage("denied-non-store-parent"));
            root=args[2];
            CheckUsage("registered-junction",physical);
            RestrictedPackage(physical,"restricted-package-junction");
            CheckUsage("unrelated-client",null,args[0]+Client);
            CheckUsage("unregistered-physical-name",null,physical+Client);
            CheckUsage("wrong-executable",null,root+@"\app\Other.exe");
            foreach (string bad in new[] {"absent","ambiguous","expired","unregistered","offline","notHere","many",
                "SignatureKind","IsDevelopmentMode","Status.VerifyIsOK","denied"}) CheckUsage(bad);
            CheckOptional(physical);
            CheckReplacements(physical);
            Check("registered-root");
            CheckRootFailure("unregistered","Volume");
            CheckRootFailure("offline","Volume");
            CheckRootFailure("notHere","Registration");
            CheckRootFailure("many","Registration");
            CheckRootFailure("deniedVolumeRegistration","Registration");
            string manifest=physical+@"\AppxManifest.xml";
            File.Move(manifest,manifest+".saved");
            try { CheckRootFailure("missing-manifest","Contents"); }
            finally { File.Move(manifest+".saved",manifest); }
            Check("registered-again");
            Check("SignatureKind","主包身份","SignatureKind");
            Check("IsDevelopmentMode","主包身份","IsDevelopmentMode");
            scenario="registered-root";
            try {
                LeafVein.WorkspaceStore.Resolve();
                throw new Exception("An inert file is not a valid signed client");
            } catch (InvalidOperationException error) {
                if (!error.Message.Contains("Authenticode")) throw;
                Console.WriteLine("PASS redirected root still checks file signature");
            }
            root=args[3];
            CheckRootFailure("wrong-target","Volume");
            CheckUsage("wrong-target");
            root=args[4];
            CheckRootFailure("wrong-package","Target");
            CheckUsage("wrong-package");
            root=args[5];
            Check("linked-app","应用文件");
            CheckUsage("linked-app");
            root=args[6];
            CheckUsage("linked-ancestor");
            root=args[7];
            CheckUsage("linked-resources");
            root=args[8];
            CheckUsage("linked-cli");
            return failed==0?0:1;
        }
    }
}
