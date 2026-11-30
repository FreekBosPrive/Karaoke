import { useEffect } from 'react'
import { useKaraokeState } from '../state/store'
import { getTheme } from './getTheme'

export function ThemeApplier({ children }: { children: React.ReactNode }) {
  const state = useKaraokeState()

  useEffect(() => {
    const theme = getTheme(state.themeId)

    document.documentElement.setAttribute('data-theme', theme.id)
    document.documentElement.style.setProperty('--app-bg', theme.appBackgroundCss)

    if (theme.accentA) document.documentElement.style.setProperty('--accent-a', theme.accentA)
    if (theme.accentB) document.documentElement.style.setProperty('--accent-b', theme.accentB)
    if (theme.accentC) document.documentElement.style.setProperty('--accent-c', theme.accentC)
  }, [state.themeId])

  return <>{children}</>
}
