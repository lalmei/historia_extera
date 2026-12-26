using System.Diagnostics;
using System.Runtime.InteropServices;
using HistoryEngine.LocalServer;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace HistoryEngine.Windows;

/// <summary>The app's one window: a short menu above the viewer.</summary>
internal sealed class MainWindow : Form
{
    /// <summary>
    /// Any free number would do. It stays the same from one launch to the next because the pages'
    /// language, quality and other choices are kept by address.
    /// </summary>
    private const int UsualPort = 47315;

    private const string LanguageMark = "language:";

    private const string LanguageScript = $$"""
        if (window === top) addEventListener('DOMContentLoaded', () => {
          const page = document.documentElement;
          const say = () => chrome.webview.postMessage('{{LanguageMark}}' + page.lang);
          new MutationObserver(say).observe(page, { attributeFilter: ['lang'] });
          say();
        });
        """;

    private readonly AppSettings _settings;
    private readonly string _worlds;
    private readonly ChildJob _job = new();
    private readonly MenuStrip _menu = new();
    private readonly Label _loading = new()
    {
        Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleCenter, Text = Words.Loading,
    };

    private WebView2 _view;
    private Process? _browser;
    private ViewerServer? _server;
    private FormWindowState _before;

    public MainWindow(AppSettings settings, string worlds)
    {
        _settings = settings;
        _worlds = worlds;
        Text = "Historia Extera";
        Icon = Icon.ExtractAssociatedIcon(Environment.ProcessPath!);
        MinimumSize = new Size(640, 480);
        AutoScaleMode = AutoScaleMode.Dpi;
        Place();
        BuildMenu();
        _view = NewView();
        Controls.Add(_loading);
        Controls.Add(_menu);
        MainMenuStrip = _menu;
    }

    private WebView2 NewView()
    {
        var view = new WebView2 { Dock = DockStyle.Fill, Visible = false };
        // While the page has the keyboard, the menu never sees its own shortcuts.
        view.KeyDown += (_, e) =>
        {
            if (e.KeyCode == Keys.F11) ToggleFullScreen();
            else if (e is { Control: true, KeyCode: Keys.O }) OpenFolder();
            else if (e is { Alt: true, KeyCode: Keys.Home }) GoHome();
            else return;
            e.Handled = true;
        };
        Controls.Add(view);
        view.BringToFront(); // Docked last, so it takes what the menu leaves.
        return view;
    }

    protected override bool ShowWithoutActivation => AppPaths.Offscreen;

    public static string? AskFolder(IWin32Window? owner, string start)
    {
        using var dialog = new FolderBrowserDialog
        {
            Description = Words.PickFolder,
            UseDescriptionForTitle = true,
            InitialDirectory = Directory.Exists(start)
                ? start
                : Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments),
        };
        return dialog.ShowDialog(owner) == DialogResult.OK ? dialog.SelectedPath : null;
    }

    /// <summary>Shows this window when the program is started a second time. Called from another thread.</summary>
    public void ComeForward()
    {
        if (!IsHandleCreated) return;
        BeginInvoke(() =>
        {
            if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
            Activate();
        });
    }

    protected override async void OnLoad(EventArgs e)
    {
        base.OnLoad(e);
        try
        {
            await OpenAsync();
        }
        catch (WebView2RuntimeNotFoundException)
        {
            OfferWebView();
            Close();
        }
        catch (Exception cause)
        {
            Application.OnThreadException(cause);
            Close();
        }
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        base.OnFormClosing(e);
        if (e.CloseReason == CloseReason.UserClosing && _server is { Busy: true } && !AppPaths.Offscreen)
        {
            var quit = new TaskDialogButton(Words.QuitAnyway);
            var stay = new TaskDialogButton(Words.GoBack);
            e.Cancel = TaskDialog.ShowDialog(this, new TaskDialogPage
            {
                Caption = Text, Heading = Words.WorldInProgress, Text = Words.QuitLosesIt,
                Icon = TaskDialogIcon.Warning, Buttons = { quit, stay }, DefaultButton = stay,
            }) != quit;
        }

        if (e.Cancel || AppPaths.Offscreen) return;
        Rectangle bounds = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
        _settings.Window = [bounds.X, bounds.Y, bounds.Width, bounds.Height];
        _settings.Maximized = WindowState == FormWindowState.Maximized;
        _settings.Save();
    }

    protected override void Dispose(bool disposing)
    {
        // Closing the window disposes it once, and leaving Main once more.
        if (disposing && !IsDisposed)
        {
            _view.Dispose();
            // It writes the pages' settings down as it leaves, so it is given the time.
            _browser?.WaitForExit(3000);
            _browser?.Dispose();
            // On another thread: this one no longer runs what the server would wait for.
            if (_server is ViewerServer server) Task.Run(async () => await server.DisposeAsync()).Wait(TimeSpan.FromSeconds(3));
            _job.Dispose();
            _menu.Dispose();
            _loading.Dispose();
        }

        base.Dispose(disposing);
    }

    private async Task OpenAsync()
    {
        if (!File.Exists(Path.Combine(AppPaths.Viewer, "index.html"))) throw new FileNotFoundException(Words.NoViewer);

        // Asked for first, so a computer without it is told so instead of shown an empty window.
        CoreWebView2Environment.GetAvailableBrowserVersionString();
        var options = new CoreWebView2EnvironmentOptions
        {
            // Pages cannot choose a card themselves: Edge ignores what WebGL asks for.
            AdditionalBrowserArguments = _settings.FastGraphics ? "--force_high_performance_gpu" : "",
        };
        _server = await Task.Run(() => ViewerServer.StartAsync(new ViewerServerOptions
        {
            Viewer = AppPaths.Viewer,
            Worlds = _worlds,
            Trash = AppPaths.Trash,
            Engine = [Environment.ProcessPath!, Program.EngineSwitch],
            Port = AppPaths.Offscreen ? 0 : UsualPort,
            Adopt = _job.Adopt,
        }));

        await ShowPagesAsync(options);
        CoreWebView2 core = _view.CoreWebView2;
        try
        {
            // Ends with this window as well, even a killed one. Left behind, it would hold the
            // pages' folder and keep the next launch waiting.
            _browser = Process.GetProcessById((int)core.BrowserProcessId);
            _job.Adopt(_browser);
        }
        catch (ArgumentException)
        {
            // Gone already; PageFailed will say so.
        }

        core.Settings.IsStatusBarEnabled = false;
        core.Settings.IsGeneralAutofillEnabled = false;
        core.NavigationStarting += (_, e) =>
        {
            if (IsOurs(e.Uri)) return;
            e.Cancel = true;
            Launch(e.Uri);
        };
        core.NewWindowRequested += (_, e) =>
        {
            if (IsOurs(e.Uri)) return;
            e.Handled = true;
            Launch(e.Uri);
        };
        core.DocumentTitleChanged += (_, _) => Text = core.DocumentTitle is { Length: > 0 } title ? title : "Historia Extera";
        core.ContainsFullScreenElementChanged += (_, _) => FullScreen(core.ContainsFullScreenElement);
        core.WindowCloseRequested += (_, _) => Close();
        core.ProcessFailed += PageFailed;
        core.DOMContentLoaded += (_, _) =>
        {
            _view.Visible = true;
            _loading.Visible = false;
        };

        // The menu speaks the language chosen in the page.
        core.WebMessageReceived += (_, e) =>
        {
            if (IsOurs(e.Source) && e.TryGetWebMessageAsString() is string said && said.StartsWith(LanguageMark)) Speak(said[LanguageMark.Length..]);
        };
        await core.AddScriptToExecuteOnDocumentCreatedAsync(LanguageScript);

        CoreWebView2Cookie key = core.CookieManager.CreateCookie(ViewerServer.KeyCookie, _server.Key, _server.Address.Host, "/");
        key.IsHttpOnly = true;
        key.SameSite = CoreWebView2CookieSameSiteKind.Strict;
        core.CookieManager.AddOrUpdateCookie(key);
        GoHome();
    }

    /// <summary>
    /// Starts the control the pages are shown in. Its folder may still be held for a moment by the
    /// window before this one, when that was closed a second ago, so a refusal is tried again.
    /// </summary>
    private async Task ShowPagesAsync(CoreWebView2EnvironmentOptions options)
    {
        const int InUse = unchecked((int)0x800700AA), OtherOptions = unchecked((int)0x8007139F);
        for (int left = 40; ; left--)
        {
            try
            {
                await _view.EnsureCoreWebView2Async(
                    await CoreWebView2Environment.CreateAsync(null, Path.Combine(AppPaths.Data, "Pages"), options));
                return;
            }
            catch (COMException cause) when (left > 0 && !IsDisposed && (cause.HResult is InUse or OtherOptions))
            {
                Controls.Remove(_view);
                _view.Dispose();
                _view = NewView();
                _loading.BringToFront();
                await Task.Delay(250);
            }
        }
    }

    private bool IsOurs(string uri) =>
        !Uri.TryCreate(uri, UriKind.Absolute, out Uri? to) || to.Scheme is "about" or "blob" or "data" ||
        (to.Scheme == _server!.Address.Scheme && to.Authority == _server.Address.Authority);

    private void GoHome()
    {
        if (_view.CoreWebView2 is CoreWebView2 core) core.Navigate(_server!.Address.ToString());
    }

    private void Speak(string language)
    {
        if (language.Length != 2 || language == Words.Language) return;
        Words.Language = language;
        _settings.Language = language;
        _settings.Save();
        BuildMenu();
    }

    private void PageFailed(object? sender, CoreWebView2ProcessFailedEventArgs e)
    {
        // The others, the graphics one among them, are started again without being asked.
        if (e.ProcessFailedKind is not (CoreWebView2ProcessFailedKind.RenderProcessExited or
            CoreWebView2ProcessFailedKind.RenderProcessUnresponsive)) return;
        if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessUnresponsive) return; // It may only be busy.
        BeginInvoke(() =>
        {
            if (AppPaths.Offscreen ||
                MessageBox.Show(this, Words.PageStopped, Text, MessageBoxButtons.YesNo, MessageBoxIcon.Warning) == DialogResult.Yes)
            {
                _view.CoreWebView2.Reload();
            }
        });
    }

    private void BuildMenu()
    {
        _menu.Items.Clear();
        var file = new ToolStripMenuItem(Words.File);
        file.DropDownItems.Add(Item(Words.OpenFolder, OpenFolder, Keys.Control | Keys.O));
        file.DropDownItems.Add(Item(Words.ShowFolder, () => Launch(_server?.WorldsFolder ?? _worlds)));
        file.DropDownItems.Add(Item(Words.ShowDeleted, () =>
        {
            Directory.CreateDirectory(AppPaths.Trash);
            Launch(AppPaths.Trash);
        }));
        file.DropDownItems.Add(new ToolStripSeparator());
        file.DropDownItems.Add(Item(Words.Quit, Close));

        var view = new ToolStripMenuItem(Words.View);
        view.DropDownItems.Add(Item(Words.Home, GoHome, Keys.Alt | Keys.Home));
        view.DropDownItems.Add(Item(Words.Back, () => _view.GoBack()));
        view.DropDownItems.Add(Item(Words.Reload, () => _view.CoreWebView2?.Reload(), Keys.F5));
        view.DropDownItems.Add(Item(Words.FullScreen, ToggleFullScreen, Keys.F11));
        view.DropDownItems.Add(new ToolStripSeparator());
        var fast = new ToolStripMenuItem(Words.FastGraphics) { Checked = _settings.FastGraphics, CheckOnClick = true };
        fast.Click += (_, _) =>
        {
            _settings.FastGraphics = fast.Checked;
            _settings.Save();
            MessageBox.Show(this, Words.NextStart, Text, MessageBoxButtons.OK, MessageBoxIcon.Information);
        };
        view.DropDownItems.Add(fast);

        var help = new ToolStripMenuItem(Words.Help);
        help.DropDownItems.Add(Item(Words.Licences, () => Launch(Path.Combine(AppContext.BaseDirectory, "licences"))));
        help.DropDownItems.Add(Item(Words.About, () => MessageBox.Show(
            this,
            Words.AboutText(Application.ProductVersion.Split('+')[0], _view.CoreWebView2?.Environment.BrowserVersionString ?? "?"),
            "Historia Extera")));

        _menu.Items.AddRange([file, view, help]);
    }

    private static ToolStripMenuItem Item(string text, Action act, Keys keys = Keys.None) =>
        new(text, null, (_, _) => act()) { ShortcutKeys = keys };

    private void OpenFolder()
    {
        if (_server is null || AskFolder(this, _server.WorldsFolder) is not string folder) return;
        if (!_server.Open(folder))
        {
            MessageBox.Show(this, Words.FolderBusy, Words.WorldInProgress, MessageBoxButtons.OK, MessageBoxIcon.Information);
            return;
        }

        _settings.Worlds = folder;
        _settings.Save();
        GoHome();
    }

    private void ToggleFullScreen() => FullScreen(FormBorderStyle != FormBorderStyle.None);

    private void FullScreen(bool on)
    {
        if (on == (FormBorderStyle == FormBorderStyle.None)) return;
        if (on) _before = WindowState;
        _menu.Visible = !on;
        // Through the normal state: a window already maximised would keep room for the taskbar.
        WindowState = FormWindowState.Normal;
        FormBorderStyle = on ? FormBorderStyle.None : FormBorderStyle.Sizable;
        WindowState = on ? FormWindowState.Maximized : _before;
    }

    private void Place()
    {
        if (AppPaths.Offscreen)
        {
            StartPosition = FormStartPosition.Manual;
            ShowInTaskbar = false;
            Rectangle all = SystemInformation.VirtualScreen;
            Bounds = new Rectangle(all.Right + 100, all.Top, 1600, 900);
            return;
        }

        StartPosition = FormStartPosition.CenterScreen;
        Size = new Size(1400, 900);
        if (_settings.Window is [int x, int y, int width, int height])
        {
            var last = new Rectangle(x, y, width, height);
            // A screen may have been unplugged since.
            if (Screen.AllScreens.Any(s => s.WorkingArea.IntersectsWith(Rectangle.Inflate(last, -80, -80))))
            {
                StartPosition = FormStartPosition.Manual;
                Bounds = last;
            }
        }

        if (_settings.Maximized || _settings.Window is null) WindowState = FormWindowState.Maximized;
    }

    private void OfferWebView()
    {
        if (AppPaths.Offscreen) return;
        var get = new TaskDialogButton(Words.GetWebView);
        if (TaskDialog.ShowDialog(this, new TaskDialogPage
            {
                Caption = Text, Heading = Words.NoWebView, Text = Words.NoWebViewMore,
                Icon = TaskDialogIcon.Error, Buttons = { get, TaskDialogButton.Close },
            }) == get)
        {
            Launch("https://developer.microsoft.com/microsoft-edge/webview2/");
        }
    }

    /// <summary>Hands a web address or a folder to whatever Windows opens it with.</summary>
    private static void Launch(string what)
    {
        bool web = Uri.TryCreate(what, UriKind.Absolute, out Uri? uri) && uri.Scheme is "https" or "http" or "mailto";
        if (!web && !Directory.Exists(what)) return;
        try
        {
            Process.Start(new ProcessStartInfo(what) { UseShellExecute = true })?.Dispose();
        }
        catch (System.ComponentModel.Win32Exception)
        {
            // Nothing is set to open it.
        }
    }
}
