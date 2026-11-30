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
]

export const DEFAULT_THEME_ID: ThemeId = 'partytime'
