const assert = require('assert')
const {
  formatShopTime,
  getDayPeriods,
  getPickupTimeOptions,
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


const monday = new Date(2026, 11, 14, 11, 46)
const week = [{ isOpen: true, periods: [{ from: 11, to: 12 }, { from: 18, to: '18:31' }] }]
const defaultPickup = { text: 'Dès que possible', value: '' }
const values = (hours, now, selected) => getPickupTimeOptions(hours, now, selected).map(option => option.value)
assert.deepStrictEqual(getPickupTimeOptions(week, monday)[0], defaultPickup)
assert.deepStrictEqual(values(week, monday), ['', '18:00', '18:15', '18:30'])
assert.deepStrictEqual(values(week, monday, '11:40'), ['', '11:40', '18:00', '18:15', '18:30'])
assert.deepStrictEqual(values([{ isOpen: false, from: 8, to: 23 }], monday), [''])
assert.deepStrictEqual(values([], new Date(2026, 11, 14, 23, 14)), ['', '23:15', '23:30', '23:45'])
assert.deepStrictEqual(values([], new Date(2026, 11, 14, 23, 59), '24:00'), [''])
const sunday = new Date(2026, 11, 20, 20, 15)
const sundayHours = [...Array(6).fill(null), { isOpen: true, from: 20, to: 21 }]
assert.deepStrictEqual(values(sundayHours, sunday), ['', '20:30', '20:45'])

console.log('shop hours tests passed')
