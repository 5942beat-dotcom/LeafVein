// Test infrastructure only. This file is not part of either launcher.
using System;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32.SafeHandles;

namespace LeafVein.Tests {
    public static class VerificationFiles {
        [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
        static extern SafeFileHandle CreateFile(string path, uint access, FileShare share,
            IntPtr security, FileMode mode, uint flags, IntPtr template);
        [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
        static extern uint GetFinalPathNameByHandle(SafeFileHandle file, StringBuilder result, uint size, uint flags);
        [DllImport("kernel32.dll", SetLastError=true)]
        static extern bool GetFileInformationByHandle(SafeFileHandle file, out Info result);
        [DllImport("kernel32.dll", SetLastError=true)]
        static extern bool SetFileInformationByHandle(SafeFileHandle file, int type, ref byte value, int size);
        [StructLayout(LayoutKind.Sequential)]
        struct Info {
            public FileAttributes Attributes;
            public System.Runtime.InteropServices.ComTypes.FILETIME Created, Access, Written;
            public uint Volume, SizeHigh, SizeLow, Links, IndexHigh, IndexLow;
        }

        public static string Identity(SafeFileHandle file, string expected, bool directory) {
            var text=new StringBuilder(32768);
            uint length=GetFinalPathNameByHandle(file,text,(uint)text.Capacity,0);
            Info info;
            if(length==0 || !GetFileInformationByHandle(file,out info))
                throw new Win32Exception(Marshal.GetLastWin32Error());
            if(length>=text.Capacity || !String.Equals(text.ToString(),@"\\?\"+expected,StringComparison.OrdinalIgnoreCase)
                || (info.Attributes & (FileAttributes.Directory | FileAttributes.ReparsePoint)) != (directory ? FileAttributes.Directory : 0)
                || (!directory && info.Links!=1))
                throw new IOException("Unexpected verification entry: "+expected);
            return info.Volume+":"+info.IndexHigh+":"+info.IndexLow;
        }

        // A directory lock prevents a parent being replaced while checking its children.
        public static SafeFileHandle Lock(string path, bool directory, bool remove) {
            const uint delete=0x10000, read=0x80000000, listAndAttributes=0x81, openReparse=0x200000, backup=0x2000000;
            var h=CreateFile(path,(directory?listAndAttributes:read)|(remove?delete:0),
                directory?FileShare.ReadWrite:FileShare.None,IntPtr.Zero,FileMode.Open,
                openReparse|(directory?backup:0),IntPtr.Zero);
            if(h.IsInvalid)throw new Win32Exception(Marshal.GetLastWin32Error(),path);
            try { Identity(h,path,directory); return h; }
            catch { h.Dispose(); throw; }
        }

        public static void Remove(SafeFileHandle file) {
            byte pending=1;
            if(!SetFileInformationByHandle(file,4,ref pending,1))
                throw new Win32Exception(Marshal.GetLastWin32Error());
        }
    }
}
