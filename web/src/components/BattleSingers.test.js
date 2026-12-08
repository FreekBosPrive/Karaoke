import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

test('battle portraits follow the active singer and support singing together', async () => {
  const server = await createServer({
    root: fileURLToPath(new URL('../..', import.meta.url)),
    server: { middlewareMode: true },
    appType: 'custom',
  })
  try {
    const { BattleSingers } = await server.ssrLoadModule('/src/components/BattleSingers.tsx')
    const battle = {
      id: 'battle', status: 'performing', activeSinger: 0,
      singers: [
        { entryId: 'first', name: 'Filippo Levi', fighter: 'male', guestId: 'filippo-levi' },
        { entryId: 'second', name: 'Guest', fighter: 'female' },
      ],
    }
    const render = activeSinger => renderToStaticMarkup(React.createElement(BattleSingers, { battle: { ...battle, activeSinger } }))
    const first = render(0)
    const second = render(1)
    const both = render('both')
    assert.match(first, /Filippo Levi: singing/)
    assert.match(first, /Guest: waiting/)
    assert.match(first, /guest-portraits\/filippo-levi\.webp/)
    assert.match(first, /filter:grayscale\(0\)/)
    assert.match(first, /filter:grayscale\(1\)/)
    assert.match(second, /Filippo Levi: waiting/)
    assert.match(second, /Guest: singing/)
    assert.equal((both.match(/filter:grayscale\(0\)/g) ?? []).length, 2)
    assert.doesNotMatch(both, /filter:grayscale\(1\)/)
  } finally {
    await server.close()
  }
})
