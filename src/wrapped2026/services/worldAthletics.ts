// Client for the World Athletics data layer in /api (see api/_lib/worldAthletics.js)

export interface Location {
  stadium?: string
  city?: string
  country: string
  indoor: boolean
}

export interface AthleteSearchResult {
  id: number
  firstname: string
  lastname: string
  country: string
  birthdate: string | null
  sex: 'M' | 'W' | null
}

export interface Performance {
  date: string
  discipline: string
  disciplineCode: string
  mark: string
  performanceValue: number | null
  isTechnical: boolean
  location: Location
  legal: boolean
  resultScore: number
  wind: number | null
  competition: string | null
  category: string | null
  race: string | null
  place: number | null
  records: string[]
  competitionId: number | null
  eventId: number | null
}

export interface Athlete {
  id: number
  firstname: string
  lastname: string
  birthdate: string | null
  country: string
  sex: 'M' | 'W' | null
  activeSeasons: number[]
  currentWorldRankings: Array<{ eventGroup: string; place: number }>
  seasonsbests: Performance[]
  personalbests: Performance[]
  honours: Array<{ category: string; results: Partial<Performance>[] }>
}

export interface CompetitionAthlete {
  id: number
  firstname: string
  lastname: string
  country: string | null
}

export interface CompetitionResults {
  events: Array<{
    eventId: number
    discipline: string
    disciplineCode: string
    sex: 'M' | 'W' | 'X' | null
    races: Array<{
      date: string | null
      race: string
      results: Array<{
        place: number
        mark: string
        wind: number | null
        performanceValue: number | null
        country: string
        athletes: CompetitionAthlete[]
      }>
    }>
  }>
}

async function get<T>(path: string): Promise<T> {
  const response = await fetch(`/api${path}`)
  if (!response.ok) {
    throw new Error(`Request to ${path} failed with status ${response.status}`)
  }
  return response.json()
}

export function searchAthletes(name: string) {
  return get<AthleteSearchResult[]>(`/athletes/search?name=${encodeURIComponent(name)}`)
}

export function getAthlete(id: number) {
  return get<Athlete>(`/athletes/${id}`)
}

export function getAthleteResults(id: number, year: number) {
  return get<Performance[]>(`/athletes/${id}/results?year=${year}`)
}

export function getCompetitionResults(competitionId: number, eventId: number) {
  return get<CompetitionResults>(`/competitions/${competitionId}/results?eventId=${eventId}`)
}
