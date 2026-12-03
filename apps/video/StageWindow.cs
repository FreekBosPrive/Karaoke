using System;
using System.Threading.Tasks;
using System.ComponentModel;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;
using Screen = System.Windows.Forms.Screen;

namespace Karaoke.Stage;

internal sealed class StageWindow : Window
{
    private static readonly string DisplayPreferencePath = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "KaraokeStage", "display.txt");
    private readonly WebView2CompositionControl video = new();
    private readonly WebView2CompositionControl alternateVideo = new();
    private readonly WebView2CompositionControl graphics = new() { DefaultBackgroundColor = System.Drawing.Color.Transparent };
    private readonly TextBlock status = new() { FontSize = 23, Foreground = Brushes.White, TextAlignment = TextAlignment.Center, TextWrapping = TextWrapping.Wrap, Margin = new Thickness(30), VerticalAlignment = VerticalAlignment.Center };
    private readonly Uri stageUrl;
    private PartyVideoMixer? partyMixer;
    private CoreWebView2Environment? browserEnvironment;
    private IdleMusicWindow? idleMusic;
    private bool stageIdle;
    private bool idleMusicEnabled = true;
    private int idleVolume = 35;
    private (int PreviewSeconds, int FadeSeconds) idleTiming = (10, 2);
    private bool karaokeRequested;
    private MediaPlayer? boom;
    private MediaPlayer? applause;
    private bool reportTiming;
    private bool closed;

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool SetWindowPos(nint window, nint after, int x, int y, int width, int height, uint flags);

    public StageWindow(Uri stageUrl, bool signIn)
    {
        this.stageUrl = stageUrl;
        Title = signIn ? "Karaoke • YouTube sign-in" : "Karaoke Stage";
        Icon = BitmapFrame.Create(new Uri("pack://application:,,,/Icons/Stage.ico"));
        Background = Brushes.Black;
        status.Text = signIn ? "Opening YouTube…" : "Connecting stage display…";
        var videoLayer = new Border { Child = video };
        var alternateLayer = new Border { Child = alternateVideo, Opacity = 0, IsHitTestVisible = false };
        Panel.SetZIndex(graphics, 2);
        Panel.SetZIndex(status, 3);
        Content = signIn ? new Grid { Children = { videoLayer, status } } : new Grid { Children = { videoLayer, alternateLayer, graphics, status } };
        if (signIn)
        {
            Width = 1100;
            Height = 750;
            WindowStartupLocation = WindowStartupLocation.CenterScreen;
        }
        else
        {
            WindowStyle = WindowStyle.None;
            ResizeMode = ResizeMode.NoResize;
            Topmost = true;
            SourceInitialized += (_, _) =>
            {
                var displays = Screen.AllScreens;
                var preferredName = ReadDisplayPreference();
                var screen = displays.FirstOrDefault(display => SameDisplay(display.DeviceName, preferredName))
                    ?? displays.FirstOrDefault(display => !display.Primary) ?? Screen.PrimaryScreen!;
                MoveToScreen(screen);
                if (preferredName is null) SaveDisplayPreference(screen.DeviceName);
            };
            PreviewMouseDown += (_, args) =>
            {
                if (args.ChangedButton == MouseButton.Right) args.Handled = true;
            };
            PreviewMouseUp += OpenStageMenu;
        }
        Loaded += async (_, _) =>
        {
            try
            {
                var profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "KaraokeOverlayPrototype", "WebView2");
                var environment = await CoreWebView2Environment.CreateAsync(userDataFolder: profile);
                if (closed) return;
                await video.EnsureCoreWebView2Async(environment);
                if (closed) return;
                if (signIn)
                {
                    video.CoreWebView2.Navigate("https://www.youtube.com/");
                    status.Visibility = Visibility.Collapsed;
                    return;
                }

                try { await alternateVideo.EnsureCoreWebView2Async(environment); }
                catch (Exception error) { System.Diagnostics.Trace.TraceWarning($"Party video crossfade unavailable: {error.Message}"); }
                if (closed) return;
                partyMixer = new PartyVideoMixer(videoLayer, video.CoreWebView2, alternateLayer, alternateVideo.CoreWebView2,
                    ReportPlayback, ReportPlaybackProgress, ReportPartyPlayback, ReportPartyProgress);
                browserEnvironment = environment;
                boom = OpenCue("Boom.mp3");
                applause = OpenCue("Applause.mp3");
                await graphics.EnsureCoreWebView2Async(environment);
                if (closed) return;
                var core = graphics.CoreWebView2;
                core.Settings.AreDefaultContextMenusEnabled = false;
                core.Settings.AreDevToolsEnabled = false;
                core.NewWindowRequested += (_, args) => args.Handled = true;
                core.NavigationStarting += (_, args) =>
                {
                    args.Cancel = !IsStageUrl(args.Uri);
                    if (!args.Cancel)
                    {
                        partyMixer.Stop();
                        partyMixer.KaraokePlayer.Stop();
                        karaokeRequested = false;
                        stageIdle = false;
                        idleMusic?.Stop();
                        boom?.Stop();
                        applause?.Stop();
                    }
                };
                core.NavigationCompleted += (_, args) =>
                {
                    if (args.IsSuccess && IsStageUrl(core.Source)) status.Visibility = Visibility.Collapsed;
                    else if (!args.IsSuccess && args.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled)
                    {
                        status.Text = $"Could not load the stage display ({args.WebErrorStatus}).\nAlt+F4 to close.";
                        status.Visibility = Visibility.Visible;
                    }
                };
                core.WebMessageReceived += OnStageMessage;
                await core.AddScriptToExecuteOnDocumentCreatedAsync($"if (window.top === window && location.href === {JsonSerializer.Serialize(stageUrl.AbsoluteUri)}) window.karaokeStage = true;");
                if (!closed) core.Navigate(stageUrl.AbsoluteUri);
            }
            catch (Exception error) when (!closed)
            {
                status.Text = $"Could not open Karaoke Stage.\n{error.Message}\nAlt+F4 to close.";
            }
            catch (Exception) when (closed) { }
        };
        Closed += (_, _) =>
        {
            closed = true;
            partyMixer?.Stop();
            partyMixer?.KaraokePlayer.Stop();
            idleMusic?.Shutdown();
            boom?.Close();
            applause?.Close();
            graphics.Dispose();
            alternateVideo.Dispose();
            video.Dispose();
        };
    }

    private void OpenStageMenu(object sender, MouseButtonEventArgs args)
    {
        if (args.ChangedButton != MouseButton.Right) return;
        args.Handled = true;

        var current = Screen.FromHandle(new WindowInteropHelper(this).Handle);
        var menu = new ContextMenu { Placement = PlacementMode.MousePoint, PlacementTarget = this };
        foreach (var screen in Screen.AllScreens.OrderBy(display => display.DeviceName, StringComparer.OrdinalIgnoreCase))
        {
            var name = screen.DeviceName.Replace(@"\\.\DISPLAY", "Display ", StringComparison.OrdinalIgnoreCase);
            var primary = screen.Primary ? " (primary)" : "";
            var item = new MenuItem
            {
                Header = $"{name} — {screen.Bounds.Width} × {screen.Bounds.Height}{primary}",
                IsCheckable = true,
                IsChecked = SameDisplay(screen.DeviceName, current.DeviceName),
            };
            item.Click += (_, _) =>
            {
                var target = Screen.AllScreens.FirstOrDefault(display => SameDisplay(display.DeviceName, screen.DeviceName));
                if (target is null) return;
                try
                {
                    MoveToScreen(target);
                    SaveDisplayPreference(target.DeviceName);
                }
                catch (Win32Exception error)
                {
                    MessageBox.Show(this, error.Message, "Could not move Karaoke Stage", MessageBoxButton.OK, MessageBoxImage.Warning);
                }
            };
            menu.Items.Add(item);
        }

        menu.Items.Add(new Separator());
        var restartIdle = new MenuItem { Header = "Restart idle screen", IsEnabled = CanRestartIdleScreen() };
        restartIdle.Click += (_, _) => RestartIdleScreen();
        menu.Items.Add(restartIdle);
        var players = new MenuItem { Header = "Idle music players", IsEnabled = idleMusicEnabled && browserEnvironment is not null };
        players.Click += (_, _) =>
        {
            var window = GetIdleMusicWindow();
            if (window is null) return;
            window.WindowState = WindowState.Normal;
            window.Activate();
        };
        menu.Items.Add(players);
        var exit = new MenuItem { Header = "Exit" };
        exit.Click += (_, _) => Close();
        menu.Items.Add(exit);
        menu.IsOpen = true;
    }

    private void MoveToScreen(Screen screen)
    {
        var bounds = screen.Bounds;
        const uint noZOrderOrActivate = 0x0014;
        if (!SetWindowPos(new WindowInteropHelper(this).Handle, 0, bounds.Left, bounds.Top, bounds.Width, bounds.Height, noZOrderOrActivate))
            throw new Win32Exception();
    }

    private static bool SameDisplay(string name, string? other) =>
        string.Equals(name, other, StringComparison.OrdinalIgnoreCase);

    private static string? ReadDisplayPreference()
    {
        try
        {
            var name = File.ReadAllText(DisplayPreferencePath).Trim();
            return name.Length > 0 ? name : null;
        }
        catch (IOException) { return null; }
        catch (UnauthorizedAccessException) { return null; }
    }

    private static void SaveDisplayPreference(string name)
    {
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(DisplayPreferencePath)!);
            File.WriteAllText(DisplayPreferencePath, name);
        }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }

    private bool IsStageUrl(string? source) => string.Equals(source, stageUrl.AbsoluteUri, StringComparison.Ordinal);

    private bool CanRestartIdleScreen() => !closed && stageIdle && !karaokeRequested && partyMixer is { IsActive: false };

    private void RestartIdleScreen()
    {
        if (!CanRestartIdleScreen() || graphics.CoreWebView2 is not { } core || !IsStageUrl(core.Source)) return;
        idleMusic?.Shutdown();
        idleMusic = null;
        core.PostWebMessageAsJson(JsonSerializer.Serialize(new { type = "idleReset" }));
        if (idleVolume > 0) GetIdleMusicWindow()?.Start();
    }

    private IdleMusicWindow? GetIdleMusicWindow()
    {
        if (!idleMusicEnabled) return null;
        if (idleMusic is not null) return idleMusic;
        if (browserEnvironment is null || closed) return null;
        var window = new IdleMusicWindow(browserEnvironment, stageUrl, ReportIdleTrack) { Volume = idleVolume, Timing = idleTiming };
        idleMusic = window;
        window.Show();
        var stageDisplay = Screen.FromHandle(new WindowInteropHelper(this).Handle);
        var hostDisplay = Screen.AllScreens.FirstOrDefault(display => display.Primary && !SameDisplay(display.DeviceName, stageDisplay.DeviceName))
            ?? Screen.AllScreens.FirstOrDefault(display => !SameDisplay(display.DeviceName, stageDisplay.DeviceName)) ?? stageDisplay;
        var area = hostDisplay.WorkingArea;
        const uint noResizeOrZOrderOrActivate = 0x0015;
        SetWindowPos(new WindowInteropHelper(window).Handle, 0, area.Left + 24, area.Top + 24, 0, 0, noResizeOrZOrderOrActivate);
        return window;
    }

    private void OnStageMessage(object? sender, CoreWebView2WebMessageReceivedEventArgs args)
    {
        if (!IsStageUrl(args.Source) || partyMixer is not { } mixer) return;
        using var document = JsonDocument.Parse(args.WebMessageAsJson);
        var data = document.RootElement;
        if (data.ValueKind != JsonValueKind.Object || !TryRead(data, "type", out var type)) return;
        if (type == "audio" && data.TryGetProperty("levels", out var levels) && levels.ValueKind == JsonValueKind.Object &&
            TryReadLevel(levels, "youtube", out var youtubeLevel) && TryReadLevel(levels, "boom", out var boomLevel) &&
            TryReadLevel(levels, "applause", out var applauseLevel))
        {
            mixer.Volume = youtubeLevel;
            if (boom is not null) boom.Volume = boomLevel / 100d;
            if (applause is not null) applause.Volume = applauseLevel / 100d;
            if (levels.TryGetProperty("idleMusicEnabled", out var idleMusicSetting) && idleMusicSetting.ValueKind is JsonValueKind.True or JsonValueKind.False)
            {
                idleMusicEnabled = idleMusicSetting.GetBoolean();
                if (!idleMusicEnabled)
                {
                    idleMusic?.Shutdown();
                    idleMusic = null;
                }
            }
            if (TryReadLevel(levels, "previewSeconds", out var previewSeconds) && previewSeconds is >= 5 and <= 60 &&
                TryReadLevel(levels, "fadeSeconds", out var fadeSeconds) && fadeSeconds <= Math.Min(10, previewSeconds / 2))
            {
                idleTiming = (previewSeconds, fadeSeconds);
                if (idleMusic is not null) idleMusic.Timing = idleTiming;
            }
            if (TryReadLevel(levels, "idle", out var idleLevel))
            {
                idleVolume = idleLevel;
                if (idleMusic is not null)
                {
                    idleMusic.Volume = idleLevel;
                    if (idleLevel == 0) idleMusic.Stop();
                }
            }
        }
        if (type == "idle" && data.TryGetProperty("enabled", out var enabled))
        {
            if (enabled.ValueKind is JsonValueKind.True or JsonValueKind.False)
            {
                var musicEnabled = enabled.GetBoolean();
                stageIdle = data.TryGetProperty("stageIdle", out var idleState) && idleState.ValueKind is JsonValueKind.True or JsonValueKind.False
                    ? idleState.GetBoolean() : musicEnabled;
                if (!musicEnabled) idleMusic?.Stop();
                if (musicEnabled && !karaokeRequested && !mixer.IsActive && idleVolume > 0) GetIdleMusicWindow()?.Start();
            }
        }
        if (type == "sound" && TryRead(data, "cue", out var cue) && data.TryGetProperty("playing", out var playing))
        {
            var sound = cue switch { "boom" => boom, "applause" => applause, _ => null };
            if (sound is null) return;
            if (playing.ValueKind == JsonValueKind.False) sound.Stop();
            if (playing.ValueKind == JsonValueKind.True)
            {
                sound.Position = TimeSpan.Zero;
                sound.Play();
            }
        }
        // Party music reuses the existing YouTube engine but has distinct commands.
        // Only the trusted Stage page can send these messages (source checked above).
        if (type == "party.play" && !karaokeRequested && TryRead(data, "entryId", out var partyEntryId) &&
            TryRead(data, "youtubeId", out var partyYoutubeId) &&
            Regex.IsMatch(partyEntryId, "\\A[a-zA-Z0-9_-]{1,100}\\z") &&
            Regex.IsMatch(partyYoutubeId, "\\A[a-zA-Z0-9_-]{11}\\z"))
        {
            idleMusic?.Stop();
            applause?.Stop();
            reportTiming = false;
            var queueId = TryRead(data, "queueId", out var currentQueueId) && Regex.IsMatch(currentQueueId, "\\A[a-zA-Z0-9_-]{1,100}\\z") ? currentQueueId : null;
            mixer.Play(partyEntryId, partyYoutubeId, queueId);
        }
        if (type == "party.cue" && TryRead(data, "entryId", out var cueEntryId))
        {
            if (TryRead(data, "queueId", out var queueId) && Regex.IsMatch(queueId, "\\A[a-zA-Z0-9_-]{1,100}\\z") &&
                TryRead(data, "youtubeId", out var cueYoutubeId) && Regex.IsMatch(cueYoutubeId, "\\A[a-zA-Z0-9_-]{11}\\z"))
                mixer.Cue(cueEntryId, queueId, cueYoutubeId);
            else mixer.Cue(cueEntryId, null, null);
        }
        if (type == "party.stop" && mixer.IsActive)
        {
            if (data.TryGetProperty("fade", out var fade) && fade.ValueKind == JsonValueKind.True)
                _ = mixer.FadeOutAsync();
            else mixer.Stop();
        }
        if (type == "stop")
        {
            karaokeRequested = false;
            if (!mixer.IsActive) mixer.KaraokePlayer.Stop();
            boom?.Stop();
        }
        if (type == "play" && TryRead(data, "entryId", out var entryId) &&
            TryRead(data, "youtubeId", out var youtubeId) && Regex.IsMatch(entryId, "\\A[a-zA-Z0-9_-]{1,128}\\z") &&
            Regex.IsMatch(youtubeId, "\\A[a-zA-Z0-9_-]{11}\\z"))
        {
            karaokeRequested = true;
            mixer.Stop();
            idleMusic?.Stop();
            applause?.Stop();
            reportTiming = data.TryGetProperty("reportTiming", out var timing) && timing.ValueKind == JsonValueKind.True;
            mixer.KaraokePlayer.Play(entryId, youtubeId);
        }
    }

    private static MediaPlayer? OpenCue(string filename)
    {
        var path = Path.Combine(AppContext.BaseDirectory, "Sounds", filename);
        if (!File.Exists(path)) return null;
        var sound = new MediaPlayer();
        sound.Open(new Uri(path));
        return sound;
    }

    private static bool TryRead(JsonElement data, string key, out string value)
    {
        value = data.TryGetProperty(key, out var property) && property.ValueKind == JsonValueKind.String ? property.GetString() ?? "" : "";
        return value.Length > 0;
    }

    private static bool TryReadLevel(JsonElement data, string key, out int value)
    {
        value = 0;
        return data.TryGetProperty(key, out var property) && property.ValueKind == JsonValueKind.Number &&
            property.TryGetInt32(out value) && value is >= 0 and <= 100;
    }

    private void ReportPlayback(string type, string entryId, string? message)
    {
        if (!closed && graphics.CoreWebView2 is { } core && IsStageUrl(core.Source))
            core.PostWebMessageAsJson(JsonSerializer.Serialize(new { type, entryId, message }));
    }

    private void ReportPartyPlayback(string type, string entryId, string? message, string? handoffId)
    {
        if (!closed && graphics.CoreWebView2 is { } core && IsStageUrl(core.Source))
            core.PostWebMessageAsJson(JsonSerializer.Serialize(new { type = $"party.{type}", entryId, message, handoffId }));
    }

    private void ReportIdleTrack(string? label)
    {
        if (!closed && graphics.CoreWebView2 is { } core && IsStageUrl(core.Source))
            core.PostWebMessageAsJson(JsonSerializer.Serialize(new { type = "idleTrack", label }));
    }

    private void ReportPlaybackProgress(string entryId, double position, double duration)
    {
        if (reportTiming && !closed && graphics.CoreWebView2 is { } core && IsStageUrl(core.Source))
            core.PostWebMessageAsJson(JsonSerializer.Serialize(new { type = "progress", entryId, position, duration }));
    }

    private void ReportPartyProgress(string entryId, double position, double duration)
    {
        if (!closed && graphics.CoreWebView2 is { } core && IsStageUrl(core.Source))
            core.PostWebMessageAsJson(JsonSerializer.Serialize(new { type = "party.progress", entryId, position, duration }));
    }
}
