using System;
using System.Diagnostics;
using System.Globalization;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;

namespace Karaoke.Stage;

internal sealed class IdlePreviewPlayer
{
    private readonly CoreWebView2 core;
    private readonly Action<string, string, string?> report;
    private readonly Action<string, double, double> reportProgress;
    private CancellationTokenSource? active;
    private string? activeEntryId;
    private Stopwatch? fadeClock;
    private bool cuePaused;
    private double cueStartSeconds;

    public int Volume { get; set; } = 80;
    public double Gain { get; set; } = 1;
    public bool IsCued { get; private set; }
    public bool IsPlaying { get; private set; }

    public IdlePreviewPlayer(CoreWebView2 core, Action<string, string, string?> report, Action<string, double, double> reportProgress)
    {
        this.core = core;
        this.report = report;
        this.reportProgress = reportProgress;
        core.Settings.AreDefaultContextMenusEnabled = false;
        core.NewWindowRequested += (_, args) => args.Handled = true;
    }

    public void Play(string entryId, string youtubeId, bool party = false, bool cue = false, double startSeconds = 50)
    {
        if (activeEntryId == entryId) return;
        Stop();
        cuePaused = cue;
        cueStartSeconds = startSeconds;
        Gain = cue ? 0 : 1;
        core.IsMuted = true;
        var playback = new CancellationTokenSource();
        active = playback;
        activeEntryId = entryId;
        _ = PlayAsync(entryId, youtubeId, playback, party);
    }

    public void StartCued() => cuePaused = false;

    public void Stop()
    {
        fadeClock = null;
        IsCued = false;
        IsPlaying = false;
        if (active is null) return;
        active.Cancel();
        active = null;
        activeEntryId = null;
        core.IsMuted = true;
        _ = PauseAsync();
    }

    public async Task FadeOutAsync()
    {
        if (active is not { } playback) return;
        var clock = fadeClock = Stopwatch.StartNew();
        await Task.Delay(900);
        if (ReferenceEquals(active, playback) && ReferenceEquals(fadeClock, clock)) Stop();
    }

    private async Task PauseAsync()
    {
        try { await core.ExecuteScriptAsync("document.querySelector('#movie_player video.html5-main-video')?.pause()"); }
        catch (InvalidOperationException) { }
        catch (System.Runtime.InteropServices.COMException) { }
    }

    private async Task PlayAsync(string entryId, string youtubeId, CancellationTokenSource playback, bool party)
    {
        var token = playback.Token;
        try
        {
            await NavigateAsync($"https://www.youtube.com/watch?v={youtubeId}&autoplay=1&t=0s", token);
            var clock = Stopwatch.StartNew();
            var nextProgress = TimeSpan.Zero;
            var ready = false;
            while (true)
            {
                token.ThrowIfCancellationRequested();
                var clockFade = fadeClock;
                var volume = Volume * Gain * (clockFade is null ? 1 : Math.Max(0, 1 - clockFade.Elapsed.TotalMilliseconds / 900));
                var response = await core.CallDevToolsProtocolMethodAsync("Runtime.evaluate", JsonSerializer.Serialize(new
                {
                    expression = PlayerScript(youtubeId, volume, party, cuePaused, cueStartSeconds),
                    userGesture = !ready && !cuePaused,
                    returnByValue = true,
                })).WaitAsync(TimeSpan.FromSeconds(8), token);
                token.ThrowIfCancellationRequested();
                using var result = JsonDocument.Parse(response);
                if (!result.RootElement.GetProperty("result").TryGetProperty("value", out var value))
                    throw new InvalidOperationException("Could not read the YouTube player state.");
                var hasTime = value.ValueKind == JsonValueKind.Object;
                var state = (hasTime ? value.GetProperty("state").GetString() : value.GetString()) ?? "loading";
                if (state.StartsWith("error:", StringComparison.Ordinal))
                    throw new InvalidOperationException(state[6..]);

                IsCued = state == "cued";
                IsPlaying = state == "playing";
                if (IsCued) clock.Restart();
                if (!ready && state == "playing")
                {
                    ready = true;
                    core.IsMuted = false;
                    report("ready", entryId, null);
                }
                if (state == "ended" || (ready && state == "left"))
                {
                    core.IsMuted = true;
                    _ = PauseAsync();
                    report("ended", entryId, null);
                    return;
                }
                if (!ready && !IsCued && clock.Elapsed > TimeSpan.FromSeconds(120))
                    throw new TimeoutException("YouTube did not start playing in time.");
                if (ready && hasTime && clock.Elapsed >= nextProgress)
                {
                    nextProgress = clock.Elapsed + TimeSpan.FromMilliseconds(party ? 0 : 850);
                    reportProgress(entryId, value.GetProperty("position").GetDouble(), value.GetProperty("duration").GetDouble());
                }
                var delay = !party ? 250 : cuePaused ? 125 : Gain < 1 || !ready ? 35 : 200;
                await Task.Delay(delay, token);
            }
        }
        catch (OperationCanceledException) when (token.IsCancellationRequested) { }
        catch (Exception error) when (!token.IsCancellationRequested)
        {
            core.IsMuted = true;
            _ = PauseAsync();
            report("error", entryId, error.Message);
        }
        catch (Exception) when (token.IsCancellationRequested) { }
        finally
        {
            if (ReferenceEquals(active, playback))
            {
                IsCued = false;
                IsPlaying = false;
                active = null;
                activeEntryId = null;
            }
            playback.Dispose();
        }
    }

    private async Task NavigateAsync(string url, CancellationToken token)
    {
        var navigation = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        ulong? navigationId = null;
        void OnStarting(object? sender, CoreWebView2NavigationStartingEventArgs args)
        {
            if (args.Uri == url) navigationId = args.NavigationId;
        }
        void OnCompleted(object? sender, CoreWebView2NavigationCompletedEventArgs args)
        {
            if (navigationId != args.NavigationId) return;
            if (args.IsSuccess) navigation.TrySetResult();
            else navigation.TrySetException(new InvalidOperationException($"YouTube navigation failed ({args.WebErrorStatus})."));
        }
        core.NavigationStarting += OnStarting;
        core.NavigationCompleted += OnCompleted;
        try
        {
            core.Navigate(url);
            await navigation.Task.WaitAsync(TimeSpan.FromSeconds(25), token);
        }
        finally
        {
            core.NavigationStarting -= OnStarting;
            core.NavigationCompleted -= OnCompleted;
        }
    }

    private static string PlayerScript(string youtubeId, double volume, bool party, bool cue, double startSeconds) => $$"""
        (() => {
            if (location.hostname === 'consent.youtube.com') return 'error: Open the app in sign-in mode to complete YouTube setup.';
            if (location.hostname !== 'www.youtube.com' || new URLSearchParams(location.search).get('v') !== '{{youtubeId}}') return 'left';
            const prompt = document.querySelector('ytd-consent-bump-v2-lightbox, tp-yt-paper-dialog ytd-consent-bump-v2-renderer');
            if (prompt?.checkVisibility({ visibilityProperty: true })) return 'error: Open the app in sign-in mode to complete YouTube setup.';
            const player = document.querySelector('#movie_player');
            const video = player?.querySelector('video.html5-main-video');
            if (!video) return 'loading';
            const volume = {{(volume / 100).ToString(CultureInfo.InvariantCulture)}};
            if (video.volume !== volume) video.volume = volume;
            const error = player.querySelector('.ytp-error-content-wrap');
            if (error?.checkVisibility({ visibilityProperty: true }) && error.innerText.trim()) return `error: ${error.innerText.trim()}`;

            if (!document.getElementById('karaoke-stage-layout')) {
                const layout = document.createElement('style');
                layout.id = 'karaoke-stage-layout';
                layout.textContent = `
                    html, body { overflow: hidden !important; background: black !important; }
                    body *:not(#movie_player, #movie_player *) { visibility: hidden !important; }
                    #movie_player {
                        position: fixed !important; inset: 0 !important;
                        width: 100vw !important; height: 100vh !important;
                        visibility: visible !important; z-index: 2147483647 !important; background: black !important;
                    }
                    #movie_player .html5-video-container, #movie_player video.html5-main-video {
                        position: absolute !important; inset: 0 !important;
                        width: 100% !important; height: 100% !important;
                    }
                    #movie_player video.html5-main-video { object-fit: contain !important; }
                `;
                document.head.append(layout);
            }

            if ({{(party ? "true" : "false")}} && !document.getElementById('karaoke-party-layout')) {
                const layout = document.createElement('style');
                layout.id = 'karaoke-party-layout';
                layout.textContent = '#movie_player :is(.ytp-chrome-top, .ytp-chrome-bottom, .ytp-pause-overlay, .ytp-ce-element, .ytp-ce-covering-overlay, .ytp-ce-expanding-overlay, .ytp-endscreen-content, .ytp-cards-teaser) { display: none !important; }';
                document.head.append(layout);
            }
            if ({{(cue ? "true" : "false")}} && !player.classList.contains('ad-showing') && Number.isFinite(video.duration) && video.duration > 0) {
                video.pause();
                if (!video.dataset.karaokeCued) {
                    video.currentTime = Math.min({{startSeconds.ToString(CultureInfo.InvariantCulture)}}, Math.max(0, video.duration - 15));
                    video.dataset.karaokeCued = '1';
                }
                return video.paused && !video.seeking && video.readyState >= 2 ? 'cued' : 'loading';
            }
            if (!video.dataset.karaokeTracking) {
                video.dataset.karaokeTracking = '1';
                video.addEventListener('ended', () => {
                    if (!player.classList.contains('ad-showing') && video.dataset.karaokeStarted) video.dataset.karaokeEnded = '1';
                });
            }
            if (video.dataset.karaokeEnded || (video.ended && video.dataset.karaokeStarted)) return 'ended';
            if (!video.dataset.karaokeCued) {
                video.currentTime = Math.min({{startSeconds.ToString(CultureInfo.InvariantCulture)}}, Math.max(0, video.duration - 15));
                video.dataset.karaokeCued = '1';
            }
            if (video.paused && !video.ended) video.play().catch(() => {});
            if (player.classList.contains('ad-showing')) return 'ad';
            const bounds = video.getBoundingClientRect();
            if (Math.abs(bounds.left) > 2 || Math.abs(bounds.top) > 2 ||
                Math.abs(bounds.width - innerWidth) > 2 || Math.abs(bounds.height - innerHeight) > 2)
                return 'layout';
            const timing = state => Number.isFinite(video.duration) && video.duration > 0 && Number.isFinite(video.currentTime)
                ? { state, position: Math.min(video.currentTime, video.duration), duration: video.duration }
                : state;
            if (video.paused || video.readyState < ({{(party ? "true" : "false")}} ? 3 : 2) || video.currentTime <= 0) return timing('loading');
            if (video.muted) video.muted = false;
            video.dataset.karaokeStarted = '1';
            return timing('playing');
        })()
        """;
}
