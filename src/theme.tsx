import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react'

type Theme = 'system' | 'light' | 'dark'
const preferenceKey = 'daymark.theme'
const ThemeContext = createContext<{ theme: Theme; select: (theme: Theme) => void }>({
  theme: 'system', select: () => {},
})

function readTheme(): Theme {
  try {
    const saved = localStorage.getItem(preferenceKey)
    if (saved === 'light' || saved === 'dark') return saved
  } catch { /* Use System when browser storage is unavailable. */ }
  return 'system'
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState(readTheme)
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])
  return <ThemeContext.Provider value={{ theme, select: next => {
    setTheme(next)
    try { localStorage.setItem(preferenceKey, next) }
    catch { /* The preference still applies for the current visit. */ }
  } }}>{children}</ThemeContext.Provider>
}

export function ThemeControl() {
  const { theme, select } = useContext(ThemeContext)
  return (
    <label className="theme-control">
      <span>Theme</span>
      <select value={theme} onChange={event => select(event.target.value as Theme)}>
        <option value="system">System</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </label>
  )
}
