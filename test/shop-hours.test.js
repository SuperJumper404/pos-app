const assert = require('assert')
const {
  formatShopTime,
  getDayPeriods,
  isHourInPeriods,
  normalizeShopHours,
  validPeriods,
} = require('../helpers/shopHours')

assert.deepStrictEqual(getDayPeriods({ from: 8, to: 20 }), [
  { from: 8, to: 20 },
])
assert.deepStrictEqual(
  getDayPeriods({ periods: [{ from: 8, to: 12 }, { from: 14, to: 17 }] }),
  [{ from: 8, to: 12 }, { from: 14, to: 17 }]
)
assert.strictEqual(
  validPeriods({ periods: [{ from: 8, to: 12 }, { from: 14, to: 17 }] }).length,
  2
)
assert.strictEqual(
  isHourInPeriods({ periods: [{ from: 8, to: 12 }, { from: 14, to: 17 }] }, 13),
  false
)
assert.strictEqual(
  isHourInPeriods({ periods: [{ from: 8, to: 12 }, { from: 14, to: 17 }] }, 15),
  true
)
assert.deepStrictEqual(
  normalizeShopHours([{ dayName: 'Lundi', from: 8, to: 20 }])[0].periods,
  [{ from: 8, to: 20 }]
)

assert.strictEqual(formatShopTime('8'), '08:00')
assert.strictEqual(formatShopTime('22:10'), '22:10')
assert.strictEqual(formatShopTime(24), '24:00')
assert.strictEqual(formatShopTime('24:01'), '')
assert.strictEqual(formatShopTime(''), '')

const evening = { periods: [{ from: '22:10', to: '22:20' }] }
assert.strictEqual(isHourInPeriods(evening, '22:09'), false)
assert.strictEqual(isHourInPeriods(evening, '22:10'), true)
assert.strictEqual(isHourInPeriods(evening, '22:19'), true)
assert.strictEqual(isHourInPeriods(evening, '22:20'), false)
assert.strictEqual(isHourInPeriods({ from: '23:50', to: 24 }, '23:59'), true)
assert.strictEqual(validPeriods({ from: '', to: '22:00' }).length, 0)
assert.strictEqual(validPeriods({ from: '22:20', to: '22:10' }).length, 0)
assert.deepStrictEqual(normalizeShopHours([evening])[0].periods, evening.periods)

console.log('shop hours tests passed')
