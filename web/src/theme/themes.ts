import type { KaraokeTheme, ThemeId } from './types'

export const THEMES: KaraokeTheme[] = [
  {
    id: 'partytime',
    name: 'Partytime',
    appBackgroundCss:
      'radial-gradient(1200px circle at 20% 10%, #2a1b66 0%, transparent 60%), radial-gradient(900px circle at 80% 20%, #0b3b6d 0%, transparent 55%), linear-gradient(180deg, #050510 0%, #0b0a13 40%, #050510 100%)',
    welcomeImageUrl: '/images/karaoke-party-welcome.png',
    accentA: '#f0abfc',
    accentB: '#818cf8',
    accentC: '#34d399',
  },
  {
    id: 'retro70s',
    name: '70s Retro',
    appBackgroundCss:
      'radial-gradient(1100px circle at 10% 0%, #713616 0%, transparent 65%), radial-gradient(900px circle at 95% 15%, #59502a 0%, transparent 60%), linear-gradient(180deg, #28170f 0%, #382014 45%, #1c120d 100%)',
    welcomeImageUrl: '/images/karaoke-retro70s-welcome.png',
    accentA: '#ffb36b',
    accentB: '#f6c453',
    accentC: '#b8c482',
  },
  {
    id: 'gauss-fusion-christmas',
    name: 'Gauss Fusion Christmas',
    appBackgroundCss:
      'radial-gradient(1100px circle at 10% 0%, #233d35 0%, transparent 65%), radial-gradient(900px circle at 95% 15%, #1c2158 0%, transparent 60%), linear-gradient(180deg, #101430 0%, #151b40 45%, #0b1025 100%)',
    welcomeImageUrl: '/images/karaoke-gauss-fusion-christmas-welcome.png',
    accentA: '#5fb030',
    accentB: '#ffffff',
    accentC: '#cbd5e1',
  },
]

export const DEFAULT_THEME_ID: ThemeId = 'partytime'
