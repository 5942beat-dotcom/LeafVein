using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Net;
using System.Runtime.InteropServices;

namespace LeafVein {
    // Windows x64 IP Helper. Only return listeners for the requested local
    // port. Failure to obtain either table must never mean "port available".
    public sealed class Listener {
        public string LocalAddress { get; private set; }
        public uint OwningProcess { get; private set; }

        const int IPv4 = 2, IPv6 = 23, OwnerPidListener = 3, MoreSpace = 122;
        [DllImport("iphlpapi.dll", ExactSpelling = true)]
        static extern int GetExtendedTcpTable([Out] byte[] data, ref int size,
            bool sorted, int family, int tableClass, int reserved);

        public static Listener[] ForPort(int port) {
            if (port < 1 || port > 65535) throw new ArgumentOutOfRangeException("port");
            var result = new List<Listener>();
            Read(result, IPv4, port);
            Read(result, IPv6, port);
            return result.ToArray();
        }

        static void Read(List<Listener> result, int family, int port) {
            // MIB_TCPTABLE_OWNER_PID and MIB_TCP6TABLE_OWNER_PID have a
            // DWORD count and DWORD-aligned rows. Only ports are big endian.
            bool v4 = family == IPv4;
            int stride = v4 ? 24 : 56, portOffset = v4 ? 8 : 20;
            int size = 16384;
            for (int attempt = 0; attempt < 4; ++attempt) {
                if (size < 4 || size > 16 * 1024 * 1024) throw new InvalidOperationException("Invalid TCP table size.");
                var data = new byte[size];
                int status = GetExtendedTcpTable(data, ref size, false, family, OwnerPidListener, 0);
                if (status == MoreSpace) continue;
                if (status != 0) throw new Win32Exception(status);
                int count = BitConverter.ToInt32(data, 0);
                if (count < 0 || count > (data.Length - 4) / stride) throw new InvalidOperationException("Truncated TCP table.");
                for (int i = 0, row = 4; i < count; ++i, row += stride) {
                    int p = row + portOffset;
                    if ((data[p] * 256 + data[p + 1]) != port) continue;
                    var address = new byte[v4 ? 4 : 16];
                    Buffer.BlockCopy(data, row + (v4 ? 4 : 0), address, 0, address.Length);
                    result.Add(new Listener {
                        LocalAddress = new IPAddress(address).ToString(),
                        OwningProcess = BitConverter.ToUInt32(data, row + stride - 4)
                    });
                }
                return;
            }
            throw new Win32Exception(MoreSpace);
        }
    }
}
