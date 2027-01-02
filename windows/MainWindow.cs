using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Teleios
{
    /// <summary>A janela: mostra o Téleios publicado e cuida do que é do Windows (login, links, tela cheia, tamanho).</summary>
    sealed class MainWindow : Form
    {
        static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
        static readonly string SettingsFile = Path.Combine(Program.DataFolder, "janela.json");

        readonly WebView2 web = new WebView2 { Dock = DockStyle.Fill };
        readonly Panel offline = new Panel { Dock = DockStyle.Fill, Visible = false };
        readonly System.Windows.Forms.Timer closing = new System.Windows.Forms.Timer { Interval = 3000 };
        Settings settings;
        string pendingAuth;
        CoreWebView2Environment environment;
        readonly CoreWebView2NewWindowRequestedEventArgs request;
        readonly CoreWebView2Deferral requestDeferral;
        bool authReady, leaving, canClose, fullscreen;
        FormWindowState stateBeforeFullscreen;

        public sealed class Settings
        {
            public int X { get; set; }
            public int Y { get; set; }
            public int Width { get; set; }
            public int Height { get; set; }
            public bool Maximized { get; set; } = true;
            public bool Dark { get; set; }
            public double Zoom { get; set; } = 1;
        }

        static readonly List<MainWindow> Open = new List<MainWindow>();
        /// <summary>Quem recebe a volta do login e o segundo clique no ícone: a janela principal ou, sem ela, a que restar.</summary>
        public static volatile MainWindow Front;

        /// <summary>Uma aba que saiu da janela: a página pediu com window.open e continua do outro lado.</summary>
        MainWindow(MainWindow owner, CoreWebView2NewWindowRequestedEventArgs args) : this(true)
        {
            environment = owner.environment;
            request = args;
            requestDeferral = args.GetDeferral();
            settings.Dark = owner.settings.Dark;
            settings.Zoom = owner.web.ZoomFactor;
            ApplyTheme(settings.Dark);
            var features = args.WindowFeatures;
            var scale = owner.DeviceDpi / 96.0;
            var area = Screen.FromControl(owner).WorkingArea;
            var spot = area.Location + new Size(area.Width / 8, area.Height / 12);
            if (features.HasPosition)
            {
                spot = new Point((int)(features.Left * scale), (int)(features.Top * scale));
                area = Screen.FromPoint(spot).WorkingArea;
            }
            var size = features.HasSize ? new Size((int)(features.Width * scale), (int)(features.Height * scale)) : new Size(area.Width * 3 / 4, area.Height * 5 / 6);
            size = new Size(Math.Min(area.Width, Math.Max(MinimumSize.Width, size.Width)), Math.Min(area.Height, Math.Max(MinimumSize.Height, size.Height)));
            StartPosition = FormStartPosition.Manual;
            Bounds = new Rectangle(Math.Max(area.Left, Math.Min(spot.X, area.Right - size.Width)), Math.Max(area.Top, Math.Min(spot.Y, area.Bottom - size.Height)), size.Width, size.Height);
        }

        public MainWindow() : this(false) { }

        MainWindow(bool detached)
        {
            Open.Add(this);
            Front = Open[0];
            settings = LoadSettings();
            Text = "Téleios";
            Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            AutoScaleMode = AutoScaleMode.Dpi;
            MinimumSize = new Size(380, 480);
            if (!detached) PlaceWindow();
            BuildOffline();
            Controls.Add(offline);
            Controls.Add(web);
            ApplyTheme(settings.Dark);
            closing.Tick += (s, e) => FinishClosing();
        }

        // --- Página ---

        protected override async void OnLoad(EventArgs e)
        {
            base.OnLoad(e);
            try
            {
                // O som da abertura toca junto com o broto, sem esperar um clique.
                var options = new CoreWebView2EnvironmentOptions("--autoplay-policy=no-user-gesture-required" + Program.TestArguments, "pt-BR");
                if (environment == null) environment = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Program.DataFolder, "WebView2"), options);
                await web.EnsureCoreWebView2Async(environment);
                var core = web.CoreWebView2;
                core.Settings.IsStatusBarEnabled = false;
                core.Settings.AreDevToolsEnabled = false;
                web.ZoomFactor = Math.Min(3, Math.Max(0.5, settings.Zoom));
                await core.AddScriptToExecuteOnDocumentCreatedAsync($"if (location.origin === {Json.Serialize(Origin(Program.Base))}) {{ {ReadShim()} }}");
                foreach (var host in BlockedHosts)
                {
                    core.AddWebResourceRequestedFilter($"*://{host}/*", CoreWebView2WebResourceContext.All);
                    core.AddWebResourceRequestedFilter($"*://*.{host}/*", CoreWebView2WebResourceContext.All);
                }
                core.WebResourceRequested += (s, args) =>
                {
                    if (IsBlockedHost(args.Request.Uri))
                        args.Response = environment.CreateWebResourceResponse(Stream.Null, 204, "No Content", "");
                };
                core.WebMessageReceived += (s, args) => Receive(args);
                core.NavigationStarting += (s, args) => OnNavigationStarting(args, false);
                core.FrameNavigationStarting += (s, args) => OnNavigationStarting(args, true); // Cada aba é um quadro da página.
                core.NavigationCompleted += OnNavigationCompleted;
                core.NewWindowRequested += (s, args) =>
                {
                    args.Handled = true;
                    if (!args.IsUserInitiated) return;
                    if (IsApp(args.Uri)) new MainWindow(this, args).Show(); else OpenExternal(args.Uri);
                };
                core.ContainsFullScreenElementChanged += (s, args) => SetFullscreen(core.ContainsFullScreenElement);
                core.WindowCloseRequested += (s, args) => Close();
                core.ProcessFailed += (s, args) =>
                {
                    if (args.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited) Program.Restart();
                    else if (args.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) core.Reload();
                };
                if (request == null) core.Navigate(Program.Base.AbsoluteUri);
                else { request.NewWindow = core; requestDeferral.Complete(); }
            }
            catch (Exception error) when (!leaving)
            {
                MessageBox.Show(this, "Não foi possível abrir o Téleios.\n\n" + error.Message, "Téleios", MessageBoxButtons.OK, MessageBoxIcon.Error);
                canClose = true;
                Close();
            }
            catch (Exception) { /* A janela foi fechada enquanto abria. */ }
        }

        static string ReadShim()
        {
            using (var reader = new StreamReader(typeof(MainWindow).Assembly.GetManifestResourceStream("shim.js"))) return reader.ReadToEnd();
        }

        static string Origin(Uri uri) => uri.GetLeftPart(UriPartial.Authority);

        static bool IsApp(string url) => Uri.TryCreate(url, UriKind.Absolute, out var uri)
            && Origin(uri) == Origin(Program.Base) && uri.AbsolutePath.StartsWith(Program.Base.AbsolutePath, StringComparison.Ordinal);

        static bool IsYouTubeEmbed(string url) => Uri.TryCreate(url, UriKind.Absolute, out var uri)
            && uri.Scheme == Uri.UriSchemeHttps
            && (uri.Host.Equals("www.youtube.com", StringComparison.OrdinalIgnoreCase)
                || uri.Host.Equals("youtube.com", StringComparison.OrdinalIgnoreCase)
                || uri.Host.Equals("www.youtube-nocookie.com", StringComparison.OrdinalIgnoreCase)
                || uri.Host.Equals("youtube-nocookie.com", StringComparison.OrdinalIgnoreCase))
            && uri.AbsolutePath.StartsWith("/embed/", StringComparison.Ordinal);

        static readonly string[] BlockedHosts =
        {
            "googlesyndication.com",
            "doubleclick.net",
            "googleadservices.com",
            "adservice.google.com",
            "2mdn.net",
            "google-analytics.com",
            "googletagmanager.com",
            "scorecardresearch.com",
        };

        static bool IsBlockedHost(string url)
        {
            if (!Uri.TryCreate(url, UriKind.Absolute, out var uri)) return false;
            var host = uri.Host;
            foreach (var blocked in BlockedHosts)
            {
                if (host.Equals(blocked, StringComparison.OrdinalIgnoreCase)
                    || host.EndsWith("." + blocked, StringComparison.OrdinalIgnoreCase))
                    return true;
            }
            return false;
        }

        void OnNavigationStarting(CoreWebView2NavigationStartingEventArgs args, bool isFrame)
        {
            if (leaving) return;
            if (IsApp(args.Uri)) { if (!isFrame && !args.Uri.Contains("?aba=")) authReady = false; return; }
            if (isFrame && IsYouTubeEmbed(args.Uri)) return;
            // Endereços blob: e data: são arquivos que a própria página gerou para baixar.
            if (args.Uri.StartsWith("about:", StringComparison.Ordinal) || args.Uri.StartsWith("blob:", StringComparison.Ordinal) || args.Uri.StartsWith("data:", StringComparison.Ordinal)) return;
            args.Cancel = true;
            // Subquadros automáticos (como verificações de anúncio do YouTube) nunca devem abrir o navegador externo.
            if (isFrame && (!args.IsUserInitiated || IsBlockedHost(args.Uri))) return;
            OpenExternal(args.Uri);
        }

        void OnNavigationCompleted(object sender, CoreWebView2NavigationCompletedEventArgs args)
        {
            if (leaving) { FinishClosing(); return; }
            switch (args.WebErrorStatus)
            {
                case CoreWebView2WebErrorStatus.OperationCanceled:
                case CoreWebView2WebErrorStatus.ConnectionAborted: return; // Download ou link que saiu para o navegador.
            }
            ShowOffline(!args.IsSuccess && args.HttpStatusCode == 0);
        }

        // --- Conversa com a página (android-app.js e shim.js) ---

        void Receive(CoreWebView2WebMessageReceivedEventArgs args)
        {
            if (!IsApp(args.Source)) return;
            Dictionary<string, object> message;
            try { message = Json.Deserialize<Dictionary<string, object>>(args.TryGetWebMessageAsString()); }
            catch (ArgumentException) { return; }
            catch (InvalidOperationException) { return; }
            if (message == null || !message.TryGetValue("type", out var type)) return;
            switch (type as string)
            {
                case "auth-ready": authReady = true; Flush(); break;
                case "auth": OpenAuth(message.TryGetValue("url", out var url) ? url as string : null); break;
                case "theme": ApplyTheme(message.TryGetValue("dark", out var dark) && dark is bool on && on); break;
            }
        }

        void Send(object message) => web.CoreWebView2.PostWebMessageAsString(Json.Serialize(message));

        /// <summary>Recebe teleios://auth?code=…, a volta do login feito no navegador. Qualquer outra coisa é ignorada.</summary>
        public void OpenLink(string link)
        {
            if (!Uri.TryCreate(link, UriKind.Absolute, out var uri) || uri.Scheme != "teleios" || uri.Host != "auth" || uri.Query.Length < 2) return;
            pendingAuth = uri.Query;
            Flush();
        }

        void Flush()
        {
            if (!authReady || pendingAuth == null) return;
            Send(new { type = "auth", search = pendingAuth });
            pendingAuth = null;
        }

        /// <summary>O Google só aceita login em um navegador de verdade.</summary>
        static void OpenAuth(string url)
        {
            if (Uri.TryCreate(url, UriKind.Absolute, out var uri) && uri.Scheme == "https" && uri.Host.EndsWith(".supabase.co", StringComparison.Ordinal)) OpenExternal(url);
        }

        static void OpenExternal(string url)
        {
            if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || !new[] { "https", "http", "mailto", "tel", "whatsapp" }.Contains(uri.Scheme)) return;
            try { Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true }); }
            catch (Win32Exception) { /* Nenhum programa abre este tipo de link. */ }
        }

        // --- Sem conexão ---

        void BuildOffline()
        {
            var text = new Label { AutoSize = true, Font = new Font("Segoe UI", 12), TextAlign = ContentAlignment.MiddleCenter, Text = "Não foi possível abrir o Téleios.\nConfira sua conexão com a internet." };
            var retry = new Button { AutoSize = true, Font = new Font("Segoe UI", 10), Text = "Tentar de novo", Padding = new Padding(12, 6, 12, 6), FlatStyle = FlatStyle.System };
            retry.Click += (s, e) => web.CoreWebView2?.Navigate(Program.Base.AbsoluteUri);
            offline.Controls.Add(text);
            offline.Controls.Add(retry);
            offline.Layout += (s, e) =>
            {
                text.Location = new Point((offline.Width - text.Width) / 2, offline.Height / 2 - text.Height);
                retry.Location = new Point((offline.Width - retry.Width) / 2, text.Bottom + 16);
            };
        }

        void ShowOffline(bool on)
        {
            offline.Visible = on;
            web.Visible = !on;
            if (!on) web.Focus();
        }

        // --- Janela ---

        void ApplyTheme(bool dark)
        {
            settings.Dark = dark;
            var color = dark ? Color.FromArgb(0x19, 0x19, 0x19) : Color.FromArgb(0xF5, 0xF6, 0xF3);
            BackColor = offline.BackColor = color;
            offline.ForeColor = dark ? Color.FromArgb(0xF1, 0xF1, 0xEF) : Color.FromArgb(0x1F, 0x29, 0x22);
            web.DefaultBackgroundColor = color;
            var value = dark ? 1 : 0;
            // Barra de título escura (Windows 10 2004 em diante; antes disso o Windows ignora).
            DwmSetWindowAttribute(Handle, 20, ref value, sizeof(int));
        }

        void SetFullscreen(bool on)
        {
            if (on == fullscreen) return;
            fullscreen = on;
            if (on)
            {
                stateBeforeFullscreen = WindowState;
                // Maximizada, a janela sem borda pararia na barra de tarefas; voltar ao normal antes cobre a tela toda.
                WindowState = FormWindowState.Normal;
                RememberBounds();
                FormBorderStyle = FormBorderStyle.None;
                Bounds = Screen.FromControl(this).Bounds;
            }
            else
            {
                FormBorderStyle = FormBorderStyle.Sizable;
                Bounds = new Rectangle(settings.X, settings.Y, settings.Width, settings.Height);
                WindowState = stateBeforeFullscreen;
            }
        }

        public void ComeForward()
        {
            if (WindowState == FormWindowState.Minimized) ShowWindow(Handle, 9); // Volta ao tamanho que tinha, inclusive maximizada.
            Activate();
            SetForegroundWindow(Handle);
        }

        void PlaceWindow()
        {
            var bounds = new Rectangle(settings.X, settings.Y, settings.Width, settings.Height);
            // Um monitor desligado desde a última vez não pode esconder a janela.
            if (settings.Width >= 380 && settings.Height >= 480 && Screen.AllScreens.Any(screen => Rectangle.Intersect(screen.WorkingArea, bounds).Width > 100 && Rectangle.Intersect(screen.WorkingArea, bounds).Height > 100))
            {
                StartPosition = FormStartPosition.Manual;
                Bounds = bounds;
            }
            else
            {
                var area = Screen.PrimaryScreen.WorkingArea;
                StartPosition = FormStartPosition.CenterScreen;
                Size = new Size(Math.Max(380, area.Width * 4 / 5), Math.Max(480, area.Height * 4 / 5));
            }
            if (settings.Maximized) WindowState = FormWindowState.Maximized;
        }

        void RememberBounds()
        {
            var bounds = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
            settings.X = bounds.X; settings.Y = bounds.Y; settings.Width = bounds.Width; settings.Height = bounds.Height;
        }

        static Settings LoadSettings()
        {
            try { return Json.Deserialize<Settings>(File.ReadAllText(SettingsFile)) ?? new Settings(); }
            catch (Exception) { return new Settings(); }
        }

        void SaveSettings()
        {
            if (!fullscreen)
            {
                RememberBounds();
                if (WindowState != FormWindowState.Minimized) settings.Maximized = WindowState == FormWindowState.Maximized;
            }
            else settings.Maximized = stateBeforeFullscreen == FormWindowState.Maximized;
            if (request != null) return; // O tamanho lembrado é o da janela principal.
            try
            {
                if (web.CoreWebView2 != null) settings.Zoom = web.ZoomFactor;
                Directory.CreateDirectory(Program.DataFolder);
                File.WriteAllText(SettingsFile, Json.Serialize(settings));
            }
            catch (Exception error) when (error is IOException || error is UnauthorizedAccessException || error is InvalidOperationException) { }
        }

        // --- Fechar ---

        /// <summary>Sai da página antes de fechar, para ela guardar o que ainda não gravou.</summary>
        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            base.OnFormClosing(e);
            if (canClose || e.Cancel) return;
            if (!leaving) SaveSettings();
            if (web.CoreWebView2 == null || e.CloseReason == CloseReason.WindowsShutDown || offline.Visible) return;
            e.Cancel = true;
            if (leaving) return;
            leaving = true;
            Hide();
            web.CoreWebView2.Navigate("about:blank");
            closing.Start();
        }

        protected override void OnFormClosed(FormClosedEventArgs e)
        {
            base.OnFormClosed(e);
            Open.Remove(this);
            Front = Open.FirstOrDefault();
            if (Front == null) Application.ExitThread();
        }

        void FinishClosing()
        {
            if (canClose) return;
            closing.Stop();
            canClose = true;
            BeginInvoke(new Action(Close));
        }

        [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);
        [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr window);
        [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr window, int command);
    }
}
