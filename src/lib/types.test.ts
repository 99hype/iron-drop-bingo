import { expect, test } from 'vitest'

test('supabase env present', () => {
  expect(import.meta.env.VITE_SUPABASE_URL).toBeDefined()
})
