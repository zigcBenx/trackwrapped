// Client for the World Athletics GraphQL backend (the one worldathletics.org itself uses).
// Response shapes and mapping are ported from https://github.com/nimarion/worldathletics (MIT),
// which this app used to call via the hosted worldathletics.nimarion.de service.
import { DISCIPLINE_CODES, COUNTRY_CODES } from './worldAthleticsData.js'

// Defaults scraped from worldathletics.org; refreshed automatically if they stop working
let endpoint = process.env.WA_GRAPHQL_ENDPOINT || 'https://graphql-prod-4897.edge.aws.worldathletics.org/graphql'
let apiKey = process.env.WA_GRAPHQL_API_KEY || 'da2-rg637liqmjat5azoaaxfbpd7iq'
let lastCredentialRefresh = 0

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE

// ---------------------------------------------------------------------------
// GraphQL transport
// ---------------------------------------------------------------------------

async function graphqlRequest(query, variables) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': apiKey,
      'x-graphql-client-name': 'worldathletics'
    },
    body: JSON.stringify({ query, variables })
  })

  const text = await response.text()
  let json = null
  try {
    json = JSON.parse(text)
  } catch {
    // Wrong/expired keys return a CloudFront HTML error page
  }

  const unauthorized =
    !json ||
    response.status === 401 ||
    response.status === 403 ||
    json.errors?.some((e) => /unauthori[sz]ed|api key/i.test(`${e.errorType} ${e.message}`))

  return { ok: response.ok && !!json && !unauthorized, unauthorized, status: response.status, json }
}

// Finds the current endpoint and API key in the worldathletics.org JS bundle
async function refreshCredentials() {
  if (Date.now() - lastCredentialRefresh < 5 * MINUTE) return false
  lastCredentialRefresh = Date.now()

  const headers = { 'user-agent': 'Mozilla/5.0 (compatible; TrackWrapped)' }
  const html = await (await fetch('https://worldathletics.org/athletes', { headers })).text()
  const chunks = [...new Set(html.match(/\/_next\/static\/[^"]+\.js/g) || [])]

  for (const chunk of chunks) {
    const js = await (await fetch(`https://worldathletics.org${chunk}`, { headers })).text()
    const match = js.match(/graphql:\{endpoint:"([^"]+)"[^}]*?apiKey:"(da2-[a-z0-9]+)"/)
    if (match) {
      endpoint = match[1]
      apiKey = match[2]
      console.log(`[worldAthletics] Refreshed credentials, endpoint ${endpoint}`)
      return true
    }
  }

  console.error('[worldAthletics] Could not find GraphQL credentials on worldathletics.org')
  return false
}

async function query(queryString, variables = {}) {
  let result = await graphqlRequest(queryString, variables)
  if (result.unauthorized && (await refreshCredentials())) {
    result = await graphqlRequest(queryString, variables)
  }
  if (!result.ok) {
    const detail = result.json?.errors?.map((e) => e.message).join('; ') || `status ${result.status}`
    throw new Error(`World Athletics request failed: ${detail}`)
  }
  if (result.json.errors?.length) {
    console.warn('[worldAthletics] Partial errors:', result.json.errors.map((e) => e.message).join('; '))
  }
  return result.json.data
}

// Small in-memory cache, shared across requests while a serverless instance is warm
const cache = new Map()

async function cached(key, ttl, fn) {
  const hit = cache.get(key)
  if (hit && hit.expires > Date.now()) return hit.value
  const value = await fn()
  cache.set(key, { value, expires: Date.now() + ttl })
  if (cache.size > 2000) cache.delete(cache.keys().next().value)
  return value
}

// ---------------------------------------------------------------------------
// Value conversion (ported from nimarion/worldathletics)
// ---------------------------------------------------------------------------

const TECHNICAL_CODE_PREFIXES = /^(HJ|PV|LJ|TJ|SP|DT|HT|JT|WT|PEN|HEP|OCT|DEC|HOUR)/
const NON_TECHNICAL_CODE_PREFIXES = /^(MILE|HMAR|MAR|MEAD|EKID|DISMEAD|MIXREL|SHUTHUR|XSE|XJ|XC|XS|RR)/

function cleanupDiscipline(discipline) {
  return discipline
    .replace("Women's ", '')
    .replace("Men's ", '')
    .replace('Mixed ', '')
    .replace(' sh', '')
    .replace('Short Track', '')
    .trim()
}

function mapDisciplineToCode(discipline) {
  const cleaned = cleanupDiscipline(discipline)
  return DISCIPLINE_CODES[cleaned] || cleaned
}

function isTechnical(disciplineCode, performance) {
  if (TECHNICAL_CODE_PREFIXES.test(disciplineCode)) return true
  if (NON_TECHNICAL_CODE_PREFIXES.test(disciplineCode) || /\d/.test(disciplineCode)) return false
  return !performance.includes(':')
}

// Track events in milliseconds, field events in centimeters, combined events in points
function performanceToFloat(performance, technical) {
  // "8,730" points: the comma groups thousands; otherwise it's a decimal comma
  const normalized = /^\d{1,2},\d{3}$/.test(performance.trim()) ? performance.trim().replace(',', '') : performance.trim().replace(',', '.')
  if (normalized === '') return null

  if (technical) {
    // Points are whole numbers ("8730"); a mark with a decimal point is metres, even a round one
    // ("5.00" is 500 cm, not 5)
    if (/^\d+$/.test(normalized)) return Number(normalized)
    const value = parseFloat(normalized)
    return isNaN(value) ? 0 : Math.round(value * 100)
  }

  const parts = normalized.split(':').map(Number)
  if (parts.some(isNaN)) return 0
  const seconds = parts.reduce((total, part) => total * 60 + part, 0)
  return Math.round(seconds * 1000)
}

function cleanupMark(mark) {
  return (mark || '').replace(/[^0-9:.]/g, '')
}

function cleanupCompetitionName(name) {
  return name.replace(' (i)', '').split(',')[0]
}

function formatLastname(lastname) {
  const capitalize = (s) => {
    if (!s) return s
    if (s.length > 1 && s === s[0].repeat(s.length)) return s
    if (s.includes("'")) return s.split("'").map(capitalize).join("'")
    return s[0].toUpperCase() + s.slice(1).toLowerCase()
  }
  return lastname
    .trim()
    .split(' ')
    .filter((s) => s.length > 0)
    .map((part) => part.split('-').map(capitalize).join('-'))
    .join(' ')
}

// "Žiga BENKO" -> { firstname: "Žiga", lastname: "Benko" }
function extractName(name) {
  const match = name.match(/^(.*?)\s+([A-Z\s\W]+)$/)
  if (match) return { firstname: match[1].trim(), lastname: formatLastname(match[2].trim()) }
  const trimmed = name.trim()
  const lastSpace = trimmed.lastIndexOf(' ')
  if (lastSpace !== -1) {
    return { firstname: trimmed.slice(0, lastSpace).trim(), lastname: formatLastname(trimmed.slice(lastSpace + 1)) }
  }
  return { firstname: '', lastname: formatLastname(trimmed) }
}

function formatSex(input) {
  switch ((input || '').trim().toLowerCase()) {
    case 'men': case 'male': case 'man': case 'm':
      return 'M'
    case 'women': case 'female': case 'woman': case 'w':
      return 'W'
    case 'x': case 'mixed':
      return 'X'
  }
  return null
}

// "07 FEB 2026", "2026-07-10" or "1998" -> ISO string at UTC midnight
function parseDate(value) {
  if (!value) return null
  const date = new Date(`${value.trim()} UTC`)
  if (isNaN(date.getTime())) {
    const fallback = new Date(value)
    return isNaN(fallback.getTime()) ? null : fallback.toISOString()
  }
  return date.toISOString()
}

function parseWind(value) {
  if (value === null || value === undefined || value === '') return null
  const wind = Number(value)
  return isNaN(wind) ? null : wind
}

// "1." -> 1, "OC" (out of competition) / "DNF" -> -1
function parsePlace(value) {
  const place = Number(String(value ?? '').replace(/\.$/, ''))
  return value === null || value === '' || isNaN(place) ? -1 : place
}

// "Stadion Ob jezeru, Velenje (SLO) (i)" -> { stadium, city, country, indoor }
function parseVenue(venue) {
  venue = (venue || '').trim()
  const indoor = venue.endsWith('(i)')
  if (indoor) venue = venue.replace('(i)', '').trim()

  const parseCountryAndCity = (text) => {
    const match = text.match(/^(.+?)\s*\(([^)]+)\)\s*$/)
    if (!match) return [text.trim(), '']
    return [match[1].replace(/, [A-Z]+$/, '').trim(), match[2].trim()]
  }

  const parts = venue.split(', ')
  if (parts.length === 1) {
    const [city, country] = parseCountryAndCity(parts[0])
    return { country, city, indoor }
  }
  const stadium = parts[0]
  const [city, country] = parseCountryAndCity(parts.slice(1).join(', '))
  // "Columbia, MO (USA)" - the second part is a US state, not a city
  if (city === city.toUpperCase()) return { city: stadium, country, indoor }
  return { stadium, city, country, indoor }
}

// "slovenia/ziga-benko-14759529" -> { id: 14759529, country: "SLO" }
function parseUrlSlug(slug) {
  const match = slug?.match(/^([^/]+)\/.*-(\d+)$/)
  if (!match) return null
  const normalizedCountry = match[1]
    .toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ß/g, 's')
    .replace(/[^a-z]/g, '')
  return { id: Number(match[2]), country: COUNTRY_CODES[normalizedCountry] || normalizedCountry }
}

function toPerformanceFields({ discipline, mark, disciplineCode = mapDisciplineToCode(discipline) }) {
  const technical = isTechnical(disciplineCode, mark)
  return {
    discipline,
    disciplineCode,
    mark,
    isTechnical: technical,
    performanceValue: performanceToFloat(mark, technical)
  }
}

function toPerformance(result) {
  const discipline = cleanupDiscipline(result.discipline)
  const mark = cleanupMark(result.mark)
  return {
    // World Athletics' own disciplineCode is often null, so derive it from the name
    ...toPerformanceFields({ discipline, mark }),
    date: parseDate(result.date),
    location: parseVenue(result.venue),
    legal: !result.notLegal,
    resultScore: result.resultScore ?? 0,
    wind: parseWind(result.wind),
    competition: result.competition ? cleanupCompetitionName(result.competition) : null,
    category: result.category ?? null,
    race: result.race ?? null,
    place: result.place !== undefined ? parsePlace(result.place) : null,
    records: result.records ?? [],
    competitionId: result.competitionId ? Number(result.competitionId) : null,
    eventId: result.eventId ? Number(result.eventId) : null
  }
}

function levenshteinDistance(s, t) {
  if (!s.length) return t.length
  if (!t.length) return s.length
  const arr = []
  for (let i = 0; i <= t.length; i++) {
    arr[i] = [i]
    for (let j = 1; j <= s.length; j++) {
      arr[i][j] =
        i === 0
          ? j
          : Math.min(arr[i - 1][j] + 1, arr[i][j - 1] + 1, arr[i - 1][j - 1] + (s[j - 1] === t[i - 1] ? 0 : 1))
    }
  }
  return arr[t.length][s.length]
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

const ATHLETE_SEARCH_QUERY = `
  query searchCompetitors($name: String) {
    searchCompetitors(query: $name) {
      aaAthleteId familyName givenName birthDate gender country
    }
  }
`

const PERFORMANCE_FIELDS = `discipline disciplineCode date mark venue notLegal resultScore wind records eventId competitionId`

const ATHLETE_QUERY = `
  query getSingleCompetitor($id: Int) {
    getSingleCompetitor(id: $id) {
      basicData { familyName givenName birthDate countryCode sexNameUrlSlug }
      athleteRepresentative { _id }
      seasonsBests { activeSeasons results { ${PERFORMANCE_FIELDS} } }
      personalBests { results { ${PERFORMANCE_FIELDS} } }
      worldRankings { current { eventGroup place } best { eventGroup place } }
      honours {
        categoryName
        results { place disciplineCode discipline competition venue mark date eventId competitionId }
      }
    }
  }
`

const RESULTS_QUERY = `
  query getSingleCompetitorResultsDiscipline($id: Int, $year: Int) {
    getSingleCompetitorResultsDiscipline(id: $id, resultsByYearOrderBy: "discipline", resultsByYear: $year) {
      resultsByEvent {
        discipline
        results {
          mark competition date country notLegal venue wind resultScore race place category eventId competitionId
        }
      }
    }
  }
`

const COMPETITION_RESULTS_QUERY = `
  query getCalendarCompetitionResults($competitionId: Int, $day: Int, $eventId: Int) {
    getCalendarCompetitionResults(competitionId: $competitionId, day: $day, eventId: $eventId) {
      competition { name venue }
      parameters { day }
      eventTitles {
        rankingCategory
        eventTitle
        events {
          event eventId gender perResultWind withWind
          races {
            date day race raceId raceNumber wind
            results {
              competitor {
                name urlSlug birthDate
                teamMembers { id name urlSlug }
              }
              mark nationality place records wind
            }
          }
        }
      }
      options {
        days { date day }
        events { gender id name combined }
      }
    }
  }
`

// ---------------------------------------------------------------------------
// Public API (same shapes as worldathletics.nimarion.de)
// ---------------------------------------------------------------------------

export async function searchAthletes(name) {
  return cached(`search:${name.toLowerCase()}`, HOUR, async () => {
    const data = await query(ATHLETE_SEARCH_QUERY, { name })
    const normalizedQuery = name.toLowerCase().trim()
    return (data.searchCompetitors || [])
      .filter((item) => item.aaAthleteId)
      .map((item) => {
        const lastname = formatLastname(item.familyName || '')
        return {
          id: Number(item.aaAthleteId),
          country: item.country,
          firstname: item.givenName,
          lastname,
          birthdate: parseDate(item.birthDate),
          birthdateOnlyYear: /^\d{4}$/.test((item.birthDate || '').trim()),
          levenshteinDistance: levenshteinDistance(
            normalizedQuery,
            `${item.givenName} ${item.familyName}`.toLowerCase().trim()
          ),
          sex: formatSex(item.gender)
        }
      })
      .sort((a, b) => a.levenshteinDistance - b.levenshteinDistance)
  })
}

export async function getAthlete(id) {
  return cached(`athlete:${id}`, 15 * MINUTE, async () => {
    const data = await query(ATHLETE_QUERY, { id })
    const competitor = data.getSingleCompetitor
    if (!competitor?.basicData) return null

    const { basicData, worldRankings, seasonsBests, personalBests, honours, athleteRepresentative } = competitor
    const bestRankings = worldRankings?.best || []
    const rankingSex =
      bestRankings.length > 0 ? (bestRankings[0].eventGroup.toLowerCase().includes('women') ? 'W' : 'M') : null

    // Season bests older than 12 months are not relevant anymore
    const yearAgo = Date.now() - 12 * 30 * 24 * HOUR
    const seasonbests = (seasonsBests?.results || [])
      .map(toPerformance)
      .filter((result) => result.date && new Date(result.date).getTime() > yearAgo)

    return {
      id,
      firstname: basicData.givenName,
      lastname: formatLastname(basicData.familyName || ''),
      birthdate: parseDate(basicData.birthDate),
      birthdateOnlyYear: /^\d{4}$/.test((basicData.birthDate || '').trim()),
      country: basicData.countryCode,
      sex: formatSex(basicData.sexNameUrlSlug) || rankingSex,
      athleteRepresentativeId: athleteRepresentative?._id ?? null,
      activeSeasons: (seasonsBests?.activeSeasons || []).map(Number),
      currentWorldRankings: (worldRankings?.current || []).map(({ eventGroup, place }) => ({
        eventGroup,
        place: parsePlace(place)
      })),
      seasonsbests: seasonbests,
      personalbests: (personalBests?.results || []).map(toPerformance),
      honours: (honours || []).map((honour) => ({
        category: honour.categoryName,
        results: (honour.results || []).map((result) => ({
          ...toPerformanceFields({ discipline: cleanupDiscipline(result.discipline), mark: cleanupMark(result.mark) }),
          date: parseDate(result.date),
          location: parseVenue(result.venue),
          competition: cleanupCompetitionName(result.competition || ''),
          place: parsePlace(result.place),
          competitionId: Number(result.competitionId),
          eventId: Number(result.eventId)
        }))
      }))
    }
  })
}

// Without a year World Athletics returns the athlete's most recent season
export async function getAthleteResults(id, year) {
  const pastSeason = year && year < new Date().getFullYear()
  return cached(`results:${id}:${year ?? 'latest'}`, pastSeason ? 24 * HOUR : 15 * MINUTE, async () => {
    const data = await query(RESULTS_QUERY, { id, year })
    const resultsByEvent = data.getSingleCompetitorResultsDiscipline?.resultsByEvent
    if (!resultsByEvent) return null

    return resultsByEvent
      .flatMap((event) =>
        (event.results || []).map((result) =>
          toPerformance({ ...result, discipline: event.discipline, category: result.category ?? 'F', records: [] })
        )
      )
      .filter((result) => result.place > 0)
  })
}

export async function getCompetitionResults(competitionId, { eventId, day } = {}) {
  return cached(`competition:${competitionId}:${eventId ?? 'all'}:${day ?? 'all'}`, HOUR, async () => {
    const data = await query(COMPETITION_RESULTS_QUERY, { competitionId, eventId, day })
    const response = data.getCalendarCompetitionResults
    if (!response) return null

    const venue = parseVenue(response.competition?.venue)
    const days = (response.options?.days || []).map((d) => ({ date: parseDate(d.date), day: d.day }))
    const competitionDay = response.parameters?.day || null
    const competitionDate = days.find((d) => d.day === competitionDay)?.date || null

    const events = (response.eventTitles || []).flatMap((eventTitle) =>
      (eventTitle.events || []).map((event) => {
        const discipline = cleanupDiscipline(event.event)
        const disciplineCode = mapDisciplineToCode(event.event)
        const sex = formatSex(event.gender)
        const technical = isTechnical(disciplineCode, cleanupMark(event.races?.[0]?.results?.[0]?.mark))

        return {
          eventName: eventTitle.eventTitle,
          category: eventTitle.rankingCategory,
          eventId: Number(event.eventId),
          sex,
          disciplineCode,
          discipline,
          isTechnical: technical,
          races: (event.races || []).map((race) => {
            const date = parseDate(race.date) || competitionDate
            return {
              date,
              day: race.day || competitionDay,
              race: race.race,
              raceId: race.raceId,
              raceNumber: race.raceNumber,
              results: (race.results || []).map((result) => {
                const competitor = result.competitor || {}
                const slug = parseUrlSlug(competitor.urlSlug)
                const athleteSex = sex !== 'X' ? sex : null
                let athletes = []
                if (competitor.teamMembers) {
                  athletes = competitor.teamMembers.map((member) => {
                    const memberSlug = parseUrlSlug(member.urlSlug)
                    return {
                      id: member.id,
                      ...extractName(member.name || ''),
                      birthdate: null,
                      birthdateOnlyYear: false,
                      country: memberSlug?.country ?? null,
                      sex: athleteSex
                    }
                  })
                } else if (slug) {
                  athletes = [
                    {
                      id: slug.id,
                      ...extractName(competitor.name || ''),
                      birthdate: parseDate(competitor.birthDate),
                      birthdateOnlyYear: /^\d{4}$/.test((competitor.birthDate || '').trim()),
                      country: result.nationality || slug.country,
                      sex: athleteSex
                    }
                  ]
                }

                const mark = cleanupMark(result.mark)
                return {
                  location: venue,
                  disciplineCode,
                  discipline,
                  date,
                  isTechnical: technical,
                  place: parsePlace(result.place),
                  mark,
                  wind: parseWind(event.perResultWind ? result.wind : race.wind),
                  performanceValue: performanceToFloat(mark, technical),
                  country: result.nationality,
                  athletes
                }
              })
            }
          })
        }
      })
    )

    return {
      events,
      options: {
        days,
        events: (response.options?.events || []).map((event) => ({
          id: event.id,
          name: event.name,
          disciplineCode: mapDisciplineToCode(event.name),
          combined: event.combined ?? false,
          discipline: cleanupDiscipline(event.name),
          sex: formatSex(event.gender)
        }))
      }
    }
  })
}

// ---------------------------------------------------------------------------
// Routing, shared by the Vercel functions, the Vite dev server and the scripts
// ---------------------------------------------------------------------------

const SHORT_CACHE = 's-maxage=900, stale-while-revalidate=86400'
const LONG_CACHE = 's-maxage=86400, stale-while-revalidate=604800'

// Maps an old worldathletics.nimarion.de path (e.g. "/athletes/123/results") to data
export async function routeRequest(pathname, searchParams = new URLSearchParams()) {
  const path = pathname.replace(/^\/api/, '').replace(/\/$/, '')
  const intParam = (name) => (searchParams.get(name) ? Number(searchParams.get(name)) : undefined)
  let match

  try {
    if (path === '/athletes/search') {
      const name = searchParams.get('name')?.trim()
      if (!name) return { status: 400, body: { error: 'name is required' } }
      return { status: 200, body: await searchAthletes(name), cacheControl: 's-maxage=3600, stale-while-revalidate=86400' }
    }

    if ((match = path.match(/^\/athletes\/(\d+)$/))) {
      const athlete = await getAthlete(Number(match[1]))
      if (!athlete) return { status: 404, body: { error: 'Athlete not found' } }
      return { status: 200, body: athlete, cacheControl: SHORT_CACHE }
    }

    if ((match = path.match(/^\/athletes\/(\d+)\/results$/))) {
      const year = intParam('year')
      const results = await getAthleteResults(Number(match[1]), year)
      if (!results) return { status: 404, body: { error: 'Results not found' } }
      const pastSeason = year && year < new Date().getFullYear()
      return { status: 200, body: results, cacheControl: pastSeason ? LONG_CACHE : SHORT_CACHE }
    }

    if ((match = path.match(/^\/athletes\/(\d+)\/wrap$/))) {
      // Loaded lazily: wrap.js builds on this module's functions
      const { getWrap } = await import('./wrap.js')
      const wrap = await getWrap(Number(match[1]), intParam('year') ?? new Date().getFullYear())
      if (!wrap) return { status: 404, body: { error: 'No running results this season' } }
      return { status: 200, body: wrap, cacheControl: SHORT_CACHE }
    }

    if ((match = path.match(/^\/competitions\/(\d+)\/results$/))) {
      const results = await getCompetitionResults(Number(match[1]), { eventId: intParam('eventId'), day: intParam('day') })
      if (!results) return { status: 404, body: { error: 'Competition not found' } }
      return { status: 200, body: results, cacheControl: 's-maxage=3600, stale-while-revalidate=604800' }
    }

    return { status: 404, body: { error: 'Not found' } }
  } catch (error) {
    console.error(`[worldAthletics] ${pathname}:`, error)
    return { status: 502, body: { error: 'Failed to fetch data from World Athletics' } }
  }
}

// Vercel function handler
export async function handleVercelRequest(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`)
  const { status, body, cacheControl } = await routeRequest(url.pathname, url.searchParams)
  if (cacheControl) res.setHeader('Cache-Control', cacheControl)
  res.status(status).json(body)
}

// fetch()-like helper for node scripts: waFetch('/athletes/123')
export async function waFetch(path) {
  const url = new URL(path, 'http://localhost')
  const { status, body } = await routeRequest(url.pathname, url.searchParams)
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}
