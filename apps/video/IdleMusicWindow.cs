using System;
using System.Diagnostics;
using System.Globalization;
using System.Linq;
using System.Net.Http;
using System.Net.Http.Json;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

namespace Karaoke.Stage;

internal sealed class IdleMusicWindow : Window
{
    private static readonly HttpClient Http = new() { Timeout = TimeSpan.FromSeconds(15) };
    private readonly Deck[] decks = [new(), new()];
    private readonly TextBlock status = new() { Margin = new Thickness(6), TextWrapping = TextWrapping.Wrap };
    private readonly CoreWebView2Environment environment;
    private readonly Uri catalogUrl;
    private readonly Action<string?> reportTrack;
    private Track[] tracks = [];
    private int nextTrack;
    private string? lastTrackId;
    private CancellationTokenSource? active;
    private Task? running;
    private bool ready;
    private bool shuttingDown;
    public int Volume { get; set; } = 35;
    public (int PreviewSeconds, int FadeSeconds) Timing { get; set; } = (10, 2);

    public IdleMusicWindow(CoreWebView2Environment environment, Uri stageUrl, Action<string?> reportTrack)
    {
        this.environment = environment;
        this.reportTrack = reportTrack;
        catalogUrl = new Uri(stageUrl, "/api/catalog?view=originals");
        Title = "Karaoke Stage · Idle music players";
        Width = 1080;
        Height = 620;
        ShowActivated = false;
        status.Text = "Waiting for idle playback.";
        var players = new UniformGrid { Columns = 2 };
        foreach (var deck in decks)
        {
            var panel = new DockPanel { Margin = new Thickness(4) };
            DockPanel.SetDock(deck.Label, Dock.Top);
            panel.Children.Add(deck.Label);
            panel.Children.Add(deck.View);
            players.Children.Add(panel);
        }
        DockPanel.SetDock(status, Dock.Top);
        Content = new DockPanel { Children = { status, players } };
        Closing += (_, args) =>
        {
            if (shuttingDown) return;
            args.Cancel = true;
            WindowState = WindowState.Minimized;
        };
        Closed += (_, _) => { foreach (var deck in decks) deck.View.Dispose(); };
    }

    public void Start()
    {
        if (active is not null || shuttingDown) return;
        var session = new CancellationTokenSource();
        active = session;
        running = RunAsync(running, session);
    }

    public void Stop()
    {
        var session = active;
        if (session is null) return;
        active = null;
        session.Cancel();
        foreach (var deck in decks) deck.Mute();
        Publish(null, "Idle music paused.");
    }

    public void Shutdown()
    {
        shuttingDown = true;
        Stop();
        Close();
    }

    private async Task RunAsync(Task? previous, CancellationTokenSource session)
    {
        var token = session.Token;
        try
        {
            if (previous is not null) await previous;
            while (!token.IsCancellationRequested)
            {
                try
                {
                    if (!ready)
                    {
                        foreach (var deck in decks)
                        {
                            token.ThrowIfCancellationRequested();
                            await deck.InitializeAsync(environment);
                        }
                        ready = true;
                    }
                    await MixAsync(token);
                }
                catch (Exception error) when (!token.IsCancellationRequested)
                {
                    foreach (var deck in decks) deck.Mute();
                    Publish(null, $"Idle music unavailable. Retrying in 15 seconds. {error.Message}");
                    await Task.Delay(TimeSpan.FromSeconds(15), token);
                }
            }
        }
        catch (Exception error) when (token.IsCancellationRequested) { Debug.WriteLine(error.Message); }
        finally
        {
            if (ReferenceEquals(active, session)) active = null;
            if (!shuttingDown)
            {
                foreach (var deck in decks)
                {
                    if (shuttingDown) break;
                    try { await deck.PauseAsync(CancellationToken.None); }
                    catch (Exception error) { Debug.WriteLine(error.Message); }
                }
            }
            session.Dispose();
        }
    }

    private async Task MixAsync(CancellationToken token)
    {
        var outgoing = decks[0];
        var incoming = decks[1];
        await StartNextAsync(outgoing, null, token);
        if (!await outgoing.SetGainAsync(Volume / 100d, token)) throw new InvalidOperationException("The original recording stopped after cueing.");
        Publish(outgoing.Title, outgoing.Title);
        var clock = Stopwatch.StartNew();
        async Task WaitForFadeAsync()
        {
            while (clock.Elapsed.TotalSeconds < Timing.PreviewSeconds - Timing.FadeSeconds)
            {
                await Task.Delay(150, token);
                if (!await outgoing.SetGainAsync(Volume / 100d, token)) break;
            }
        }

        while (true)
        {
            await StartNextAsync(incoming, WaitForFadeAsync, token);
            Publish(incoming.Title, $"{outgoing.Title} → {incoming.Title}");
            var fadeSeconds = Timing.FadeSeconds;
            clock.Restart();
            while (true)
            {
                var progress = fadeSeconds == 0 ? 1 : Math.Clamp(clock.Elapsed.TotalSeconds / fadeSeconds, 0, 1);
                var volume = Volume / 100d;
                var playing = await Task.WhenAll(outgoing.SetGainAsync(volume * (1 - progress), token), incoming.SetGainAsync(volume * progress, token));
                if (!playing[1]) throw new InvalidOperationException("The incoming recording stopped during the crossfade.");
                if (progress >= 1) break;
                await Task.Delay(35, token);
            }
            await outgoing.PauseAsync(token);
            (outgoing, incoming) = (incoming, outgoing);
            status.Text = outgoing.Title;
        }
    }

    private async Task StartNextAsync(Deck deck, Func<Task>? waitForFade, CancellationToken token)
    {
        for (var attempt = 0; attempt < 4; attempt++)
        {
            await LoadNextAsync(deck, token);
            if (await deck.PrepareAsync(token))
            {
                if (waitForFade is not null) await waitForFade();
                if (await deck.PlayPreparedAsync(token)) return;
            }
            status.Text = $"Skipping {deck.Title}: YouTube playback did not start.";
        }
        throw new InvalidOperationException("Check the player windows for YouTube sign-in or playback prompts.");
    }

    private async Task LoadNextAsync(Deck deck, CancellationToken token)
    {
        if (nextTrack >= tracks.Length)
        {
            var catalog = await Http.GetFromJsonAsync<Catalog>(catalogUrl, token);
            var available = (catalog?.Songs ?? [])
                .Where(track => !string.IsNullOrWhiteSpace(track.Title) && !string.IsNullOrWhiteSpace(track.Artist) &&
                    track.YoutubeId is not null && Regex.IsMatch(track.YoutubeId, "\\A[a-zA-Z0-9_-]{11}\\z"))
                .DistinctBy(track => track.YoutubeId).ToArray();
            if (available.Length < 2) throw new InvalidOperationException("The catalog needs at least two original recordings.");
            tracks = available;
            Random.Shared.Shuffle(tracks);
            if (tracks[0].YoutubeId == lastTrackId) (tracks[0], tracks[1]) = (tracks[1], tracks[0]);
            nextTrack = 0;
        }
        token.ThrowIfCancellationRequested();
        var track = tracks[nextTrack++];
        lastTrackId = track.YoutubeId;
        deck.Load(track);
    }

    private void Publish(string? title, string message)
    {
        status.Text = message;
        reportTrack(title);
    }

    private sealed record Catalog(Track[] Songs);
    private sealed record Track(string YoutubeId, string Title, string Artist);

    private sealed class Deck
    {
        private string? youtubeId;
        private CoreWebView2? Core => View.CoreWebView2;
        public WebView2CompositionControl View { get; } = new();
        public TextBlock Label { get; } = new() { Margin = new Thickness(2), FontWeight = FontWeights.Bold };
        public string Title => Label.Text;

        public async Task InitializeAsync(CoreWebView2Environment environment)
        {
            await View.EnsureCoreWebView2Async(environment);
            Mute();
        }

        public void Load(Track track)
        {
            Mute();
            youtubeId = track.YoutubeId;
            Label.Text = $"{track.Title} — {track.Artist}";
            Core!.Navigate($"https://www.youtube.com/watch?v={youtubeId}");
        }

        public void Mute()
        {
            try { if (Core is { } core) core.IsMuted = true; }
            catch (InvalidOperationException) { }
            catch (COMException) { }
        }

        public Task<bool> PrepareAsync(CancellationToken token) => WaitForStateAsync("""
            video.preload = 'auto';
            video.volume = 0;
            if (!video.paused) video.pause();
            const cuePosition = Math.min(50, Math.max(0, video.duration - 15));
            if (!video.dataset.karaokeIdleCued) {
                video.currentTime = cuePosition;
                video.dataset.karaokeIdleCued = '1';
                return 'loading';
            }
            return !video.seeking && video.readyState >= 3 && Math.abs(video.currentTime - cuePosition) < 0.5
                ? 'prepared' : 'loading';
            """, false, "prepared", TimeSpan.FromSeconds(12), token);

        public Task<bool> PlayPreparedAsync(CancellationToken token) => WaitForStateAsync("""
            video.volume = 0;
            video.muted = false;
            if (!video.dataset.karaokeIdleCued || video.dataset.karaokeIdlePlayFailed) return 'unavailable';
            if (video.dataset.karaokeIdleResumePosition === undefined) {
                video.dataset.karaokeIdleResumePosition = String(video.currentTime);
                if (video.paused) video.play().catch(() => { video.dataset.karaokeIdlePlayFailed = '1'; });
            }
            if (video.currentTime - Number(video.dataset.karaokeIdleResumePosition) < 0.05) return 'loading';
            """, true, "playing", TimeSpan.FromSeconds(3), token);

        private async Task<bool> WaitForStateAsync(string action, bool gesture, string expectedState, TimeSpan timeout, CancellationToken token)
        {
            using var deadline = CancellationTokenSource.CreateLinkedTokenSource(token);
            deadline.CancelAfter(timeout);
            try
            {
                while (true)
                {
                    var state = await EvaluateAsync(action, gesture, deadline.Token);
                    if (state == expectedState) return true;
                    if (state == "unavailable") return false;
                    await Task.Delay(150, deadline.Token);
                }
            }
            catch (OperationCanceledException) when (!token.IsCancellationRequested && deadline.IsCancellationRequested) { return false; }
            catch (TimeoutException) { return false; }
        }

        public async Task<bool> SetGainAsync(double gain, CancellationToken token)
        {
            var playing = await EvaluateAsync($"video.volume = {gain.ToString(CultureInfo.InvariantCulture)};", false, token) == "playing";
            token.ThrowIfCancellationRequested();
            if (Core is { } core) core.IsMuted = !playing || gain == 0;
            return playing;
        }

        public async Task PauseAsync(CancellationToken token)
        {
            Mute();
            if (Core is null || youtubeId is null) return;
            await EvaluateAsync("video.pause();", false, token);
        }

        private async Task<string?> EvaluateAsync(string action, bool gesture, CancellationToken token)
        {
            token.ThrowIfCancellationRequested();
            var expression = $$"""
                (() => {
                    if (location.hostname !== 'www.youtube.com' || new URLSearchParams(location.search).get('v') !== '{{youtubeId}}') return 'loading';
                    const player = document.querySelector('#movie_player');
                    const error = player?.querySelector('.ytp-error-content-wrap');
                    if (error?.checkVisibility({ visibilityProperty: true }) && error.innerText.trim()) return 'unavailable';
                    const video = player?.querySelector('video.html5-main-video');
                    if (!video || player.classList.contains('ad-showing') || !Number.isFinite(video.duration) || video.duration <= 0) return 'loading';
                    {{action}}
                    return !video.paused && !video.ended && !video.seeking && video.readyState >= 3 ? 'playing' : 'loading';
                })()
                """;
            var command = JsonSerializer.Serialize(new { expression, userGesture = gesture, returnByValue = true });
            var response = await Core!.CallDevToolsProtocolMethodAsync("Runtime.evaluate", command).WaitAsync(TimeSpan.FromSeconds(5), token);
            using var json = JsonDocument.Parse(response);
            return json.RootElement.GetProperty("result").TryGetProperty("value", out var result) ? result.GetString() : null;
        }
    }
}
