import { load, save } from '../core/storage'

type Sound = 'hit' | 'putt' | 'cup' | 'water' | 'late' | 'no'

let on = load('golf.sound', false)
let audio: AudioContext | null = null
export const soundOn = () => on
export function setSound(next: boolean) {
  on = next
  save('golf.sound', next)
  if (next) play('putt')
}

/** One note that slides from one pitch to another. */
function note(from: number, to: number, seconds: number, type: OscillatorType, volume: number, after = 0) {
  const start = audio!.currentTime + after
  const tone = audio!.createOscillator()
  const gain = audio!.createGain()
  tone.type = type
  tone.frequency.setValueAtTime(from, start)
  tone.frequency.exponentialRampToValueAtTime(to, start + seconds)
  gain.gain.setValueAtTime(volume, start)
  gain.gain.exponentialRampToValueAtTime(0.001, start + seconds)
  tone.connect(gain).connect(audio!.destination)
  tone.start(start)
  tone.stop(start + seconds)
}

const SOUNDS: Record<Sound, () => void> = {
  hit: () => {
    note(900, 120, 0.09, 'square', 0.12)
    note(320, 900, 0.5, 'triangle', 0.05, 0.05)
  },
  putt: () => note(520, 260, 0.07, 'square', 0.08),
  cup: () => [523, 659, 784, 1047].forEach((pitch, i) => note(pitch, pitch, 0.16, 'square', 0.06, i * 0.09)),
  water: () => {
    note(700, 90, 0.35, 'sine', 0.16)
    note(240, 60, 0.5, 'triangle', 0.1, 0.08)
  },
  late: () => note(300, 110, 0.4, 'sawtooth', 0.06),
  no: () => note(200, 160, 0.12, 'square', 0.05),
}

export function play(sound: Sound) {
  if (!on) return
  try {
    audio ??= new AudioContext()
    void audio.resume()
    SOUNDS[sound]()
  } catch {
    // The game works without sound.
  }
}
