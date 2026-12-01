export type ThemeId = string
export type SingerScoreStyle = 'afterburn' | 'pixel' | 'neon' | 'whiteout'

export type KaraokeTheme = {
  id: ThemeId
  name: string
  singerScoreStyle?: SingerScoreStyle

  // Global look
  appBackgroundCss: string

  // Optional page-specific assets
  welcomeImageUrl?: string

  // Optional general accent hints (future-proofing)
  accentA?: string
  accentB?: string
  accentC?: string
}
