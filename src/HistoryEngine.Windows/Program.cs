using System.Text;

namespace HistoryEngine.Windows;

internal static class Program
{
    /// <summary>First argument that makes this program the engine instead of the window.</summary>
    public const string EngineSwitch = "--engine";

    [STAThread]
    private static int Main(string[] args)
    {
        if (args is [EngineSwitch, .. var rest]) return RunEngine(rest);

        ApplicationConfiguration.Initialize();
        Application.SetColorMode(SystemColorMode.Dark); // As the pages are.
        Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
        Application.ThreadException += (_, e) => Report(e.Exception);
        AppDomain.CurrentDomain.UnhandledException += (_, e) => Report(e.ExceptionObject as Exception);

        // One window per data folder: two would compete for the same settings and the same worlds.
        string name = "HistoriaExtera-" + Convert.ToHexString(
            System.Security.Cryptography.SHA256.HashData(Encoding.UTF8.GetBytes(AppPaths.Data.ToUpperInvariant())))[..16];
        using var raise = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\" + name, out bool first);
        if (!first)
        {
            raise.Set();
            return 0;
        }

        try
        {
            AppSettings settings = AppSettings.Load();
            Words.Language = settings.Language ?? Words.Language;
            if (FirstFolder(settings) is not string worlds) return 0;
            using var window = new MainWindow(settings, worlds);
            RegisteredWaitHandle wait = ThreadPool.RegisterWaitForSingleObject(
                raise, (_, _) => window.ComeForward(), null, Timeout.Infinite, executeOnlyOnce: false);
            Application.Run(window);
            wait.Unregister(null);
            return 0;
        }
        catch (Exception cause)
        {
            Report(cause);
            return 1;
        }
    }

    /// <summary>
    /// Runs the command line engine in this process. A program without a console has no encoding
    /// for its output, so it is settled here: names are not all plain letters.
    /// </summary>
    private static int RunEngine(string[] args)
    {
        var utf8 = new UTF8Encoding(encoderShouldEmitUTF8Identifier: false);
        Console.SetIn(new StreamReader(Console.OpenStandardInput(), utf8));
        Console.SetOut(TextWriter.Synchronized(new StreamWriter(Console.OpenStandardOutput(), utf8) { AutoFlush = true }));
        Console.SetError(TextWriter.Synchronized(new StreamWriter(Console.OpenStandardError(), utf8) { AutoFlush = true }));
        return HistoryEngine.Cli.Program.Main(args);
    }

    /// <summary>The folder of worlds to open: the one from last time, or the reader's choice.</summary>
    private static string? FirstFolder(AppSettings settings)
    {
        if (AppPaths.WorldsOverride is string given) return given;
        if (settings.Worlds is string known && Directory.Exists(known)) return known;

        string usual = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), "Historia Extera");
        var use = new TaskDialogCommandLinkButton(Words.UseThisFolder, usual);
        var other = new TaskDialogCommandLinkButton(Words.ChooseFolder);
        TaskDialogButton picked = TaskDialog.ShowDialog(new TaskDialogPage
        {
            Caption = "Historia Extera",
            Heading = Words.WhereAreWorlds,
            Text = settings.Worlds is string lost ? Words.FolderGone(lost) : Words.WhereAreWorldsMore,
            Buttons = { use, other, TaskDialogButton.Cancel },
            DefaultButton = use,
        });
        string? folder = picked == use ? usual : picked == other ? MainWindow.AskFolder(null, usual) : null;
        if (folder is null) return null;
        settings.Worlds = folder;
        settings.Save();
        return folder;
    }

    private static void Report(Exception? cause)
    {
        string file = Path.Combine(AppPaths.Data, "error.log");
        try
        {
            Directory.CreateDirectory(AppPaths.Data);
            File.AppendAllText(file, $"{DateTime.Now:s} {cause}{Environment.NewLine}{Environment.NewLine}");
        }
        catch (Exception unwritten) when (unwritten is IOException or UnauthorizedAccessException)
        {
        }

        if (!AppPaths.Offscreen) MessageBox.Show($"{cause?.Message}\n\n{file}", "Historia Extera", MessageBoxButtons.OK, MessageBoxIcon.Error);
    }
}
