import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({ envFile: false, server: { middlewareMode: true, hmr: false }, ssr: { noExternal: ['@atlas/shared'] } })
try {
  const tasks = await server.ssrLoadModule('/src/features/atlas2026/wallet/domain/walletTasks.ts')
  const checks = await server.ssrLoadModule('/src/features/atlas2026/wallet/domain/walletTaskChecks.ts')

  const ipscc = {
    kind: 'ipscc_due',
    id: 'ipscc:elena:week-1',
    personId: 'elena',
    personName: 'elena rodriguez',
    daysWaiting: null
  }
  const mhSca = {
    kind: 'instrument_due',
    id: 'instrument:elena:mh_sca:2026-12-21',
    personId: 'elena',
    personName: 'elena rodriguez',
    instrument: 'mh_sca'
  }
  const svs = { ...mhSca, id: 'instrument:elena:svs:2026-12-21', instrument: 'svs' }
  const followUp = { kind: 'follow_up', id: 'follow-1', category: 'leads', text: 'call marcus t. back' }
  const priority = { kind: 'priority', id: 'priority:note-1', noteId: 'note-1', onDate: '2026-12-23', text: 'call the morning huddle list' }
  const nextIpscc = { ...ipscc, id: 'ipscc:elena:week-2' }

  assert.deepEqual(tasks.taskPress(ipscc), { kind: 'ipscc', personId: 'elena' })
  assert.deepEqual(tasks.taskPress(mhSca), { kind: 'instrument', personId: 'elena', instrument: 'mh_sca' })
  assert.deepEqual(tasks.taskPress(svs), { kind: 'instrument', personId: 'elena', instrument: 'svs' })
  assert.deepEqual(tasks.taskPress({ kind: 'self_reflection_due', id: 'self-reflection:week-1', daysWaiting: 8 }), {
    kind: 'self_reflection'
  })
  assert.equal(tasks.taskPress(followUp).kind, 'check')
  assert.deepEqual(tasks.taskPress(priority), { kind: 'priority', noteId: 'note-1', onDate: '2026-12-23' })
  assert.equal(tasks.taskIsLinked(ipscc), true)
  assert.equal(tasks.taskIsLinked(priority), true)
  assert.equal(tasks.taskIsLinked(followUp), false)
  assert.equal(tasks.taskCompletesWhenCleared(priority), false)
  assert.equal(tasks.taskWorkKey(ipscc), tasks.taskWorkKey(nextIpscc))
  assert.equal(tasks.parseWalletTask(priority)?.kind, 'priority')

  const completed = checks.linkedTasksCompletedSince([ipscc, mhSca, svs, followUp], [svs, followUp], [])
  assert.deepEqual(
    completed.map((task) => task.id),
    [ipscc.id, mhSca.id]
  )

  const rolled = checks.linkedTasksCompletedSince([ipscc], [nextIpscc], [])
  assert.deepEqual(rolled, [])

  const alreadyChecked = checks.linkedTasksCompletedSince([ipscc], [], [{ taskId: ipscc.id, task: ipscc, doneAtIso: '2026-12-22T12:00:00.000Z' }])
  assert.deepEqual(alreadyChecked, [])

  const deletedPriority = checks.linkedTasksCompletedSince([priority], [], [])
  assert.deepEqual(deletedPriority, [])

  const checkedAt = new Date(2026, 11, 23, 12, 0, 0)
  const checkedPriority = checks.padTasks(
    [priority],
    [{ taskId: priority.id, task: priority, doneAtIso: checkedAt.toISOString() }],
    checkedAt
  )
  assert.deepEqual(checkedPriority.map((task) => task.id), [priority.id])

  console.log('wallet task links ok')
} finally {
  await server.close()
}
