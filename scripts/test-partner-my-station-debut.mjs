#!/usr/bin/env node
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const server = await createServer({
  root: fileURLToPath(new URL('../', import.meta.url)),
  envFile: false,
  server: { middlewareMode: true, hmr: false, ws: false },
  ssr: { noExternal: ['@atlas/shared'] }
})
try {
  const directory = '/src/features/atlas2026/singlepane/data-access'
  const { evaluatePartnerMyStationDebut, applyPartnerMyStationDebutMenuGate } =
    await server.ssrLoadModule(`${directory}/partnerMyStationDebut.ts`)
  const { isCountyCommonsMenuEnabled } = await server.ssrLoadModule(`${directory}/singlepaneRepository.ts`)
  const stationProfile = { organizationName: 'Harborview Demo Partner', partnerId: 'partner-1' }
  const answer = (zCode, score) => ({ parentCode: zCode.slice(0, 3), zCode, normalizedZCode: zCode, score, notEncountered: false })
  const evaluate = (answers, formVersion = '2026-z-burden-v2', status = 'completed') => evaluatePartnerMyStationDebut({
    stationProfile, surveyHistory: [{ formVersion, status, answers }]
  })

  assert.equal(evaluate([]).canDebut, false, 'empty answers keep My Station locked')
  const capacityOnly = evaluate([answer('Z59.1', 6)])
  assert.equal(capacityOnly.capacityEntryCount, 1)
  assert.equal(capacityOnly.specialtyGroups.length, 0)
  assert.equal(capacityOnly.canDebut, false, 'capacity without a specialty keeps My Station locked')
  const ready = evaluate([answer('Z59.1', 8), answer('Z56.0', 3)])
  assert.equal(ready.canDebut, true, 'a scored burden specialty unlocks My Station')
  assert.equal(evaluate([{ ...answer('Z59.1', 8), notEncountered: true }]).canDebut, false)
  assert.equal(evaluate([answer('Z59.1', 8)], '2026-z-burden-v2', 'draft').canDebut, false)
  assert.equal(evaluate([answer('Z59.1', 80)], '2026-z-domain-spectrum-v1').canDebut, false)

  const menus = { role: 'partner', topMenus: ['referral portal', 'my station', 'service capacity'], actionMenus: [] }
  assert.deepEqual(applyPartnerMyStationDebutMenuGate(menus, false).topMenus, ['referral portal', 'service capacity'])
  assert.deepEqual(applyPartnerMyStationDebutMenuGate(menus, true).topMenus, menus.topMenus)
  assert.equal(isCountyCommonsMenuEnabled(), false)

  console.log('partner my station debut checks passed')
} finally {
  await server.close()
}
