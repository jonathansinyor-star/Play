import '@fontsource-variable/rubik'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { MapGame } from './map/MapGame'
import './styles.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MapGame />
  </StrictMode>,
)
