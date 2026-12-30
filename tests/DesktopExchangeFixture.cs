using System;
using System.IO;

namespace LeafVein {
    internal static class DesktopExchangeFixture {
        static int Main(string[] args) {
            try {
                if (args.Length != 3 && args.Length != 4) return 1;
                if (args.Length == 4 && args[3]!="--preferences") return 1;
                string local = args[0];
                if (String.IsNullOrWhiteSpace(local) || local.Length < 4 ||
                    !((local[0] >= 'A' && local[0] <= 'Z') || (local[0] >= 'a' && local[0] <= 'z')) ||
                    local[1] != ':' || (local[2] != '\\' && local[2] != '/')) return 1;
                var directory = new DirectoryInfo(Path.GetFullPath(local));
                if (directory.Parent == null) return 1;
                for (var current = directory; current != null; current = current.Parent) {
                    if (!current.Exists || (current.Attributes & FileAttributes.ReparsePoint) != 0)
                        return 1;
                }
                // The test harness must create this marker in its own scratch directory.
                string marker = Path.Combine(directory.FullName, ".synthetic-exchange");
                if (!File.Exists(marker) || (File.GetAttributes(marker) &
                    (FileAttributes.Directory | FileAttributes.ReparsePoint)) != 0) return 1;
                if (args[1]!="workspace" && args[1]!="isolated") return 1;
                // Exercise the packaged dispatcher. Its normal user-root bootstrap is never called.
                var assembly = System.Reflection.Assembly.LoadFile(Path.Combine(
                    AppDomain.CurrentDomain.BaseDirectory, "LeafVein.exe"));
                var host = assembly.GetType("LeafVein.DesktopHost",true);
                const System.Reflection.BindingFlags binding = System.Reflection.BindingFlags.NonPublic |
                    System.Reflection.BindingFlags.Static;
                if ((string)host.GetProperty("Edition",binding).GetValue(null,null) != args[2]) return 1;
                return (int)host.GetMethod("Run",binding).Invoke(null,new object[] {
                    directory.FullName, new string[]{args.Length==3?"--opening-transfer":args[3],args[1]} });
            } catch (Exception) {
                return 1;
            }
        }
    }
}
