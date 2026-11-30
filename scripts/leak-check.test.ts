// @ts-expect-error plain .mjs without types
import { scan } from './leak-check.mjs'

test('scan flags whole forbidden words and task text, ignores revealOrder', () => {
  expect(scan('a Master b')).toHaveLength(1)
  expect(scan('x corners y')).toHaveLength(1)
  expect(scan('revealOrder, tiers? no: frontier')).toHaveLength(1) // "tiers" whole word
  expect(scan('revealOrder frontier')).toEqual([])
  expect(scan('hello Easy placeholder #3', ['Easy placeholder #3'])).toHaveLength(1)
})
