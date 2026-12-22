using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Windows.Forms;

namespace ChessAcademySetup
{
    static class Program
    {
        [STAThread]
        static void Main()
        {
            string installDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "ChessAcademy"
            );

            DialogResult confirm = MessageBox.Show(
                "مرحباً بك في مثبّت أكاديمية الشطرنج (Chess Academy v2.0)!\n\n" +
                "سيتم تثبيت البرنامج (مع Stockfish 10 والأصوات الطبيعية أوفلاين) في:\n" +
                installDir + "\n\n" +
                "وإنشاء اختصار على سطح المكتب وقائمة ابدأ.\n\nهل تريد البدء في التثبيت؟",
                "تثبيت أكاديمية الشطرنج — Setup",
                MessageBoxButtons.YesNo,
                MessageBoxIcon.Information
            );

            if (confirm != DialogResult.Yes) return;

            try
            {
                if (!Directory.Exists(installDir)) Directory.CreateDirectory(installDir);

                string tempZip = Path.Combine(Path.GetTempPath(), "ChessAcademy_Payload_" + Guid.NewGuid().ToString("N") + ".zip");
                using (Stream res = Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.zip"))
                {
                    if (res == null) throw new Exception("لم يتم العثور على حزمة التثبيت المدمجة.");
                    using (FileStream fs = new FileStream(tempZip, FileMode.Create, FileAccess.Write))
                    {
                        res.CopyTo(fs);
                    }
                }

                // Extract cleanly (overwriting existing files)
                using (ZipArchive archive = ZipFile.OpenRead(tempZip))
                {
                    foreach (ZipArchiveEntry entry in archive.Entries)
                    {
                        string destPath = Path.Combine(installDir, entry.FullName.Replace('/', Path.DirectorySeparatorChar));
                        if (string.IsNullOrEmpty(entry.Name))
                        {
                            if (!Directory.Exists(destPath)) Directory.CreateDirectory(destPath);
                            continue;
                        }
                        string parent = Path.GetDirectoryName(destPath);
                        if (!Directory.Exists(parent)) Directory.CreateDirectory(parent);
                        entry.ExtractToFile(destPath, true);
                    }
                }
                try { File.Delete(tempZip); } catch { }

                string exePath = Path.Combine(installDir, "ChessAcademy.exe");
                string icoPath = Path.Combine(installDir, @"src\app.ico");

                // Create Desktop & Start Menu shortcuts via WScript.Shell COM
                CreateShortcut(
                    Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "Chess Academy.lnk"),
                    exePath, installDir, icoPath
                );
                CreateShortcut(
                    Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.StartMenu), @"Programs\Chess Academy.lnk"),
                    exePath, installDir, icoPath
                );

                DialogResult launch = MessageBox.Show(
                    "تم التثبيت بنجاح! 🎉\n\nهل تريد تشغيل أكاديمية الشطرنج الآن؟",
                    "اكتمل التثبيت — Chess Academy",
                    MessageBoxButtons.YesNo,
                    MessageBoxIcon.Information
                );
                if (launch == DialogResult.Yes && File.Exists(exePath))
                {
                    Process.Start(new ProcessStartInfo(exePath) { WorkingDirectory = installDir, UseShellExecute = true });
                }
            }
            catch (Exception ex)
            {
                MessageBox.Show("حدث خطأ أثناء التثبيت:\n" + ex.Message, "خطأ في التثبيت", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }

        private static void CreateShortcut(string shortcutPath, string targetPath, string workDir, string iconPath)
        {
            try
            {
                string parent = Path.GetDirectoryName(shortcutPath);
                if (!Directory.Exists(parent)) Directory.CreateDirectory(parent);
                Type shellType = Type.GetTypeFromProgID("WScript.Shell");
                object shell = Activator.CreateInstance(shellType);
                object sc = shellType.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { shortcutPath });
                Type scType = sc.GetType();
                scType.InvokeMember("TargetPath", BindingFlags.SetProperty, null, sc, new object[] { targetPath });
                scType.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, sc, new object[] { workDir });
                if (File.Exists(iconPath))
                    scType.InvokeMember("IconLocation", BindingFlags.SetProperty, null, sc, new object[] { iconPath });
                scType.InvokeMember("Description", BindingFlags.SetProperty, null, sc, new object[] { "Chess Academy - Offline Chess Coach with Stockfish 10" });
                scType.InvokeMember("Save", BindingFlags.InvokeMethod, null, sc, null);
            }
            catch { }
        }
    }
}
