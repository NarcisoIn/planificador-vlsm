import { Moon, Sun } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'

const STORAGE_KEY = 'planificador-vlsm:tema'

function readStoredDark(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'oscuro'
  } catch {
    return false
  }
}

/** Modo claro por defecto; el oscuro es opcional y se recuerda en este navegador. */
export function ThemeToggle() {
  const [dark, setDark] = useState(readStoredDark)

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light'
    try {
      window.localStorage.setItem(STORAGE_KEY, dark ? 'oscuro' : 'claro')
    } catch {
      // sin almacenamiento: solo dura la sesión
    }
  }, [dark])

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-pressed={dark}
      aria-label={dark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
      title={dark ? 'Modo claro' : 'Modo oscuro'}
      onClick={() => setDark((value) => !value)}
    >
      {dark ? <Sun aria-hidden /> : <Moon aria-hidden />}
    </Button>
  )
}
