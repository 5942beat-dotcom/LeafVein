using System;
using System.Diagnostics;
using System.Runtime.InteropServices;

namespace LeafVein {
    // Windows can still map the unpackaged process ID to a link under an older
    // WindowsApps directory. Use the installed Store identity on this HWND only.
    public static class WindowIdentity {
        [StructLayout(LayoutKind.Sequential)]
        struct PropertyKey { internal Guid fmtid; internal int id; }
        [StructLayout(LayoutKind.Explicit, Size=24)] // PROPVARIANT, Windows x64
        struct Value {
            [FieldOffset(0)] internal ushort type;
            [FieldOffset(8)] internal IntPtr text;
        }
        [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface IPropertyStore {
            void GetCount(out int count);
            void GetAt(int index, out PropertyKey key);
            void GetValue(ref PropertyKey key, out Value value);
            void SetValue(ref PropertyKey key, ref Value value);
            void Commit();
        }
        [DllImport("shell32")] static extern int SHGetPropertyStoreForWindow(IntPtr hwnd, ref Guid iid, out IPropertyStore store);
        [DllImport("ole32")] static extern int PropVariantClear(ref Value value);

        [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr h, out int pid);

        // This is a property of the current HWND. It goes away with the
        // window. No resident tray, window subclass or close handler.
        public static bool Apply(Process owner, IntPtr hwnd, string id) {
            int pid;
            if (hwnd == IntPtr.Zero || String.IsNullOrEmpty(id) || owner.HasExited ||
                GetWindowThreadProcessId(hwnd, out pid) == 0 || pid != owner.Id) return false;
            var iid = typeof(IPropertyStore).GUID;
            IPropertyStore store;
            if (SHGetPropertyStoreForWindow(hwnd, ref iid, out store) < 0) return false;
            var key = new PropertyKey { fmtid = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), id = 5 };
            Value old = new Value(), next = new Value();
            try {
                store.GetValue(ref key, out old);
                if (old.type != 0) return false; // Preserve any explicit app identity.
                next.type = 31; // VT_LPWSTR
                next.text = Marshal.StringToCoTaskMemUni(id);
                store.SetValue(ref key, ref next);
                return true;
            } catch (COMException) {
                // A window can disappear between the owner check and GetValue.
                return false;
            } finally {
                PropVariantClear(ref old);
                PropVariantClear(ref next);
                Marshal.ReleaseComObject(store);
            }
        }
    }
}
