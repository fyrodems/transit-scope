export type Language = 'en' | 'pl'
export type Theme = 'light' | 'dark'
export function readPreference<T extends string>(key: string, choices: readonly T[], fallback: T): T {
  try {
    const value = localStorage.getItem(key)
    return choices.find((choice) => choice === value) ?? fallback
  } catch { return fallback }
}
export function savePreference(key: string, value: string) {
  try { localStorage.setItem(key, value) } catch { /* storage may be disabled */ }
}
