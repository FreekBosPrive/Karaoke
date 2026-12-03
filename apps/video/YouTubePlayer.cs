using System;
using System.Diagnostics;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;

namespace Karaoke.Stage;

internal sealed class YouTubePlayer
{
    private readonly CoreWebView2 core;
    private readonly Action<string, string, string?> report;
    private readonly Action<string, double, double> reportProgress;
    private CancellationTokenSource? active;
    private string? activeEntryId;
    private Stopwatch? fadeClock;

    public int Volume { get; set; } = 80;

    public YouTubePlayer(CoreWebView2 core, Action<string, string, string?> report, Action<string, double, double> reportProgress)
    {
        this.core = core;
        this.report = report;
        this.reportProgress = reportProgress;
        core.Settings.AreDefaultContextMenusEnabled = false;
        core.NewWindowRequested += (_, args) => args.Handled = true;
    }

    public void Play(string entryId, string youtubeId)
    {
        if (activeEntryId == entryId) return;
        Stop();
        core.IsMuted = true;
        var playback = new CancellationTokenSource();
        active = playback;
        activeEntryId = entryId;
        _ = PlayAsync(entryId, youtubeId, playback);
    }

    public void Stop()
    {
        fadeClock = null;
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

    private async Task PlayAsync(string entryId, string youtubeId, CancellationTokenSource playback)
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
                var volume = clockFade is null ? Volume : (int)(Volume * Math.Max(0, 1 - clockFade.Elapsed.TotalMilliseconds / 900));
                var response = await core.CallDevToolsProtocolMethodAsync("Runtime.evaluate", JsonSerializer.Serialize(new
                {
                    expression = PlayerScript(youtubeId, volume),
                    userGesture = !ready,
                    returnByValue = true,
                })).WaitAsync(TimeSpan.FromSeconds(8), token);
                using var result = JsonDocument.Parse(response);
                if (!result.RootElement.GetProperty("result").TryGetProperty("value", out var value))
                    throw new InvalidOperationException("Could not read the YouTube player state.");
                var hasTime = value.ValueKind == JsonValueKind.Object;
                var state = (hasTime ? value.GetProperty("state").GetString() : value.GetString()) ?? "loading";
                if (state.StartsWith("error:", StringComparison.Ordinal))
                    throw new InvalidOperationException(state[6..]);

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
                if (!ready && clock.Elapsed > TimeSpan.FromSeconds(120))
                    throw new TimeoutException("YouTube did not start playing in time.");
                if (ready && hasTime && clock.Elapsed >= nextProgress)
                {
                    nextProgress = clock.Elapsed + TimeSpan.FromMilliseconds(850);
                    reportProgress(entryId, value.GetProperty("position").GetDouble(), value.GetProperty("duration").GetDouble());
                }
                await Task.Delay(250, token);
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

    private static string PlayerScript(string youtubeId, int volume) => $$"""
        (() => {
            if (location.hostname === 'consent.youtube.com') return 'error: Open the app in sign-in mode to complete YouTube setup.';
            if (location.hostname !== 'www.youtube.com' || new URLSearchParams(location.search).get('v') !== '{{youtubeId}}') return 'left';
            const prompt = document.querySelector('ytd-consent-bump-v2-lightbox, tp-yt-paper-dialog ytd-consent-bump-v2-renderer');
            if (prompt?.checkVisibility({ visibilityProperty: true })) return 'error: Open the app in sign-in mode to complete YouTube setup.';
            const player = document.querySelector('#movie_player');
            const video = player?.querySelector('video.html5-main-video');
            if (!video) return 'loading';
            const volume = {{volume}} / 100;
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

            if (!video.dataset.karaokeTracking) {
                video.dataset.karaokeTracking = '1';
                video.addEventListener('ended', () => {
                    if (!player.classList.contains('ad-showing') && video.dataset.karaokeStarted) video.dataset.karaokeEnded = '1';
                });
            }
            if (video.dataset.karaokeEnded || (video.ended && video.dataset.karaokeStarted)) return 'ended';
            if (video.paused && !video.ended) video.play().catch(() => {});
            if (player.classList.contains('ad-showing')) return 'ad';
            const bounds = video.getBoundingClientRect();
            if (Math.abs(bounds.left) > 2 || Math.abs(bounds.top) > 2 ||
                Math.abs(bounds.width - innerWidth) > 2 || Math.abs(bounds.height - innerHeight) > 2)
                return 'layout';
            const timing = state => Number.isFinite(video.duration) && video.duration > 0 && Number.isFinite(video.currentTime)
                ? { state, position: Math.min(video.currentTime, video.duration), duration: video.duration }
                : state;
            if (video.paused || video.readyState < 2 || video.currentTime <= 0) return timing('loading');
            if (video.muted) video.muted = false;
            video.dataset.karaokeStarted = '1';
            return timing('playing');
        })()
        """;
}
