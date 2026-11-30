// The season this edition of Track Wrapped covers. All data is cut off at the end of it,
// so the 2025 Wrapped keeps showing 2025 even after newer seasons appear in the data.
export const SEASON = 2025

export function isInOrBeforeSeason(date: string | null | undefined) {
  return !!date && new Date(date).getFullYear() <= SEASON
}
