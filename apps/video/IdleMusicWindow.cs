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
                    foreach (var deck in decks) deck.Unload();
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
        incoming.Unload();
        await StartNextAsync(outgoing, null, token);
        if (!await outgoing.SetGainAsync(Volume / 100d, token)) throw new InvalidOperationException("The original recording stopped after cueing.");
        Publish(outgoing.Title, outgoing.Title);
        var clock = Stopwatch.StartNew();
        if (!await outgoing.WaitForSteadyPlaybackAsync(10, TimeSpan.FromSeconds(30), token))
            throw new InvalidOperationException("The first recording did not play steadily for 10 seconds.");

        async Task WaitUntilAsync(double leadSeconds)
        {
            while (clock.Elapsed.TotalSeconds < Timing.PreviewSeconds - Timing.FadeSeconds - leadSeconds)
            {
                await Task.Delay(150, token);
                if (!await outgoing.SetGainAsync(Volume / 100d, token)) break;
            }
        }
        Task WaitForFadeAsync() => WaitUntilAsync(0);

        var failedFades = 0;
        while (true)
        {
            await WaitUntilAsync(2);
            var fadeSeconds = await StartNextAsync(incoming, WaitForFadeAsync, token);
            Publish(incoming.Title, $"{outgoing.Title} → {incoming.Title}");
            var fadeClock = Stopwatch.StartNew();
            if (!await TryCrossfadeAsync(outgoing, incoming, fadeSeconds, fadeClock, token))
            {
                Skip(incoming, "Playback stalled during the crossfade.");
                Publish(outgoing.Title, status.Text);
                if (++failedFades >= 4) throw new InvalidOperationException("Four recordings stalled during the crossfade.");
                continue;
            }
            await outgoing.PauseAsync(token);
            (outgoing, incoming) = (incoming, outgoing);
            clock = fadeClock;
            failedFades = 0;
            status.Text = outgoing.Title;
        }
    }

    private async Task<bool> TryCrossfadeAsync(Deck outgoing, Deck incoming, int fadeSeconds, Stopwatch clock, CancellationToken token)
    {
        var recovered = false;
        while (true)
        {
            var progress = fadeSeconds == 0 ? 1 : Math.Clamp(clock.Elapsed.TotalSeconds / fadeSeconds, 0, 1);
            var volume = Volume / 100d;
            if (!await incoming.SetGainAsync(volume * progress, token, monitorPlayback: true))
            {
                incoming.Mute();
                await outgoing.SetGainAsync(Volume / 100d, token);
                if (recovered || !await incoming.ConfirmPlaybackAsync(recovering: true, token)) return false;
                recovered = true;
                clock.Restart();
                continue;
            }
            await outgoing.SetGainAsync(volume * (1 - progress), token);
            if (progress >= 1) return true;
            await Task.Delay(35, token);
        }
    }

    private async Task<int> StartNextAsync(Deck deck, Func<Task>? waitForFade, CancellationToken token)
    {
        for (var attempt = 0; attempt < 4; attempt++)
        {
            await LoadNextAsync(deck, token);
            if (await deck.PrepareAsync(token))
            {
                if (waitForFade is not null) await waitForFade();
                var fadeSeconds = waitForFade is null ? 0 : Timing.FadeSeconds;
                if ((waitForFade is null || await deck.WaitForSteadyPlaybackAsync(2, TimeSpan.FromSeconds(6), token)) &&
                    await deck.ConfirmPlaybackAsync(recovering: false, token))
                    return fadeSeconds;
                Skip(deck, "Playback did not stay steady with a continuous buffer.");
            }
            else Skip(deck, "YouTube did not finish cueing the recording.");
        }
        throw new InvalidOperationException("Check the player windows for YouTube sign-in or playback prompts.");
    }

    private void Skip(Deck deck, string reason)
    {
        status.Text = $"Skipping {deck.Title}: {reason}";
        Trace.TraceWarning(status.Text);
        deck.Unload();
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

        public void Unload()
        {
            Mute();
            if (youtubeId is null) return;
            youtubeId = null;
            try { Core?.Navigate("about:blank"); }
            catch (InvalidOperationException) { }
            catch (COMException) { }
        }

        public Task<bool> PrepareAsync(CancellationToken token) => WaitForStateAsync("""
            video.volume = 0;
            video.muted = false;
            if (video.dataset.karaokeIdlePlayFailed) return 'unavailable';
            if (!video.dataset.karaokeIdleCued) {
                const cuePosition = Math.min(50, Math.max(0, video.duration - 15));
                video.dataset.karaokeIdleCued = String(cuePosition);
                video.currentTime = cuePosition;
            }
            if (video.paused && !video.dataset.karaokeIdleStarting) {
                video.dataset.karaokeIdleStarting = '1';
                video.play().catch(error => {
                    if (error.name !== 'AbortError') video.dataset.karaokeIdlePlayFailed = '1';
                }).finally(() => { delete video.dataset.karaokeIdleStarting; });
            }
            if (video.currentTime - Number(video.dataset.karaokeIdleCued) < 0.05) return 'loading';
            """, true, "playing", TimeSpan.FromSeconds(12), token);

        public Task<bool> ConfirmPlaybackAsync(bool recovering, CancellationToken token) => WaitForStateAsync($$"""
            video.volume = 0;
            video.muted = false;
            if (!video.dataset.karaokeIdleCued || video.dataset.karaokeIdlePlayFailed) return 'unavailable';
            const positionKey = '{{(recovering ? "karaokeIdleRecoveryPosition" : "karaokeIdleResumePosition")}}';
            if (video.dataset[positionKey] === undefined) {
                video.dataset[positionKey] = String(video.currentTime);
                delete video.dataset.karaokeIdleFadePosition;
                if (video.paused) video.play().catch(() => { video.dataset.karaokeIdlePlayFailed = '1'; });
            }
            const position = video.currentTime;
            if (position - Number(video.dataset[positionKey]) < 0.05) return 'loading';
            for (let index = 0; index < video.buffered.length; index++) {
                if (video.buffered.start(index) <= position && video.buffered.end(index) - position >= 0.5) {
                    return !video.paused && !video.ended && !video.seeking && video.readyState >= 3 ? 'playing' : 'loading';
                }
            }
            return 'loading';
            """, true, "playing", recovering ? TimeSpan.FromMilliseconds(750) : TimeSpan.FromSeconds(3), token);

        public Task<bool> WaitForSteadyPlaybackAsync(int seconds, TimeSpan timeout, CancellationToken token) => WaitForStateAsync($$"""
            const state = video.dataset;
            if (video.paused || video.ended || video.seeking || video.readyState < 3) {
                delete state.karaokeIdleSteadySince;
                return 'loading';
            }
            const now = performance.now();
            const position = video.currentTime;
            const lastSample = Number(state.karaokeIdleSteadySample);
            const lastPosition = Number(state.karaokeIdleSteadyPosition);
            if (state.karaokeIdleSteadySince === undefined || now - lastSample > 500 ||
                now - Number(state.karaokeIdleSteadyAdvance) > 350 || position < lastPosition ||
                position - lastPosition > (now - lastSample) / 1000 + 0.5) {
                state.karaokeIdleSteadySince = String(now);
                state.karaokeIdleSteadyStart = String(position);
                state.karaokeIdleSteadyAdvance = String(now);
            } else if (position > lastPosition) {
                state.karaokeIdleSteadyAdvance = String(now);
            }
            state.karaokeIdleSteadySample = String(now);
            state.karaokeIdleSteadyPosition = String(position);
            return now - Number(state.karaokeIdleSteadySince) >= {{seconds}} * 1000 &&
                position - Number(state.karaokeIdleSteadyStart) >= {{seconds}} ? 'steady' : 'loading';
            """, false, "steady", timeout, token);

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

        public async Task<bool> SetGainAsync(double gain, CancellationToken token, bool monitorPlayback = false)
        {
            var action = $"video.volume = {gain.ToString(CultureInfo.InvariantCulture)};";
            if (monitorPlayback)
            {
                action += """
                    const now = performance.now();
                    const lastPosition = video.dataset.karaokeIdleFadePosition;
                    if (lastPosition === undefined || video.currentTime - Number(lastPosition) >= 0.02) {
                        video.dataset.karaokeIdleFadePosition = String(video.currentTime);
                        video.dataset.karaokeIdleFadeLastAdvance = String(now);
                    } else if (now - Number(video.dataset.karaokeIdleFadeLastAdvance) > 350) {
                        return 'loading';
                    }
                    """;
            }
            var playing = await EvaluateAsync(action, false, token) == "playing";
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
