using System;
using System.Diagnostics;
using System.Threading.Tasks;
using System.Windows.Controls;
using Microsoft.Web.WebView2.Core;

namespace Karaoke.Stage;

internal sealed class PartyVideoMixer
{
    private const double FadeSeconds = 2;
    private readonly Deck main;
    private readonly Deck? alternate;
    private readonly Action<string, string, string?, string?> reportParty;
    private readonly Action<string, double, double> reportPartyProgress;
    private Track? current;
    private Track? next;
    private bool stopping;

    public bool IsActive => current is not null;
    public YouTubePlayer KaraokePlayer => main.Player;

    public int Volume
    {
        set
        {
            main.Player.Volume = value;
            if (alternate is not null) alternate.Player.Volume = value;
        }
    }

    public PartyVideoMixer(Border mainLayer, CoreWebView2 mainCore, Border otherLayer, CoreWebView2? otherCore,
        Action<string, string, string?> reportKaraoke, Action<string, double, double> reportKaraokeProgress,
        Action<string, string, string?, string?> reportParty, Action<string, double, double> reportPartyProgress)
    {
        this.reportParty = reportParty;
        this.reportPartyProgress = reportPartyProgress;
        main = CreateDeck(mainLayer, mainCore, reportKaraoke, reportKaraokeProgress);
        if (otherCore is not null) alternate = CreateDeck(otherLayer, otherCore, null, null);
        Show(main);
    }

    private Deck CreateDeck(Border layer, CoreWebView2 core,
        Action<string, string, string?>? reportKaraoke, Action<string, double, double>? reportKaraokeProgress)
    {
        Deck deck = null!;
        var player = new YouTubePlayer(core,
            (type, entryId, message) =>
            {
                if (current is null) reportKaraoke?.Invoke(type, entryId, message);
                else OnPlayback(deck, type, message);
            },
            (entryId, position, duration) =>
            {
                if (current is null) reportKaraokeProgress?.Invoke(entryId, position, duration);
                else OnProgress(deck, position, duration);
            });
        deck = new Deck(layer, player);
        return deck;
    }

    public void Play(string playbackId, string youtubeId, string? queueId)
    {
        if (!stopping && (current?.PlaybackId == playbackId || next is { Replacement: true } pending && pending.PlaybackId == playbackId)) return;
        if (next is { HandedOff: true } incoming && incoming.QueueId == queueId && incoming.YouTubeId == youtubeId)
        {
            next = null;
            incoming.PlaybackId = playbackId;
            current = incoming;
            Report(incoming, "ready");
            if (incoming.Terminal is { } terminal) Report(incoming, terminal, incoming.Error);
            return;
        }

        if (!stopping && alternate is not null && queueId is not null && current is { } outgoing && outgoing.Deck.Player.IsPlaying)
        {
            if (next is not { Terminal: null } ready || ready.QueueId != queueId || ready.YouTubeId != youtubeId)
            {
                DropCue();
                ready = LoadCue(outgoing, queueId, youtubeId);
            }
            ready.PlaybackId = playbackId;
            ready.Replacement = true;
            ready.Started = true;
            ready.Deck.Player.StartCued();
            return;
        }

        Stop();
        current = new Track(main, playbackId, youtubeId, queueId);
        main.Player.Play(playbackId, youtubeId, party: true);
    }

    public void Cue(string playbackId, string? queueId, string? youtubeId)
    {
        if (alternate is null || stopping || current is not { QueueId: not null } outgoing || outgoing.PlaybackId != playbackId) return;
        if (next is not null && next.QueueId == queueId && next.YouTubeId == youtubeId) return;
        DropCue();
        if (outgoing.Terminal is not null || queueId is null || youtubeId is null || queueId == outgoing.QueueId) return;
        LoadCue(outgoing, queueId, youtubeId);
    }

    private Track LoadCue(Track outgoing, string queueId, string youtubeId)
    {
        var deck = outgoing.Deck == main ? alternate! : main;
        var incoming = new Track(deck, queueId, youtubeId, queueId);
        next = incoming;
        Panel.SetZIndex(deck.Layer, 1);
        deck.Layer.Opacity = 0.001;
        deck.Player.Play(queueId, youtubeId, party: true, cue: true);
        return incoming;
    }

    public void Stop()
    {
        if (current is null) return;
        DropCue();
        current = null;
        stopping = false;
        main.Player.Stop();
        alternate?.Player.Stop();
        Show(main);
    }

    public async Task FadeOutAsync()
    {
        if (stopping || current is not { } outgoing) return;
        stopping = true;
        await Task.WhenAll(outgoing.Deck.Player.FadeOutAsync(), next?.Deck.Player.FadeOutAsync() ?? Task.CompletedTask);
        if (ReferenceEquals(current, outgoing) && stopping) Stop();
    }

    private void OnProgress(Deck deck, double position, double duration)
    {
        if (stopping || current is not { } outgoing) return;
        var target = next is { Replacement: true } replacement ? replacement : outgoing;
        if (target.Deck == deck && target.Terminal is null && Stopwatch.GetTimestamp() >= target.NextProgressAt)
        {
            target.NextProgressAt = Stopwatch.GetTimestamp() + (long)(Stopwatch.Frequency * 0.85);
            reportPartyProgress(target.PlaybackId, position, duration);
        }
        if (outgoing.Deck != deck || outgoing.Terminal is not null) return;
        var remaining = duration - position;
        outgoing.Remaining = remaining;
        if (remaining > FadeSeconds + 0.35 || remaining < 0.15 || next is not { Started: false, Terminal: null } incoming || !incoming.Deck.Player.IsCued) return;
        incoming.Started = true;
        incoming.Deck.Player.StartCued();
    }

    private void OnPlayback(Deck deck, string type, string? message)
    {
        if (stopping || current is not { } outgoing) return;
        if (deck == outgoing.Deck)
        {
            if (type == "ready") Report(outgoing, type);
            else
            {
                outgoing.Terminal = type;
                outgoing.Error = message;
                if (next is not { Mixing: true } && next is not { Replacement: true }) Report(outgoing, type, message);
            }
        }
        else if (next is { } incoming && incoming.Deck == deck)
        {
            if (type == "ready" && incoming.Started && (outgoing.Terminal is null || incoming.Replacement))
            {
                incoming.Mixing = true;
                _ = CrossfadeAsync(outgoing, incoming);
            }
            else if (type != "ready")
            {
                incoming.Terminal = type;
                incoming.Error = message;
                if (incoming.Replacement && !incoming.Mixing) PromoteReplacement(outgoing, incoming);
            }
        }
    }

    private async Task CrossfadeAsync(Track outgoing, Track incoming)
    {
        var seconds = incoming.Replacement ? FadeSeconds : Math.Clamp(outgoing.Remaining, 0.1, FadeSeconds);
        var clock = Stopwatch.StartNew();
        while (ReferenceEquals(current, outgoing) && ReferenceEquals(next, incoming) && !stopping)
        {
            if (incoming.Terminal is not null || !incoming.Deck.Player.IsPlaying)
            {
                if (incoming.Replacement) PromoteReplacement(outgoing, incoming);
                else DropCue();
                break;
            }

            var mix = outgoing.Terminal is null ? Math.Clamp(clock.Elapsed.TotalSeconds / seconds, 0, 1) : 1;
            incoming.Deck.Layer.Opacity = Math.Max(0.001, mix);
            incoming.Deck.Player.Gain = mix;
            outgoing.Deck.Player.Gain = 1 - mix;
            if (mix >= 1)
            {
                if (incoming.Replacement)
                {
                    PromoteReplacement(outgoing, incoming);
                    return;
                }
                incoming.HandedOff = true;
                outgoing.Deck.Player.Stop();
                Show(incoming.Deck);
                Report(outgoing, "ended", handoffId: incoming.QueueId);
                await Task.Delay(TimeSpan.FromSeconds(10));
                if (ReferenceEquals(next, incoming)) DropCue();
                return;
            }
            await Task.Delay(30);
        }
    }

    private void PromoteReplacement(Track outgoing, Track incoming)
    {
        outgoing.Deck.Player.Stop();
        incoming.Deck.Player.Gain = 1;
        next = null;
        current = incoming;
        Show(incoming.Deck);
        if (incoming.Terminal is { } terminal) Report(incoming, terminal, incoming.Error);
        else Report(incoming, "ready");
    }

    private void DropCue()
    {
        if (next is not { } incoming) return;
        next = null;
        incoming.Deck.Player.Stop();
        if (current is not { } outgoing) return;
        outgoing.Deck.Player.Gain = 1;
        Show(outgoing.Deck);
        if (!stopping && incoming.Mixing && !incoming.HandedOff && outgoing.Terminal is { } terminal)
            Report(outgoing, terminal, outgoing.Error);
    }

    private void Show(Deck deck)
    {
        main.Layer.Opacity = deck == main ? 1 : 0;
        Panel.SetZIndex(main.Layer, 0);
        if (alternate is not null)
        {
            alternate.Layer.Opacity = deck == alternate ? 1 : 0;
            Panel.SetZIndex(alternate.Layer, 0);
        }
    }

    private void Report(Track track, string type, string? message = null, string? handoffId = null) =>
        reportParty(type, track.PlaybackId, message, handoffId);

    private sealed record Deck(Border Layer, YouTubePlayer Player);

    private sealed class Track(Deck deck, string playbackId, string youtubeId, string? queueId)
    {
        public Deck Deck { get; } = deck;
        public string PlaybackId { get; set; } = playbackId;
        public string YouTubeId { get; } = youtubeId;
        public string? QueueId { get; } = queueId;
        public double Remaining { get; set; }
        public long NextProgressAt { get; set; }
        public bool Started { get; set; }
        public bool Mixing { get; set; }
        public bool Replacement { get; set; }
        public bool HandedOff { get; set; }
        public string? Terminal { get; set; }
        public string? Error { get; set; }
    }
}
