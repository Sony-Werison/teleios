using System;
using System.Diagnostics;
using System.IO;
using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

namespace Teleios
{
    static class Program
    {
        const string Published = "https://sony-werison.github.io/teleios/";
        // Só os testes usam: um servidor do próprio computador ou o site publicado, com dados à parte e controle pelo Playwright.
        static readonly string TestUrl = ReadTestUrl();
        public static readonly Uri Base = new Uri(TestUrl ?? Published);
        public static readonly string TestArguments = TestUrl == null ? "" : " --remote-debugging-port=9222";
        public static readonly string DataFolder = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), TestUrl == null ? "Teleios" : "Teleios-teste");

        static readonly string Instance = (TestUrl == null ? "Teleios-" : "Teleios-teste-") + WindowsIdentity.GetCurrent().User.Value + "-" + Process.GetCurrentProcess().SessionId;

        static string ReadTestUrl()
        {
            var value = Environment.GetEnvironmentVariable("TELEIOS_TESTE_URL");
            if (value == Published) return value;
            return Uri.TryCreate(value, UriKind.Absolute, out var uri) && uri.Scheme == "http" && uri.Host == "localhost" ? uri.AbsoluteUri : null;
        }

        static Mutex mutex;

        [STAThread]
        static void Main(string[] args)
        {
            // O navegador abre teleios://auth?… no fim do login do Google.
            var link = args.Length == 1 ? args[0] : "";
            mutex = new Mutex(true, @"Local\" + Instance, out var first);
            using (mutex)
            {
                if (!first) { SendToRunning(link); return; }

                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                if (!HasWebView())
                {
                    if (MessageBox.Show("O Téleios precisa do Microsoft Edge WebView2, que não está neste computador.\n\nAbrir a página da Microsoft para instalar?",
                        "Téleios", MessageBoxButtons.YesNo, MessageBoxIcon.Information) == DialogResult.Yes)
                        Process.Start(new ProcessStartInfo("https://developer.microsoft.com/microsoft-edge/webview2/consumer/") { UseShellExecute = true });
                    return;
                }
                var window = new MainWindow();
                window.OpenLink(link);
                window.Show();
                new Thread(Listen) { IsBackground = true }.Start();
                Application.Run(); // Termina quando a última janela fecha (MainWindow.OnFormClosed).
            }
        }

        /// <summary>O navegador interno caiu: abre outra janela no lugar desta.</summary>
        public static void Restart()
        {
            mutex.Dispose(); // Senão a nova cópia acharia que o app já está aberto.
            Process.Start(new ProcessStartInfo(Application.ExecutablePath) { UseShellExecute = false });
            Environment.Exit(0);
        }

        static bool HasWebView()
        {
            try { return !string.IsNullOrEmpty(CoreWebView2Environment.GetAvailableBrowserVersionString()); }
            catch (WebView2RuntimeNotFoundException) { return false; }
        }

        static void SendToRunning(string link)
        {
            try
            {
                using (var pipe = new NamedPipeClientStream(".", Instance, PipeDirection.Out))
                {
                    pipe.Connect(5000);
                    // Sem isto o Windows só faria a janela já aberta piscar na barra de tarefas.
                    if (GetNamedPipeServerProcessId(pipe.SafePipeHandle.DangerousGetHandle(), out var id)) AllowSetForegroundWindow(id);
                    var bytes = Encoding.UTF8.GetBytes(link);
                    pipe.Write(bytes, 0, bytes.Length);
                }
            }
            catch (Exception error) when (error is IOException || error is TimeoutException || error is UnauthorizedAccessException) { }
        }

        static void Listen()
        {
            var security = new PipeSecurity();
            security.AddAccessRule(new PipeAccessRule(WindowsIdentity.GetCurrent().User, PipeAccessRights.FullControl, System.Security.AccessControl.AccessControlType.Allow));
            while (true)
            {
                try
                {
                    using (var pipe = new NamedPipeServerStream(Instance, PipeDirection.In, 1, PipeTransmissionMode.Byte, PipeOptions.None, 0, 0, security))
                    {
                        pipe.WaitForConnection();
                        using (var reader = new StreamReader(pipe, Encoding.UTF8))
                        {
                            var buffer = new char[8192];
                            var link = new string(buffer, 0, reader.ReadBlock(buffer, 0, buffer.Length));
                            var window = MainWindow.Front;
                            window?.BeginInvoke(new Action(() => { window.OpenLink(link); window.ComeForward(); }));
                        }
                    }
                }
                catch (IOException) { Thread.Sleep(200); }
                catch (InvalidOperationException) { Thread.Sleep(200); } // A janela ainda não existe ou já fechou.
            }
        }

        [DllImport("kernel32.dll", SetLastError = true)] static extern bool GetNamedPipeServerProcessId(IntPtr pipe, out uint processId);
        [DllImport("user32.dll")] static extern bool AllowSetForegroundWindow(uint processId);
    }
}
