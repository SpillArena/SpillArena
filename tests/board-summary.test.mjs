import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { BOARDS, boardSummary } from '../shared/admin-server.js'

test('the best result is the fewest pieces in ChainRoll', async () => {
  const sql = new DatabaseSync(':memory:')
  sql.exec('CREATE TABLE chainroll_scores (username TEXT, pieces INTEGER, created_at TEXT)')
  for (const pieces of [14, 9, 12]) sql.prepare('INSERT INTO chainroll_scores VALUES (?, ?, ?)').run('kari', pieces, '2026-12-31')
  const env = {
    DB: {
      prepare: (query) => ({
        bind: (...args) => ({
          all: async () => ({ results: sql.prepare(query).all(...args) }),
          first: async () => sql.prepare(query).get(...args),
        }),
      }),
    },
  }
  const [row] = await boardSummary(env, 'kari')
  assert.equal(row.game, 'chainroll')
  assert.equal(row.best, 9)
  assert.equal(BOARDS.filter((board) => board.lowerIsBetter).length, 1)
})
