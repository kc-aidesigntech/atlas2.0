import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const server = await createServer({ envFile: false, server: { middlewareMode: true, hmr: false }, ssr: { noExternal: ['@atlas/shared'] } })
try {
  const { SupabaseAuthProvider } = await server.ssrLoadModule('/src/auth/SupabaseAuthProvider.tsx')
  const { default: Header } = await server.ssrLoadModule('/src/features/atlas2026/singlepane/components/myWallet/WalletTierHeader.tsx')
  const { TIER_BADGE_COLORS } = await server.ssrLoadModule('/src/features/atlas2026/shared/theme.ts')
  function badge(tierKey, tierStatus = 'active') {
    const wallet = createElement(Header, {
      displayName: 'Sample staff', accountSettings: {}, metaLines: [],
      standing: { tierKey, tierStatus, isLucidEmployee: false, designations: [] }
    })
    const header = renderToStaticMarkup(createElement(SupabaseAuthProvider, null, wallet))
    return header.match(/<\/h2><span[^>]* style="([^"]*)"[^>]*>([^<]*)<\/span>/)?.slice(1)
  }
  for (const [tier, code, fill, ink] of [
    ['t2', 'T2', '#ffc75b', '#000000'],
    ['t2b', 'T2B', '#f04e3a', '#000000'],
    ['t3', 'T3', '#358157', '#ffffff'],
    ['t3a', 'T3A', '#154579', '#ffffff'],
    ['t4', 'T4', '#4c487a', '#ffffff'],
    ['t4plus', 'T4+', '#000000', '#ffffff']
  ]) {
    const [style, label] = badge(tier)
    const colors = Object.fromEntries(style.split(';').map(pair => pair.split(':')))
    assert.equal(label, code)
    assert.equal(colors['background-color'], fill, code)
    assert.equal(colors.color, ink, code)
  }
  assert.deepEqual(TIER_BADGE_COLORS.t1, { fill: '#ffffff', textColor: '#000000' })
  assert.equal(badge('t1'), undefined)
  assert.equal(badge('t4plus', 'alum'), undefined)
  assert.equal(badge(null), undefined)
  console.log('Wallet tier badge colors and eligibility passed.')
} finally {
  await server.close()
}
