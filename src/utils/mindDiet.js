// ── Consistently missing food groups ─────────────────────────
// A single meal doesn't need every MIND food group. Instead we look across the
// past week: if most recent meals lack a group, suggest it for future meals.

// A meal "lacks" a group when its share of the plate is below this percentage.
const LACKING_BELOW = { fruitsVeg: 15, protein: 10, fibreCarbs: 10 }
const MIN_MEALS     = 3

// How each missing group is phrased in a suggestion.
export const GAP_TIPS = {
  fruitsVeg:  'fruit or vegetables (like leafy greens or berries)',
  protein:    'protein (like fish, chicken, eggs or beans)',
  fibreCarbs: 'whole grains (like oats, brown rice or wholegrain bread)',
}

const GAP_NAMES = {
  fruitsVeg:  'fruit and vegetables',
  protein:    'protein',
  fibreCarbs: 'whole grains',
}

export function lastWeekMeals(logs) {
  const sevenDaysAgo = new Date()
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7)
  return logs.filter((l) => new Date(l.date + 'T12:00:00') >= sevenDaysAgo)
}

/** Group keys missing from at least two-thirds of `meals` (needs 3+ meals). */
export function getConsistentGaps(meals) {
  if (meals.length < MIN_MEALS) return []
  return Object.keys(LACKING_BELOW).filter((key) => {
    const lacking = meals.filter((m) => (m.macros?.[key] ?? 0) < LACKING_BELOW[key]).length
    return lacking >= (meals.length * 2) / 3
  })
}

/** One-sentence suggestion for the given gaps, e.g. after analysing a meal. */
export function gapTip(gaps) {
  return `Your recent meals have been low in ${joinAnd(gaps.map((k) => GAP_NAMES[k]))}. `
    + `Try adding ${joinAnd(gaps.map((k) => GAP_TIPS[k]))} to your next meals.`
}

function joinAnd(list) {
  return list.length <= 1 ? (list[0] ?? '') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`
}
