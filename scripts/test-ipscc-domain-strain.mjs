import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({ envFile: false, server: { middlewareMode: true, hmr: false }, ssr: { noExternal: ['@atlas/shared'] } })
try {
  const strain = await server.ssrLoadModule('/src/features/atlas2026/wallet/domain/ipsccDomainStrain.ts')

  assert.equal(strain.ipsccScoreToStrain(5), 1)
  assert.equal(strain.ipsccScoreToStrain(1), 5)
  assert.deepEqual(
    strain.DEFAULT_IPSCC_DOMAIN_CROSSWALK.filter((row) => row.mappedDomain === 'habitat').map((row) => row.competencyKey),
    ['competency_3_worldview_awareness', 'competency_8_self_reflection']
  )
  assert.deepEqual(
    strain.DEFAULT_IPSCC_DOMAIN_CROSSWALK.filter((row) => row.mappedDomain === 'work').map((row) => row.competencyKey),
    ['competency_2_learning_together', 'competency_6_hope_and_possibility', 'competency_7_moving_towards']
  )

  const view = strain.buildIpsccDomainStrainView({
    selfAssessments: [
      {
        id: 'self-3',
        navigatorName: 'alex',
        weekStartIso: '2026-12-15',
        submittedAtIso: '2026-12-21T00:00:00.000Z',
        competencyScores: {
          competency_1_connection: 4,
          competency_2_learning_together: 5,
          competency_3_worldview_awareness: 3,
          competency_4_relationship_focus: 4,
          competency_5_mutuality: 4,
          competency_6_hope_and_possibility: 5,
          competency_7_moving_towards: 4,
          competency_8_self_reflection: 3,
          competency_9_feedback: 4,
          competency_10_co_reflection: 4
        },
        note: ''
      },
      {
        id: 'self-2',
        navigatorName: 'alex',
        weekStartIso: '2026-12-08',
        submittedAtIso: '2026-12-14T00:00:00.000Z',
        competencyScores: {
          competency_2_learning_together: 4,
          competency_3_worldview_awareness: 3
        },
        note: ''
      },
      {
        id: 'self-1',
        navigatorName: 'alex',
        weekStartIso: '2026-12-01',
        submittedAtIso: '2026-12-07T00:00:00.000Z',
        competencyScores: {
          competency_2_learning_together: 3,
          competency_3_worldview_awareness: 2
        },
        note: ''
      }
    ],
    encounters: Array.from({ length: 10 }, (_, index) => ({
      id: `enc-${index}`,
      navigatorName: 'alex',
      enrolleeId: 'e1',
      enrolleeName: 'enrollee',
      enrollmentId: 'en1',
      submittedAtIso: `2026-12-${String(index + 1).padStart(2, '0')}T00:00:00.000Z`,
      submittedBy: 'enrollee',
      itemScores: [3, 3, 2, 3, 3, 2, 3, 3, 3, 3],
      instrument: 'legacy-competency-aligned',
      note: ''
    })),
    privacy: { totalEncounterSubmissions: 10, minEntriesToRevealAverages: 10, averagesRevealed: true }
  })

  const work = view.spokes.find((spoke) => spoke.domain === 'work')
  const learning = work.competencies.find((row) => row.competencyKey === 'competency_2_learning_together')
  // Self scores 5, 4, 3 invert to strain 1, 2, 3. Moving average of those three is 2.
  assert.deepEqual(learning.selfLastThree, [1, 2, 3])
  assert.equal(learning.selfMovingAverage, 2)
  // Enrollee item 2 is 3, inverted strain 3, on every receipt.
  assert.equal(learning.enrolleeMovingAverage, 3)
  assert.equal(learning.disparity, 1)
  assert.equal(learning.coachingNeeded, true)
  assert.equal(view.enrolleeLoad.work > view.selfLoad.work, true)

  const locked = strain.buildIpsccDomainStrainView({
    selfAssessments: [],
    encounters: [],
    privacy: { totalEncounterSubmissions: 4, minEntriesToRevealAverages: 10, averagesRevealed: false }
  })
  assert.equal(locked.enrolleeLoad, null)
  assert.equal(locked.spokes[0].competencies[0].enrolleeMovingAverage, null)

  assert.equal(strain.ipsccStrainRailPercent(1), 0)
  assert.equal(strain.ipsccStrainRailPercent(5), 100)
  assert.equal(strain.ipsccStrainRailPercent(3), 50)
  assert.equal(strain.ipsccStrainRailDirection(2, 3), 'Enrollee higher strain')
  assert.equal(strain.ipsccStrainRailDirection(3.2, 3.15), 'Tied')
  assert.equal(strain.ipsccStrainRailDirection(2, null), '')

  const largest = strain.largestIpsccDisparityRows(view)
  assert.equal(largest.length, 4)
  assert.equal(largest[0].disparity >= largest[1].disparity, true)
  assert.equal(largest.every((row) => typeof row.disparity === 'number'), true)
  assert.deepEqual(strain.largestIpsccDisparityRows(locked), [])

  console.log('ipscc domain strain ok')
} finally {
  await server.close()
}
