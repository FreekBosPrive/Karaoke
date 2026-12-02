# Party Modes feature branch handoff

Updated: 2026-12-02
Repository: FreekBosPrive/Karaoke
Branch: `feature/party-modes`
Pull request: https://github.com/FreekBosPrive/Karaoke/pull/2

## Objective
Introduce Pre-party, Karaoke, and After-party experiences while preserving existing karaoke behavior. Play party music on the existing Windows Stage YouTube player, backed by a separate party music queue and host controls. Later support guest requests, Spotify takeover, and after-party results overlays.

## Verified repository status
At documentation time, GitHub comparison reports the branch **21 commits ahead of main and 0 behind**. The branch includes changes to StageWindow, HostPage, a new PartyModeControls component, party-music API, shared state/table modules, tests, and a party-modes CI workflow. These are repository changes, **not evidence of passing builds or working end-to-end playback**.

## Implemented in branch (based on repository diff and earlier work reports)
- Party-mode and host controls.
- Separate party-music API, queue/state and persistence modules.
- Host-only enqueue validation and playback state transitions, with unit test files.
- Distinct `party.play` and `party.stop` commands added to the Windows Stage.
- A dedicated CI workflow definition.

## Current milestone: Windows Stage playback integration
**Not complete.** The Stage commands are in place, but the party queue has not yet been demonstrated driving Stage playback end-to-end. Do not claim the feature is usable or merge-ready.

### Finish this milestone before moving on
1. Inspect the actual party-music API contracts, auth model, StageWindow message bridge, and current YouTube end-of-video handling.
2. Implement a secure host-authorized control path from party queue to Stage, without exposing host credentials to guest clients.
3. Start the queued YouTube video through `party.play`; on completion, report completion exactly once and advance to the next queued track.
4. Handle stop, mode switching, queue-empty, retries, and duplicate completion events safely, without changing KaraFun behavior.
5. Add automated tests and run web/API tests and the Windows build; document results and any environment limitations.
6. Commit implementation and tests to this branch, leaving the pull request in draft until verified.

## Subsequent milestones
1. Guest playlist browsing and QR requests, strictly restricted to tracks in the selected playlist; abuse/rate-limit controls.
2. Spotify takeover with coordinated YouTube video/audio fade and recovery.
3. After-party leaderboard, statistics, podium, and winner's encore.
4. Full integration, regression and CI validation; review security and merge readiness.

## Known risks and verification gaps
- Windows Stage must not leak Host authorization to guests.
- YouTube embed restrictions and playback failures need graceful handling.
- API state transitions must tolerate duplicate events and transient connectivity failures.
- No passing CI run, Windows build, or end-to-end playback test is confirmed by this handoff.
- Earlier progress estimates (about 70% of Phase 2, 40% overall) were subjective, not measured acceptance criteria.

## Handoff note
The assistant's previous session reported commits to GitHub. This environment can inspect and commit remote GitHub files, but cannot see uncommitted edits on another machine. Therefore this document does **not** certify that every local working-tree change is committed. Check `git status` in any local development workspace before claiming a clean handoff. No deployment or merge is requested.
