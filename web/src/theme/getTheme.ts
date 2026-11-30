import type { KaraokeTheme, ThemeId } from './types'
import { DEFAULT_THEME_ID, THEMES } from './themes'

export function getTheme(themeId: ThemeId | undefined | null): KaraokeTheme {
  const candidate = themeId ?? DEFAULT_THEME_ID
  return THEMES.find((t) => t.id === candidate) ?? THEMES[0]
}
