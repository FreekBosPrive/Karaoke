# Themes / Party Layouts

This application supports **party layouts** (also called **themes**) that change the look & feel of **all three pages**:

- Artist (`/`)
- Host (`/host`)
- Karaoke Stage for Windows

The Host selects the active theme from a dropdown in the Host UI. The Artist page and Windows stage pick up the change from shared party state, including on separate devices.

## Available Themes

- **Partytime** (`partytime`): the default neon party theme.
- **Arcade Games** (`arcade-games`): classic pixel-art karaoke, with cyan, magenta, and coin-yellow accents on a midnight arcade grid.
- **Gauss Fusion Christmas** (`gauss-fusion-christmas`): company green, navy, white, and silver, with a snowy stellarator Christmas welcome screen.
- **70s Retro** (`retro70s`): chocolate brown backgrounds with burnt orange, mustard gold, and olive accents, plus a matching disco welcome image.

Select **70s Retro** in the Host theme dropdown to apply it across Artist, Host, and the Windows stage. Its welcome asset is `web/public/images/karaoke-retro70s-welcome.png`.

## Video Score Effects

| Theme | `singerScoreStyle` | Effect |
| --- | --- | --- |
| Partytime | `neon` | **Neon Afterparty:** fuchsia, periwinkle, and mint jets with a neon fireworks burst and lingering purple fog. |
| Arcade Games | `pixel` | **Pixel Overdrive:** stepped 8-bit flames, a cyan arcade grid, and square burst particles without fog. |
| Gauss Fusion Christmas | `whiteout` | **Fusion Whiteout:** green plasma, silver-green fireworks, snowflake confetti, and lingering frost and snow. |
| 70s Retro | `afterburn` | **Inferno Afterburn:** upward cartoon flames, warm fireworks, confetti, and lingering smoke. |

The singer bar charges near the high score. Crossing strictly above it shakes the entire singer bar and triggers a burst with two shockwave rings. A tie does not trigger a burst. Falling back to or below the high score removes the leading effects. The leader bar does not shake. Switching themes during a lead swaps the effect without replaying the crossing. Reduced-motion mode keeps the score readable without the decorative animations.

## Where Themes Live

Themes are defined in:

- `web/src/theme/themes.ts`

Each theme has an ID, display name, and a set of visual tokens (colors/gradients/images).

The helper used to resolve the active theme is:

- `web/src/theme/getTheme.ts`

The theme is applied globally (CSS variables on `<html>`) by:

- `web/src/theme/ThemeApplier.tsx`

The global background is read from CSS variables in:

- `web/src/index.css`

## How The Theme Is Stored

The active theme ID is part of the shared karaoke state:

- `web/src/state/types.ts` (`themeId`)
- `web/src/state/reducer.ts` (default + `theme.set` action)

In production, Azure Table Storage persists the shared theme. The WebSocket relay pushes the host's selection to artist phones and the Windows stage without polling or reloading. The local Vite development server uses browser storage instead.

- `web/src/state/store.ts` (client synchronization)
- `web/api/party/index.js` (shared state endpoint)

This means:

- If the browser refreshes, the selected theme remains.
- If multiple pages are open (Artist/Host/Video), they apply a Host theme change as soon as they receive the shared state update.

## Adding A New Theme (Step-by-step)

### 1) Add required assets (images)

Put theme-specific images under:

- `web/public/images/`

Examples:

- Welcome background for idle video mode
- Optional backgrounds/textures used by Artist/Host pages

After adding the file, it will be available by URL at runtime as:

- `/images/<file-name>`

Example (current welcome image):

- `web/public/images/karaoke-party-welcome.png` → `/images/karaoke-party-welcome.png`

### 2) Register the theme in code

Edit:

- `web/src/theme/themes.ts`

Add a new entry to `THEMES`:

- Choose a unique `id` (lowercase, no spaces)
- Provide a human-readable `name`
- Set `appBackgroundCss` (a CSS background string)
- Optionally set `welcomeImageUrl` (used by the Windows stage idle/welcome screen)
- Optionally set `accentA`/`accentB`/`accentC`
- Optionally set `singerScoreStyle` to one of the values above. If omitted, the Windows stage uses Neon Afterparty.

Minimal example:

```ts
{
  id: 'christmas',
  name: 'Christmas',
  appBackgroundCss:
    'radial-gradient(1200px circle at 20% 10%, #0b3d2e 0%, transparent 60%), linear-gradient(180deg, #050510 0%, #071a12 100%)',
  welcomeImageUrl: '/images/karaoke-christmas-welcome.png',
  accentA: '#22c55e',
  accentB: '#ef4444',
  accentC: '#fbbf24',
}
```

### 3) Make the theme affect more UI (optional but recommended)

Right now the theme is already applied globally via:

- `--app-bg` (changes background on all pages)

To theme more UI elements, use CSS variables instead of hard-coded colors.

Recommended approach:

- Add new tokens to `KaraokeTheme` (`web/src/theme/types.ts`)
- Apply them as CSS variables in `ThemeApplier` (`web/src/theme/ThemeApplier.tsx`)
- Consume them in components via CSS variables (inline style or Tailwind with arbitrary values)

Example consumption patterns:

- Inline: `style={{ background: 'var(--panel-bg)' }}`
- Tailwind arbitrary value: `className="bg-[var(--panel-bg)]"`

### 4) Verify it shows up in the Host dropdown

The Host page builds the selector from the `THEMES` list:

- `web/src/pages/HostPage.tsx`

So once your theme is added to `THEMES`, it will automatically appear.

## Windows Stage: Welcome Background

The Windows stage uses the active theme’s `welcomeImageUrl` to show the idle welcome screen.

Implementation:

- `web/src/pages/StageDisplay.tsx`

Behavior:

- When idle: welcome background is visible.
- When playback starts: it fades out.
- When playback ends (natural end or Host stop): it fades back in.

The image uses the available width where possible and fits within the padded area below the score bars without cropping or changing its aspect ratio.

## Gauss Fusion Christmas

Select **Gauss Fusion Christmas** in the Host dropdown. The Artist page and idle Stage use snow white `#F5FFF8`, mint `#DCF7EC`, and champagne gold `#FFC96B`, with Gauss green `#5FB030` for accents and navy `#1C2158` for readable text. The Host controls retain their dark surfaces.

- Original welcome artwork (retained as an asset): `/images/karaoke-gauss-fusion-christmas-welcome.png`
- Original white company emblem: `/images/gauss-fusion-logo-white.png`
- Company website: https://gauss-fusion.com/
- Logo reference used for image generation and palette sampling: https://www.bayern-innovativ.de/fileadmin/map/bilder/logos/kompetenzprofile/gauss-fusion.jpg
- Original white emblem source: https://gauss-fusion.com/api/media/file/gauss-fusion-logo-white-contact.png?u=1788759443738

The welcome artwork uses the company logo as its reference, alongside a stylised stellarator coil wreath, snow, and pine branches. It is an illustration, not an engineering rendering of the facility.

The personal reaction buffer displays a string of bulbs based on [Toby's Pure CSS Christmas Lights](https://codepen.io/tobyj/pen/QjvEex). The bulbs follow the existing buffer charge and cooldown instead of flashing independently. The centered Get Ready notice uses the [Animate.css `bounceIn` entrance](https://animate.style/) once.

The Windows Stage's web overlay uses a bright welcome card, the [React Bits Aurora](https://reactbits.dev/backgrounds/aurora) (vendored at `c11eb578ae1c50f0cc04116554a4f23d58ccb24f` with its [license](../web/public/licenses/react-bits.txt)), and the [tsParticles Snow preset](https://www.npmjs.com/package/@tsparticles/preset-snow). Idle effects are detached when video takes over. The lead crossing keeps the existing shake, shockwave and boom timing, then adds green-and-gold fireworks and silver snowflakes using the [canvas-confetti fireworks and custom-shape examples](https://catdad.github.io/canvas-confetti/). The canvas is confined to the top of the Stage and is removed when the celebration ends or the singer falls behind. Reduced-motion users see the static welcome card, steady bulbs and an unanimated notice.

## Arcade Games

Select **Arcade Games** in the Host dropdown. Artist, Host, and the Windows stage use a dark arcade grid background with cyan `#22D3EE`, magenta `#E879F9`, and yellow `#FACC15` accents. The pixel-art welcome screen includes phone participation instructions, a pixel singer, joystick, hearts, and platform scenery.

- Welcome image: `/images/karaoke-arcade-games-welcome.png`
