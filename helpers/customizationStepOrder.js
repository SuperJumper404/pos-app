const stepRank = (step) => {
  const value = step.default_position
  if (value == null || value === '') return Infinity
  const rank = Number(value)
  return Number.isSafeInteger(rank) && rank >= 0 ? rank : Infinity
}

const sortDefaultSteps = (steps = []) =>
  [...steps].sort((left, right) =>
    stepRank(left) - stepRank(right) || Number(left.id) - Number(right.id)
  )

const sortProductStepsByDefault = (steps, catalog) => {
  const positions = new Map(
    sortDefaultSteps(catalog).map((step, index) => [String(step.id), index])
  )
  const rank = (step) => positions.get(String(step.step_id)) ?? Infinity
  return [...steps].sort((left, right) => rank(left) - rank(right) || 0)
}

module.exports = { sortDefaultSteps, sortProductStepsByDefault }
