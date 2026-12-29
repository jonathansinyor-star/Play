import { useEffect, type RefObject } from 'react'

/** Keeps the game inside the part of the screen that a phone's keyboard leaves free. */
export function useVisibleHeight(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const view = window.visualViewport
    if (!view) return
    const fit = () => {
      const covered = innerHeight - view.height > 80 && view.scale === 1
      ref.current?.style.setProperty('height', covered ? `${view.height}px` : '')
      if (covered) scrollTo(0, 0)
    }
    view.addEventListener('resize', fit)
    return () => view.removeEventListener('resize', fit)
  }, [ref])
}
