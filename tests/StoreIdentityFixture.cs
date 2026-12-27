using System;
using System.Reflection;
using System.Runtime.InteropServices;

// Compile with WorkspaceStore.cs instead of WinRT. Exercise the production
// selector and property reads without registering a package or launching it.
namespace Windows.System { enum ProcessorArchitecture { X64, X86 } }
namespace Windows.ApplicationModel { enum PackageSignatureKind { Store, None } }
namespace Windows.Management.Deployment {
    using Windows.ApplicationModel;
    using Windows.System;
    sealed class PackageManager {
        public StoreFixture[] FindPackagesForUser(string user, string family) {
            if (user != "" || family != StoreFixture.Family) throw new Exception("unexpected lookup");
            return new[] { new StoreFixture() };
        }
    }

    sealed class StoreFixture {
        public const string Family = "OpenAI.Codex_2p2nqsd0c76g0";
        const string Private = @"C:\Users\private\package";
        static string scenario;
        static string root;
        public bool IsBundle=false, IsFramework=false, IsResourcePackage=false, IsOptional=false;
        public StoreFixture Id { get { return scenario=="Package.Id" ? null : this; } }
        public string Name { get { return scenario=="Name" ? "Other" : scenario=="case" ? "OPENAI.CODEX" : "OpenAI.Codex"; } }
        public string FamilyName { get { return scenario=="FamilyName" ? Family+"X" : scenario=="familyCase" ? Family.ToLowerInvariant() : Family; } }
        public string FullName { get { return scenario=="FullName" ? " " : "fixture"; } }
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
            return failed==0?0:1;
        }
    }
}
