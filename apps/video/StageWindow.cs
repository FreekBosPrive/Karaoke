using System;
using System.ComponentModel;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Interop;
using System.Windows.Media;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;
using Screen = System.Windows.Forms.Screen;

namespace Karaoke.Stage;

internal sealed class StageWindow : Window
{
    private readonly WebView2CompositionControl video = new();
    private readonly WebView2CompositionControl graphics = new() { DefaultBackgroundColor = System.Drawing.Color.Transparent };
    private readonly TextBlock status = new() { FontSize = 23, Foreground = Brushes.White, TextAlignment = TextAlignment.Center, TextWrapping = TextWrapping.Wrap, Margin = new Thickness(30), VerticalAlignment = VerticalAlignment.Center };
    private readonly Uri stageUrl;
    private YouTubePlayer? player;
    private bool closed;

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool SetWindowPos(nint window, nint after, int x, int y, int width, int height, uint flags);

    public StageWindow(Uri stageUrl, bool signIn)
    {
        this.stageUrl = stageUrl;
        Title = signIn ? "Karaoke • YouTube sign-in" : "Karaoke Stage";
        Background = Brushes.Black;
        status.Text = signIn ? "Opening YouTube…" : "Connecting stage display…";
        Content = signIn ? new Grid { Children = { video, status } } : new Grid { Children = { video, graphics, status } };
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
                var screen = Screen.AllScreens.FirstOrDefault(display => !display.Primary) ?? Screen.PrimaryScreen!;
                var bounds = screen.Bounds;
                if (!SetWindowPos(new WindowInteropHelper(this).Handle, 0, bounds.Left, bounds.Top, bounds.Width, bounds.Height, 0x0014))
                    throw new Win32Exception();
            };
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

                player = new YouTubePlayer(video.CoreWebView2, ReportPlayback);
                await graphics.EnsureCoreWebView2Async(environment);
                if (closed) return;
                var core = graphics.CoreWebView2;
                core.Settings.AreDefaultContextMenusEnabled = false;
                core.Settings.AreDevToolsEnabled = false;
                core.NewWindowRequested += (_, args) => args.Handled = true;
                core.NavigationStarting += (_, args) =>
                {
                    args.Cancel = !IsStageUrl(args.Uri);
                    if (!args.Cancel) player.Stop();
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
            player?.Stop();
            graphics.Dispose();
            video.Dispose();
        };
    }

    private bool IsStageUrl(string? source) => string.Equals(source, stageUrl.AbsoluteUri, StringComparison.Ordinal);

    private void OnStageMessage(object? sender, CoreWebView2WebMessageReceivedEventArgs args)
    {
        if (!IsStageUrl(args.Source) || player is null) return;
        using var document = JsonDocument.Parse(args.WebMessageAsJson);
        var data = document.RootElement;
        if (data.ValueKind != JsonValueKind.Object || !TryRead(data, "type", out var type)) return;
        if (type == "stop") player.Stop();
        if (type == "play" && TryRead(data, "entryId", out var entryId) &&
            TryRead(data, "youtubeId", out var youtubeId) && Regex.IsMatch(entryId, "\\A[a-zA-Z0-9_-]{1,128}\\z") &&
            Regex.IsMatch(youtubeId, "\\A[a-zA-Z0-9_-]{11}\\z")) player.Play(entryId, youtubeId);
    }

    private static bool TryRead(JsonElement data, string key, out string value)
    {
        value = data.TryGetProperty(key, out var property) && property.ValueKind == JsonValueKind.String ? property.GetString() ?? "" : "";
        return value.Length > 0;
    }

    private void ReportPlayback(string type, string entryId, string? message)
    {
        if (!closed && graphics.CoreWebView2 is { } core && IsStageUrl(core.Source))
            core.PostWebMessageAsJson(JsonSerializer.Serialize(new { type, entryId, message }));
    }
}
