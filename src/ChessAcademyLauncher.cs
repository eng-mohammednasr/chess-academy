using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Threading;
using System.Windows.Forms;

namespace ChessAcademy
{
    static class Program
    {
        private static readonly Dictionary<string, string> MimeTypes = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            { ".html", "text/html; charset=utf-8" },
            { ".css",  "text/css; charset=utf-8" },
            { ".js",   "application/javascript; charset=utf-8" },
            { ".json", "application/json; charset=utf-8" },
            { ".mp3",  "audio/mpeg" },
            { ".wav",  "audio/wav" },
            { ".svg",  "image/svg+xml" },
            { ".png",  "image/png" },
            { ".ico",  "image/x-icon" },
            { ".wasm", "application/wasm" }
        };

        private static string BaseDir;
        private static HttpListener Listener;
        private static int Port = 47821;
        private static string AppUrl;

        [STAThread]
        static void Main()
        {
            BaseDir = AppDomain.CurrentDomain.BaseDirectory;
            string indexPath = Path.Combine(BaseDir, "index.html");

            if (!File.Exists(indexPath))
            {
                MessageBox.Show(
                    "لم يتم العثور على ملف index.html بجانب البرنامج:\n" + indexPath,
                    "أكاديمية الشطرنج",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error
                );
                return;
            }

            // If an existing instance is already serving on 47821, just open the window and exit.
            bool createdNew;
            using (Mutex mutex = new Mutex(true, "Local\\ChessAcademyLocalServer_47821", out createdNew))
            {
                if (!createdNew)
                {
                    AppUrl = "http://127.0.0.1:47821/index.html";
                    LaunchWindow(AppUrl);
                    return;
                }

                if (StartLocalServer())
                {
                    AppUrl = string.Format("http://127.0.0.1:{0}/index.html", Port);
                }
                else
                {
                    AppUrl = new Uri(indexPath).AbsoluteUri;
                }

                Thread.Sleep(120);
                LaunchWindow(AppUrl);

                if (Listener != null)
                {
                    Application.EnableVisualStyles();
                    Application.Run(new ServerTrayContext());
                }

                try { if (Listener != null) Listener.Stop(); } catch { }
            }
        }

        private static void LaunchWindow(string appUrl)
        {
            string userDataDir = Path.Combine(BaseDir, ".userdata");
            string[] edgeCandidates = new string[]
            {
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), @"Microsoft\Edge\Application\msedge.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"Microsoft\Edge\Application\msedge.exe")
            };

            string edgePath = null;
            foreach (string c in edgeCandidates)
            {
                if (File.Exists(c)) { edgePath = c; break; }
            }

            try
            {
                if (edgePath != null)
                {
                    string args = string.Format(
                        "--app=\"{0}\" --start-fullscreen --user-data-dir=\"{1}\" --no-first-run --disable-extensions",
                        appUrl,
                        userDataDir
                    );
                    ProcessStartInfo psi = new ProcessStartInfo(edgePath, args)
                    {
                        UseShellExecute = false,
                        WorkingDirectory = BaseDir
                    };
                    Process.Start(psi);
                }
                else
                {
                    Process.Start(new ProcessStartInfo(appUrl) { UseShellExecute = true });
                }
            }
            catch (Exception ex)
            {
                MessageBox.Show("حدث خطأ أثناء تشغيل البرنامج:\n" + ex.Message, "أكاديمية الشطرنج", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }

        private static bool StartLocalServer()
        {
            int[] portsToTry = new int[] { 47821, 47822, 47823, 0 };
            foreach (int p in portsToTry)
            {
                try
                {
                    int usePort = p == 0 ? GetFreePort() : p;
                    HttpListener l = new HttpListener();
                    l.Prefixes.Add(string.Format("http://127.0.0.1:{0}/", usePort));
                    l.Start();
                    Port = usePort;
                    Listener = l;
                    Thread t = new Thread(ServeLoop) { IsBackground = true };
                    t.Start();
                    return true;
                }
                catch { }
            }
            return false;
        }

        private static int GetFreePort()
        {
            TcpListener tl = new TcpListener(IPAddress.Loopback, 0);
            tl.Start();
            int port = ((IPEndPoint)tl.LocalEndpoint).Port;
            tl.Stop();
            return port;
        }

        private static void ServeLoop()
        {
            while (Listener != null && Listener.IsListening)
            {
                try
                {
                    HttpListenerContext ctx = Listener.GetContext();
                    ThreadPool.QueueUserWorkItem(_ => HandleRequest(ctx));
                }
                catch { break; }
            }
        }

        private static void HandleRequest(HttpListenerContext ctx)
        {
            try
            {
                string reqPath = Uri.UnescapeDataString(ctx.Request.Url.AbsolutePath.TrimStart('/'));
                if (string.IsNullOrEmpty(reqPath)) reqPath = "index.html";
                reqPath = reqPath.Replace('/', Path.DirectorySeparatorChar);

                string fullPath = Path.GetFullPath(Path.Combine(BaseDir, reqPath));
                string baseFull = Path.GetFullPath(BaseDir);
                if (!fullPath.StartsWith(baseFull, StringComparison.OrdinalIgnoreCase) || !File.Exists(fullPath))
                {
                    ctx.Response.StatusCode = 404;
                    ctx.Response.Close();
                    return;
                }

                string ext = Path.GetExtension(fullPath);
                string mime;
                if (!MimeTypes.TryGetValue(ext, out mime)) mime = "application/octet-stream";
                ctx.Response.ContentType = mime;
                ctx.Response.Headers.Add("Cache-Control", "no-cache");
                byte[] bytes = File.ReadAllBytes(fullPath);
                ctx.Response.ContentLength64 = bytes.Length;
                ctx.Response.OutputStream.Write(bytes, 0, bytes.Length);
                ctx.Response.OutputStream.Close();
            }
            catch { }
        }

        private class ServerTrayContext : ApplicationContext
        {
            private readonly NotifyIcon _tray;

            public ServerTrayContext()
            {
                ContextMenuStrip menu = new ContextMenuStrip();
                menu.Items.Add("فتح أكاديمية الشطرنج", null, (s, e) => LaunchWindow(AppUrl));
                menu.Items.Add(new ToolStripSeparator());
                menu.Items.Add("إغلاق الخادم المحلي", null, (s, e) => ExitThread());

                Icon icon = SystemIcons.Application;
                try
                {
                    string icoPath = Path.Combine(BaseDir, @"src\app.ico");
                    if (File.Exists(icoPath)) icon = new Icon(icoPath);
                }
                catch { }

                _tray = new NotifyIcon
                {
                    Icon = icon,
                    Text = "أكاديمية الشطرنج — يعمل محلياً (أوفلاين)",
                    ContextMenuStrip = menu,
                    Visible = true
                };
                _tray.DoubleClick += (s, e) => LaunchWindow(AppUrl);
            }

            protected override void ExitThreadCore()
            {
                _tray.Visible = false;
                _tray.Dispose();
                try { if (Listener != null) Listener.Stop(); } catch { }
                base.ExitThreadCore();
            }
        }
    }
}
