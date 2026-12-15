const MAX_DAILY_PERIODS = 2

const normalizePeriod = (period = {}) => ({
  from: period.from == null ? '' : period.from,
  to: period.to == null ? '' : period.to,
})

const getDayPeriods = (day = {}) => {
  const periods = Array.isArray(day.periods)
    ? day.periods
    : [{ from: day.from, to: day.to }]
  return periods.slice(0, MAX_DAILY_PERIODS).map(normalizePeriod)
}

const normalizeShopHours = (hours) => (Array.isArray(hours) ? hours : []).map((day) => ({
  ...day,
  periods: getDayPeriods(day),
}))

const timeInMinutes = (value) => {
  if (typeof value !== 'number' && typeof value !== 'string') return null

  const text = String(value).trim()
  if (!text) return null

  const clockTime = /^(\d{1,2}):([0-5]\d)$/.exec(text)
  const minutes = clockTime
    ? Number(clockTime[1]) * 60 + Number(clockTime[2])
    : Number(text) * 60

  return minutes >= 0 && minutes <= 1440 ? Math.round(minutes) : null
}

const formatShopTime = (value) => {
  const minutes = timeInMinutes(value)
  if (minutes === null) return ''

  const hours = String(Math.floor(minutes / 60)).padStart(2, '0')
  const remainder = String(minutes % 60).padStart(2, '0')
  return `${hours}:${remainder}`
}

const validPeriods = (day) => getDayPeriods(day).filter((period) => {
  const from = timeInMinutes(period.from)
  const to = timeInMinutes(period.to)
  return from !== null && to !== null && from < to
})

const isHourInPeriods = (day, time) => {
  const minute = timeInMinutes(time)
  return minute !== null && validPeriods(day).some((period) => (
    minute >= timeInMinutes(period.from) && minute < timeInMinutes(period.to)
  ))
}

const getPickupTimeOptions = (hours, now = new Date(), selected = '') => {
  const day = Array.isArray(hours) ? hours[(now.getDay() + 6) % 7] : null
  const minutesNow = now.getHours() * 60 + now.getMinutes()
  const interval = 15
  const firstSlot = (Math.floor(minutesNow / interval) + 1) * interval
  const slots = new Set()

  for (let minute = firstSlot; minute < 1440; minute += interval) {
    if (!day || (day.isOpen && isHourInPeriods(day, minute / 60))) slots.add(minute)
  }

  const selectedMinute = timeInMinutes(selected)
  if (selectedMinute !== null && selectedMinute < 1440 && formatShopTime(selected) === selected) {
    slots.add(selectedMinute)
  }

  return [
    { text: 'Dès que possible', value: '' },
    ...[...slots].sort((a, b) => a - b).map((minute) => {
      const time = formatShopTime(minute / 60)
      return { text: time, value: time }
    }),
  ]
}

module.exports = {
  MAX_DAILY_PERIODS,
  formatShopTime,
  getDayPeriods,
  getPickupTimeOptions,
  isHourInPeriods,
  normalizeShopHours,
  validPeriods,
}
