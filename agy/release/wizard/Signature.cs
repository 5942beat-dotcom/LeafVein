using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Cryptography.X509Certificates;

namespace MorningDew {
    // Verify the selected file through Windows' Authenticode policy with no UI/network.
    // Read the signer from the provider state that passed verification, not another PE certificate.
    internal static class Signature {
        [StructLayout(LayoutKind.Sequential)]
        struct Subject {
            public uint Size;
            public IntPtr Path, Handle, Known;
        }
        [StructLayout(LayoutKind.Sequential)]
        struct Trust {
            public uint Size;
            public IntPtr Policy, Sip;
            public uint Ui, Revocation, Choice;
            public IntPtr File;
            public uint Action;
            public IntPtr State, Url;
            public uint Flags, Context;
            public IntPtr Settings;
        }
        [DllImport("wintrust.dll",ExactSpelling=true)]
        private static extern int WinVerifyTrust(IntPtr hwnd,ref Guid action,ref Trust data);
        [DllImport("wintrust.dll",ExactSpelling=true)]
        private static extern IntPtr WTHelperProvDataFromStateData(IntPtr state);
        [DllImport("wintrust.dll",ExactSpelling=true)]
        private static extern IntPtr WTHelperGetProvSignerFromChain(IntPtr data,uint index,int counter,uint count);
        [DllImport("wintrust.dll",ExactSpelling=true)]
        private static extern IntPtr WTHelperGetProvCertFromChain(IntPtr signer,uint cert);
        private static string Signer(FileStream file) {
            Guid policy=new Guid("00AAC56B-CD44-11d0-8CC2-00C04FC295EE");
            var obj=new Subject {Size=(uint)Marshal.SizeOf(typeof(Subject)),Path=Marshal.StringToCoTaskMemUni(file.Name),
                                 Handle=file.SafeFileHandle.DangerousGetHandle()};
            var data=new Trust {Size=(uint)Marshal.SizeOf(typeof(Trust)),Ui=2,Choice=1,Action=1,
                                 Flags=0x1000,File=Marshal.AllocCoTaskMem((int)obj.Size)};
            try {
                Marshal.StructureToPtr(obj,data.File,false);
                if(WinVerifyTrust(new IntPtr(-1),ref policy,ref data)!=0 || data.State==IntPtr.Zero)return null;
                IntPtr cert=WTHelperProvDataFromStateData(data.State);
                if(cert!=IntPtr.Zero)cert=WTHelperGetProvSignerFromChain(cert,0,0,0);
                if(cert!=IntPtr.Zero)cert=WTHelperGetProvCertFromChain(cert,0);
                if(cert==IntPtr.Zero || Marshal.ReadInt32(cert)<2*IntPtr.Size)return null;
                // CRYPT_PROVIDER_CERT starts with cbStruct then pointer-aligned pCert.
                var context=Marshal.ReadIntPtr(cert,IntPtr.Size);
                if(context==IntPtr.Zero)return null;
                using(var x=new X509Certificate2(context))return x.GetNameInfo(X509NameType.SimpleName,false);
            } finally {
                if(data.State!=IntPtr.Zero) {
                    data.Action=2;
                    WinVerifyTrust(new IntPtr(-1),ref policy,ref data);
                }
                Marshal.FreeCoTaskMem(data.File);
                Marshal.FreeCoTaskMem(obj.Path);
                GC.KeepAlive(file);
            }
        }
        internal static string Version(FileStream client) {
            var v=FileVersionInfo.GetVersionInfo(client.Name);
            if(!String.Equals(System.IO.Path.GetFileName(client.Name),"Antigravity.exe",StringComparison.OrdinalIgnoreCase)
                || v.ProductName!="Antigravity" || !System.Version.TryParse(v.ProductVersion,out _)
                || Signer(client)!="Google LLC")throw new Problem("H03","无法核实桌面端签名",
                    "请确认原版 Google Antigravity 可以正常打开，并让 Windows 核实 Google LLC 签名。不要关闭系统防护。");
            return v.ProductVersion;
        }
    }
}
