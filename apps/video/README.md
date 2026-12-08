> **OBSOLETE EXPERIMENT BRANCH: DO NOT MERGE OR CHERRY-PICK INTO MAIN.** `experiment/idle-crossfade-party-mixer` contains an older experimental implementation of idle audio crossfading. `main` has newer playback monitoring and stall recovery; this experiment has not been validated as safe to merge. Preserve `main` as the source of truth. Do not resume development on this branch or reuse its code without an explicit new review and request. Retained temporarily for historical reference and potential deletion.

# Karaoke Stage for Windows

Karaoke Stage replaces the projector’s `/video` website. It opens fullscreen on the remembered display, outputs video and sound, and displays the same welcome screens, bubbles, lights, score bars, reactions, and lead celebrations as the former web player. If the preferred display is unavailable, the app uses the first secondary display, or the primary display if there is no secondary display, without forgetting the preference. The host still controls playback and themes on the website.

Right-click anywhere on the fullscreen stage to choose a connected display. The current display is checked. Moving to another display does not restart playback and saves the choice for the current Windows user. Select **Exit** from the same menu or press `Alt+F4` to close the app.

## Run

Download `karaoke-stage-win-x64` from the production GitHub Actions run. Extract the entire archive and launch `Karaoke.Stage.exe`. The x64 artifact includes .NET; the laptop needs Microsoft Edge WebView2 Runtime and an internet connection. If Windows Application Control blocks the build, use the normal approval process for that laptop.

To run from source with the .NET 10 SDK:

```powershell
dotnet run --project apps/video
```

## YouTube sign-in

Playback uses the direct YouTube watch page in a dedicated WebView2 profile. The app reuses the Windows prototype’s profile, so an existing sign-in on the same laptop carries over. If setup is needed, close the stage and open the sign-in window:

```powershell
.\Karaoke.Stage.exe --sign-in
```

From source, use `dotnet run --project apps/video -- --sign-in`. Complete any cookie prompt and sign in to the Google account with YouTube Premium. Close the setup window and relaunch the stage. No buttons, browser fullscreen shortcut, or sign-in are required during normal playback. The app does not bypass YouTube availability restrictions.

## Integration

The production app loads the React graphics at `/stage-display` on the same Azure Static Web Apps origin used by the host and artists. That route does not play video in a regular browser. The app composites those graphics over a separate Chromium control for YouTube. Both native layers share one fullscreen window; a validated message bridge carries play, stop, playback status, and timing for the host’s read-only countdown in Karaoke, Pre-party, and After-party. Test builds may point to a loopback server using `--stage-url http://localhost:5173/stage-display`.

The same bridge cues the Windows app’s bundled sound effects. The build copies the source MP3s from `docs` into `Sounds` beside the executable. Keep that folder with the rest of the app when installing it; the cues do not play on the host or artist page.

On the host page, open **Audio** to set the Windows stage’s YouTube, Boom, Applause, and Idle Music volumes independently. Slider changes apply automatically. A channel set to 0% stays silent.

Turn off **Idle music crossfade player** in **Audio** to stop idle music and close its two YouTube players. Stage keeps them closed, even after **Restart idle screen**, until the host turns the switch back on. This does not affect the idle graphics, karaoke, or pre-party and after-party playback.

When nobody is singing, Stage shuffles original recordings from the Azure-backed catalog. In **Audio → Idle music timing**, the host can set the preview length (5–60 seconds, default 10) and crossfade length (0–10 seconds, default 2, capped at half the preview length). The preview length includes the fade-out. Zero seconds switches tracks without a fade. The projector shows the song and artist in the singer bar; the two direct YouTube watch pages appear only in the movable **Idle music players** window. Stage opens that window on a different display when one is available. You can reopen it from the Stage right-click menu. Both players reuse Stage’s signed-in YouTube profile. Starting a performance stops idle music immediately; it resumes after the performance. Set **Idle Music** to 0% to turn it off.

When idle playback starts, the first recording plays on its own for at least 10 uninterrupted seconds before Stage loads the second. Stage starts incoming recordings muted at 0:50 (earlier for short clips) and checks for a continuous buffer and two seconds of steady playback before fading in, without pausing or seeking again at the fade. The **Idle music players** window opens normally when idle playback first starts. The main Stage window uses a disco-ball icon.

If the idle screen gets stuck, right-click the Stage and select **Restart idle screen**. This resets the idle effects and recreates both idle music players if idle audio is enabled. The option is unavailable during karaoke or party mode and does not change the event mode, queue, or scores.
