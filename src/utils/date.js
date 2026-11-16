// Local calendar date as `YYYY-MM-DD`. Logs are keyed by the user's own day —
// toISOString() would give the UTC day, which is yesterday for a New Zealand
// morning.
export function localDateKey(d = new Date()) {
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
