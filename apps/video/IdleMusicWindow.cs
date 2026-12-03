using System;
using System.Diagnostics;
using System.Linq;
using System.Net.Http;
using System.Net.Http.Json;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

namespace Karaoke.Stage;

// Isolated copy of the party playback pattern. StageWindow and PartyVideoMixer are unchanged.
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
    private bool initialized;
    private bool shuttingDown;
    private int volume = 35;
    public int Volume
    {
        get => volume;
        set
        {
            volume = Math.Clamp(value, 0, 100);
            foreach (var deck in decks) deck.SetVolume(volume);
        }
    }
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
        foreach (var deck in decks) deck.Stop();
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
            if (!initialized)
            {
                foreach (var deck in decks) await deck.InitializeAsync(environment);
                initialized = true;
            }
            while (!token.IsCancellationRequested)
            {
                try { await MixAsync(token); }
                catch (OperationCanceledException) when (token.IsCancellationRequested) { break; }
                catch (Exception error)
                {
                    foreach (var deck in decks) deck.Stop();
                    Publish(null, "Idle music unavailable. Retrying in 15 seconds: " + error.Message);
                    await Task.Delay(TimeSpan.FromSeconds(15), token);
                }
            }
        }
        catch (OperationCanceledException) when (token.IsCancellationRequested) { }
        catch (Exception error) { Trace.TraceError("Idle music: " + error); }
        finally
        {
            foreach (var deck in decks) deck.Stop();
            if (ReferenceEquals(active, session)) active = null;
            session.Dispose();
        }
    }

    private async Task MixAsync(CancellationToken token)
    {
        var outgoing = decks[0];
        var incoming = decks[1];
        await StartTrackAsync(outgoing, false, token);
        Publish(outgoing.Title, outgoing.Title);
        var preview = Stopwatch.StartNew();
        while (!token.IsCancellationRequested)
        {
            var fade = Math.Clamp(Timing.FadeSeconds, 0, 30);
            var length = Math.Max(fade + 1, Timing.PreviewSeconds);
            var cueAt = Math.Max(0, length - fade - 3);
            while (preview.Elapsed.TotalSeconds < cueAt && outgoing.IsPlaying)
                await Task.Delay(100, token);
            if (!outgoing.IsPlaying) throw new InvalidOperationException("Outgoing preview stopped.");

            await StartTrackAsync(incoming, true, token);
            while (preview.Elapsed.TotalSeconds < length - fade && outgoing.IsPlaying)
                await Task.Delay(50, token);
            if (!outgoing.IsPlaying) throw new InvalidOperationException("Outgoing preview stopped.");

            incoming.StartCued();
            // The party mixer starts the fade only after the incoming deck reports playback.
            if (!await WaitForPlayingAsync(incoming, TimeSpan.FromSeconds(8), token))
            {
                incoming.Stop();
                throw new InvalidOperationException("Incoming preview failed to start.");
            }

            Publish(incoming.Title, outgoing.Title + " → " + incoming.Title);
            var clock = Stopwatch.StartNew();
            while (true)
            {
                token.ThrowIfCancellationRequested();
                if (!incoming.IsPlaying) throw new InvalidOperationException("Incoming preview stalled.");
                var mix = fade == 0 ? 1 : Math.Clamp(clock.Elapsed.TotalSeconds / fade, 0, 1);
                incoming.Gain = mix;
                outgoing.Gain = 1 - mix;
                if (mix >= 1) break;
                await Task.Delay(30, token);
            }
            outgoing.Stop();
            (outgoing, incoming) = (incoming, outgoing);
            preview.Restart();
            Publish(outgoing.Title, outgoing.Title);
        }
    }

    private async Task StartTrackAsync(Deck deck, bool cue, CancellationToken token)
    {
        for (var attempt = 0; attempt < 4; attempt++)
        {
            token.ThrowIfCancellationRequested();
            var track = await NextTrackAsync(token);
            deck.Load(track, Volume, cue);
            if (await WaitForStateAsync(deck, cue, TimeSpan.FromSeconds(25), token)) return;
            deck.Stop();
        }
        throw new InvalidOperationException("Four original recordings failed to load.");
    }

    private static async Task<bool> WaitForStateAsync(Deck deck, bool cue, TimeSpan timeout, CancellationToken token)
    {
        var clock = Stopwatch.StartNew();
        while (clock.Elapsed < timeout)
        {
            token.ThrowIfCancellationRequested();
            if (deck.Error is not null) return false;
            if (cue ? deck.IsCued : deck.IsPlaying) return true;
            await Task.Delay(100, token);
        }
        return false;
    }

    private static async Task<bool> WaitForPlayingAsync(Deck deck, TimeSpan timeout, CancellationToken token)
    {
        var clock = Stopwatch.StartNew();
        while (clock.Elapsed < timeout)
        {
            token.ThrowIfCancellationRequested();
            if (deck.Error is not null) return false;
            if (deck.IsPlaying) return true;
            await Task.Delay(50, token);
        }
        return false;
    }

    private async Task<Track> NextTrackAsync(CancellationToken token)
    {
        if (nextTrack >= tracks.Length)
        {
            var catalog = await Http.GetFromJsonAsync<Catalog>(catalogUrl, token);
            var available = (catalog?.Songs ?? [])
                .Where(t => !string.IsNullOrWhiteSpace(t.Title) && !string.IsNullOrWhiteSpace(t.Artist)
                    && t.YoutubeId is not null && Regex.IsMatch(t.YoutubeId, "\\A[a-zA-Z0-9_-]{11}\\z"))
                .DistinctBy(t => t.YoutubeId).ToArray();
            if (available.Length < 2) throw new InvalidOperationException("The catalog needs two original recordings.");
            tracks = available;
            Random.Shared.Shuffle(tracks);
            if (tracks[0].YoutubeId == lastTrackId) (tracks[0], tracks[1]) = (tracks[1], tracks[0]);
            nextTrack = 0;
        }
        var track = tracks[nextTrack++];
        lastTrackId = track.YoutubeId;
        return track;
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
        private IdlePreviewPlayer? player;
        public WebView2CompositionControl View { get; } = new();
        public TextBlock Label { get; } = new() { Margin = new Thickness(2), FontWeight = FontWeights.Bold };
        public string Title => Label.Text;
        public string? Error { get; private set; }
        public bool IsPlaying => player?.IsPlaying ?? false;
        public bool IsCued => player?.IsCued ?? false;
        public double Gain { set { if (player is not null) player.Gain = value; } }

        public async Task InitializeAsync(CoreWebView2Environment environment)
        {
            await View.EnsureCoreWebView2Async(environment);
            View.CoreWebView2.IsMuted = true;
            player = new IdlePreviewPlayer(View.CoreWebView2,
                (type, _, message) => { if (type == "error") Error = message ?? "Playback error"; },
                (_, _, _) => { });
        }

        public void Load(Track track, int volume, bool cue)
        {
            Error = null;
            Label.Text = track.Title + " - " + track.Artist;
            player!.Volume = Math.Clamp(volume, 0, 100);
            player.Play(track.YoutubeId, track.YoutubeId, party: true, cue: cue, startSeconds: 50);
        }

        public void SetVolume(int value) { if (player is not null) player.Volume = value; }
        public void StartCued() => player?.StartCued();
        public void Stop() => player?.Stop();
    }
}
