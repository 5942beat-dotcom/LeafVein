using System;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Threading;
using System.IO;
using System.Threading;

[assembly: AssemblyTitle("晨露 · Antigravity 安装向导")]
[assembly: AssemblyDescription("晨露 1.4.7 β1 · 三语版与纯音效版安装向导")]
[assembly: AssemblyProduct("晨露 Morning Dew")]
[assembly: AssemblyVersion("1.4.7.1")]
[assembly: AssemblyFileVersion("1.4.7.1")]
[assembly: AssemblyInformationalVersion("1.4.7-beta.1+setup")]
[assembly: DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
[assembly: ComVisible(false)]

namespace MorningDew {
    internal static class Program {
        // No profile switches, elevated helpers, PowerShell subprocesses or network installers.
        [STAThread]
        public static int Main() {
            try {
                using(var one=new Mutex(true,@"Local\MorningDewWizard-147",out bool first)) {
                    if(!first) {
                        MessageBox.Show("已有一个晨露向导，请切回该窗口继续。","晨露 · 安装向导",MessageBoxButton.OK,MessageBoxImage.Information);
                        return 2;
                    }
                    var app=new Application();
                    app.DispatcherUnhandledException+=OnError;
                    var host=new WindowsDesktop();
                    var engine=new Installer(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),host);
                    return app.Run(new Wizard(engine,host));
                }
            } catch(Exception e) {
                MessageBox.Show(Problem.Describe(e).Summary+"\n\n若界面无法启动，仍可使用独立 ZIP。","晨露 · 启动未完成",MessageBoxButton.OK,MessageBoxImage.Warning);
                return 1;
            }
        }
        private static void OnError(object sender,DispatcherUnhandledExceptionEventArgs args) {
            args.Handled=true;
            MessageBox.Show(Problem.Describe(args.Exception).Summary,"晨露 · 操作未完成",MessageBoxButton.OK,MessageBoxImage.Warning);
            Application.Current.Shutdown(1);
        }
    }
}
