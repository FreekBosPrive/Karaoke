export type ThemeId = string

export type KaraokeTheme = {
  id: ThemeId
  name: string

  // Global look
  appBackgroundCss: string

  // Optional page-specific assets
  welcomeImageUrl?: string

  // Optional general accent hints (future-proofing)
  accentA?: string
  accentB?: string
  accentC?: string
}
