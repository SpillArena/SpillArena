import assert from 'node:assert/strict'
import { test } from 'node:test'
import { RECENT_KEY, crackedDaily, daysAgo, proportionPanicDaily, recentGames, withOpened } from '../src/lib/returning.ts'

const reader = values => key => values[key] === undefined ? null : typeof values[key] === 'string' ? values[key] : JSON.stringify(values[key])
const now = new Date('2026-12-30T12:00:00Z')
const cracked = (values, extra = {}) => crackedDaily(reader(values), { now, english: false, username: null, ...extra })
const won = { won: true, guesses: 3, length: 5 }

test('the last opened games come newest first, with the newest time from device or account', () => {
  const value = withOpened(reader({ [RECENT_KEY]: { hangbot: 100, fleetbot: 200 } }), 'hangbot', 300)
  const read = reader({ [RECENT_KEY]: value })
  assert.deepEqual(recentGames(read).map(game => game.slug), ['hangbot', 'fleetbot'])
  const account = { sipzone: { updatedAt: '2026-12-30T10:00:00Z' }, hangbot: { updatedAt: '1970-01-01T00:00:00Z' }, cracked: { updatedAt: 'nonsense' } }
  assert.deepEqual(recentGames(read, account).map(game => game.slug), ['sipzone', 'hangbot', 'fleetbot'])
})

test('broken storage counts as nothing played', () => {
  for (const value of ['{', 'null', '[]', '7', '{"hangbot":"x"}']) assert.deepEqual(recentGames(reader({ [RECENT_KEY]: value })), [])
  assert.deepEqual(cracked({ 'cracked:daily': '{', 'cracked:history': '[]' }), { state: 'new', streak: 0 })
})

test('days are calendar days', () => {
  assert.equal(daysAgo(new Date(2026, 11, 29, 23, 59).getTime(), new Date(2026, 11, 30, 0, 1)), 1)
  assert.equal(daysAgo(new Date(2026, 11, 30, 0, 1).getTime(), new Date(2026, 11, 30, 23, 59)), 0)
})

test('Cracked: started, done and streak, per language and owner', () => {
  const game = { date: '2026-12-30', guesses: ['x'] }
  assert.equal(cracked({ 'cracked:daily': { owner: null, game } }).state, 'started')
  assert.equal(cracked({ 'cracked:daily': { owner: 'Kari', game } }).state, 'new')
  assert.equal(cracked({ 'cracked:daily': { owner: null, game: { ...game, date: '2026-12-29' } } }).state, 'new')
  const history = { '2026-12-28': won, '2026-12-29': won }
  assert.deepEqual(cracked({ 'cracked:history': history }), { state: 'new', streak: 2 })
  assert.deepEqual(cracked({ 'cracked:history': { ...history, '2026-12-30': { won: false } } }), { state: 'done', streak: 0 })
  assert.deepEqual(cracked({ 'cracked:history': { '2026-12-30': won } }, { account: { history } }), { state: 'done', streak: 3 })
  assert.deepEqual(cracked({ 'cracked:history': history }, { english: true }), { state: 'new', streak: 0 })
})

test('each daily follows its own midnight', () => {
  const late = new Date('2026-12-30T23:30:00Z') // 00:30 on the 31st in Norway
  assert.equal(crackedDaily(reader({ 'cracked:history': { '2026-12-30': won } }), { now: late, english: false, username: null }).state, 'new')
  assert.equal(proportionPanicDaily(reader({ 'pp:lastDailyPlayed': '2026-12-30' }), late).state, 'done')
  assert.equal(proportionPanicDaily(reader({ 'pp:lastDailyPlayed': '2026-12-29' }), late).state, 'new')
})
