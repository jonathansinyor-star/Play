import { expect, test } from 'vitest'
import photos from '../supabase/photos.json'
import places from '../supabase/places.json'
import { named } from './names'

const HEBREW = /[\u0590-\u05ff]/

test('every place and photo of the rooms has English', () => {
  for (const { name, area, fact } of places) {
    expect(JSON.stringify(named({ name, area, fact })), name).not.toMatch(HEBREW)
  }
  for (const { id, place, caption, credit, license } of photos) {
    expect(JSON.stringify(named({ photo: id, name: place, caption, credit, license })), id).not.toMatch(HEBREW)
  }
})

test('a photo still being guessed gets nothing the server did not send', () => {
  expect(named({ photo: photos[0].id, ratio: 1 })).toEqual({ photo: photos[0].id, ratio: 1 })
})
