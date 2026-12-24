import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({ envFile: false, server: { middlewareMode: true, hmr: false }, ssr: { noExternal: ['@atlas/shared'] } })
try {
  const mapping = await server.ssrLoadModule('/src/features/atlas2026/singlepane/data-access/domainLoadMapping.ts')

  assert.equal(mapping.mapZCodeToDomainBucket('Z56', 'Z56.2'), 'work')
  assert.equal(mapping.mapZCodeToDomainBucket('Z59', 'Z59.1'), 'habitat')
  assert.equal(mapping.mapZCodeToDomainBucket('Z60', 'Z60.4'), 'socialNetworks')
  assert.equal(mapping.mapZCodeToDomainBucket('Z55'), 'work')
  assert.equal(mapping.mapZCodeToDomainBucket('Z58'), 'habitat')

  const enrollee = mapping.buildEnrolleeZCodeLoadBreakdown({
    enrolleeId: 'enrollee-303',
    enrollmentId: 'enrollment-303',
    fullName: 'Pilot Enrollee',
    activeZCodeDetails: [
      { enrolleeZCodeId: 'z1', parentCode: 'Z56', zCode: 'Z56.2' },
      { enrolleeZCodeId: 'z2', parentCode: 'Z59', zCode: 'Z59.1' },
      { enrolleeZCodeId: 'z3', parentCode: 'Z60', zCode: 'Z60.4' }
    ]
  })
  assert.equal(enrollee.habitatTotal, 1)
  assert.equal(enrollee.workTotal, 1)
  assert.equal(enrollee.socialNetworksTotal, 1)
  assert.equal(enrollee.sourceKind, 'enrolleeRecords')
  assert.equal(enrollee.rows.length, 3)

  const specialty = mapping.buildPartnerCapacityLoadBreakdown({
    subjectId: 'harborview',
    subjectLabel: 'Harborview Family Advocacy Center',
    burdenScores: [],
    specialtyZCodes: ['Z55.2', 'Z56.0', 'Z56.6', 'Z59.0', 'Z59.1', 'Z59.6', 'Z59.7', 'Z60.0', 'Z60.2', 'Z60.4', 'Z63.0', 'Z65.4']
  })
  assert.equal(specialty.workTotal, 3)
  assert.equal(specialty.habitatTotal, 4)
  assert.equal(specialty.socialNetworksTotal, 5)
  assert.equal(specialty.sourceLabel, 'partner z-code specialty capacity')

  const scored = mapping.buildPartnerCapacityLoadBreakdown({
    subjectId: 'harborview',
    subjectLabel: 'Harborview Family Advocacy Center',
    burdenScores: [
      { zCode: 'Z56.0', burdenScore: 7 },
      { zCode: 'Z59.1', burdenScore: 8 },
      { zCode: 'Z60.4', burdenScore: 7 }
    ],
    specialtyZCodes: ['Z56.0']
  })
  assert.equal(scored.workTotal, 2)
  assert.equal(scored.habitatTotal, 1)
  assert.equal(scored.socialNetworksTotal, 2)
  assert.equal(scored.sourceLabel, 'partner z-code service capacity')

  console.log('z-code load chart mapping ok')
} finally {
  await server.close()
}
