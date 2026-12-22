using System;
using System.Drawing;
using System.IO;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace ChessAcademy
{
    static class Program
    {
        [STAThread]
        static void Main()
        {
            ApplicationConfiguration.Initialize();
            Application.Run(new MainForm());
        }
    }

    public class MainForm : Form
    {
        private readonly WebView2 _webView;
        private readonly string _baseDir;
        private bool _isFullscreen = true;
        private FormBorderStyle _prevBorder = FormBorderStyle.Sizable;
        private FormWindowState _prevState = FormWindowState.Maximized;

        public MainForm()
        {
            _baseDir = AppDomain.CurrentDomain.BaseDirectory;

            Text = "أكاديمية الشطرنج — Chess Academy";
            RightToLeft = RightToLeft.Yes;
            RightToLeftLayout = false;
            BackColor = Color.FromArgb(11, 17, 24);
            MinimumSize = new Size(980, 680);
            StartPosition = FormStartPosition.CenterScreen;
            KeyPreview = true;

            try
            {
                string icoPath = Path.Combine(_baseDir, "src", "app.ico");
                if (File.Exists(icoPath))
                {
                    Icon = new Icon(icoPath);
                }
            }
            catch { }

            // Start in true borderless fullscreen (F11 toggles windowed mode)
            FormBorderStyle = FormBorderStyle.None;
            WindowState = FormWindowState.Maximized;

            _webView = new WebView2
            {
                Dock = DockStyle.Fill,
                DefaultBackgroundColor = Color.FromArgb(11, 17, 24)
            };
            Controls.Add(_webView);

            KeyDown += MainForm_KeyDown;
            Load += MainForm_Load;
        }

        private void MainForm_KeyDown(object sender, KeyEventArgs e)
        {
            if (e.KeyCode == Keys.F11)
            {
                ToggleFullscreen();
                e.Handled = true;
            }
            else if (e.KeyCode == Keys.Escape && _isFullscreen)
            {
                ToggleFullscreen();
                e.Handled = true;
            }
        }

        protected override bool ProcessCmdKey(ref Message msg, Keys keyData)
        {
            if (keyData == Keys.F11)
            {
                ToggleFullscreen();
                return true;
            }
            return base.ProcessCmdKey(ref msg, keyData);
        }

        private void ToggleFullscreen()
        {
            if (_isFullscreen)
            {
                _isFullscreen = false;
                FormBorderStyle = FormBorderStyle.Sizable;
                WindowState = FormWindowState.Normal;
                Size = new Size(1340, 860);
                CenterToScreen();
            }
            else
            {
                _prevBorder = FormBorderStyle;
                _prevState = WindowState;
                _isFullscreen = true;
                FormBorderStyle = FormBorderStyle.None;
                WindowState = FormWindowState.Maximized;
            }
        }

        private async void MainForm_Load(object sender, EventArgs e)
        {
            string indexPath = Path.Combine(_baseDir, "index.html");
            if (!File.Exists(indexPath))
            {
                MessageBox.Show(
                    "لم يتم العثور على ملف index.html بجانب البرنامج:\n" + indexPath,
                    "أكاديمية الشطرنج",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error
                );
                Close();
                return;
            }

            try
            {
                string userDataDir = Path.Combine(_baseDir, ".userdata");
                var env = await CoreWebView2Environment.CreateAsync(null, userDataDir);
                await _webView.EnsureCoreWebView2Async(env);

                var s = _webView.CoreWebView2.Settings;
                s.AreDevToolsEnabled = false;
                s.AreDefaultContextMenusEnabled = false;
                s.AreBrowserAcceleratorKeysEnabled = false;
                s.IsStatusBarEnabled = false;
                s.IsZoomControlEnabled = false;
                s.IsBuiltInErrorPageEnabled = false;

                // Map local folder directly to a virtual HTTPS host (no HTTP server, no ports, works 100% offline!)
                _webView.CoreWebView2.SetVirtualHostNameToFolderMapping(
                    "chess.academy",
                    _baseDir,
                    CoreWebView2HostResourceAccessKind.Allow
                );

                // Intercept F11 / fullscreen toggle button messages from JS
                _webView.CoreWebView2.WebMessageReceived += (sender2, args2) =>
                {
                    try
                    {
                        if (args2.TryGetWebMessageAsString() == "toggle-fullscreen")
                        {
                            BeginInvoke((Action)ToggleFullscreen);
                        }
                    }
                    catch { }
                };

                _webView.CoreWebView2.ContainsFullScreenElementChanged += (sender2, args2) =>
                {
                    if (_webView.CoreWebView2.ContainsFullScreenElement != _isFullscreen)
                    {
                        ToggleFullscreen();
                    }
                };

                _webView.CoreWebView2.NewWindowRequested += (sender2, args2) =>
                {
                    // Open external links (Chess.com / Lichess) safely outside the app
                    if (args2.Uri.StartsWith("https://www.chess.com", StringComparison.OrdinalIgnoreCase) ||
                        args2.Uri.StartsWith("https://lichess.org", StringComparison.OrdinalIgnoreCase))
                    {
                        args2.Handled = true;
                        try
                        {
                            System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(args2.Uri)
                            {
                                UseShellExecute = true
                            });
                        }
                        catch { }
                    }
                };

                _webView.CoreWebView2.Navigate("https://chess.academy/index.html");
            }
            catch (Exception ex)
            {
                MessageBox.Show(
                    "تعذّر تشغيل نافذة البرنامج المستقلة (WebView2):\n" + ex.Message,
                    "أكاديمية الشطرنج",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error
                );
                Close();
            }
        }
    }
}
