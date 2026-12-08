# Karaoke battles

Two guests can perform the same karaoke song as a battle once both accept. If either declines, both solo requests remain queued, including for an explicit challenge.

During the performance, the Stage replaces the normal singer and leader overlay with two named bars. Both use the same scale, based on the existing leaderboard record (or 30 points when there is no positive record). If either score exceeds that scale, both bars gain the same headroom. The challenged singer starts; the host can pass the microphone back and forth without interrupting playback. The glow and a directional spark burst mark the handoff. Each reaction uses the normal emoji weight and per-device burst protection, but affects only the singer on the microphone when the server processes it. Scores cannot go below zero.

The higher score wins. Equal scores, including 0–0, go to the challenged singer. The winner's own points plus the other singer's points become one performance on the normal karaoke leaderboard. There is no separate vote. As for solo karaoke, stopping a performance finalizes its current score.

The Stage holds both final scores briefly; the losing bar drains into a curved stream of themed sparks. The winner's bar surges to the combined total. A new record adds a violent shake, expanding shock ring and fireworks, timed 800 ms after the BOOM begins. The winner moves into the normal leaderboard reveal, with the pre-song standings visible before placement. When the system requests reduced motion, the Stage skips the battle transfer and displays the final placement without the cinematic delay.

The directional bursts and paired fireworks adapt the **School Pride** and **Fireworks** examples from the [official canvas-confetti demos](https://catdad.github.io/canvas-confetti/). The microphone glow and transfer into the leaderboard use the official [Motion shared-layout animation pattern](https://motion.dev/docs/react-layout-animations).
