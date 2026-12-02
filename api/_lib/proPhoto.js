/*
 * The AI photo pack: one photo of the athlete in, one floodlit "pro" shot out, through OpenRouter's
 * Images API (OpenAI's GPT image model). Only the four styles below can be asked for, so the key can't
 * be used to make anything else. Shared by the Vercel function and the local dev server.
 */

export const MODEL = 'openai/gpt-image-2'

/** Each style, as the scene to stage the athlete in */
const STYLES = {
  floodlights:
    'Seen from behind and slightly to the side, standing on the track and looking up at the stadium floodlights, haze in the air, dramatic rim light on the shoulders.',
  victory:
    'Just crossed the finish line and roaring in victory, arms spread wide, head tilted back, low camera angle, sweat on the skin, crowd and floodlights blurred behind.',
  focus:
    'From behind in three-quarter view, hands on hips catching their breath after a race, a plain paper race bib with a number pinned to the back, floodlights flaring in the haze.',
  reset:
    'Head bowed and eyes down in a quiet moment before the race, shoulders lit from behind by a single floodlight, the empty stands dark behind them.',
}

export const STYLE_NAMES = Object.keys(STYLES)

/** The athlete's event, as the kind of athlete to show */
function athleteFor(discipline) {
  const name = String(discipline ?? '').toLowerCase()
  if (name.includes('vault')) return 'pole vaulter'
  if (name.includes('jump')) return 'jumper'
  if (/throw|shot|discus|javelin|hammer/.test(name)) return 'thrower'
  if (/hurdle|mh\b/.test(name)) return 'hurdler'
  const metres = Number.parseInt(name, 10)
  return metres >= 800 ? 'middle-distance runner' : 'sprinter'
}

export function promptFor(style, discipline) {
  return [
    `A photograph of the person in the reference image, keeping exactly their face, hair, skin tone and build, as an elite ${athleteFor(discipline)} in a big athletics stadium at night.`,
    STYLES[style],
    'They wear a plain black athletics singlet with no logos.',
    'Cinematic sports photography on a full-frame camera, deep shadows, a dark moody colour grade with a faint green tint, photorealistic.',
    'Vertical portrait composition with dark empty space at the top of the frame.',
    'No text, no logos, no watermarks.',
  ].join(' ')
}

/** A data URL of a JPEG, PNG or WebP photo, no bigger than about 3 MB */
export function validPhoto(photo) {
  return typeof photo === 'string' && photo.length < 4_000_000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(photo)
}

/** Generates one shot. Returns a JPEG data URL, or throws with a message that's safe to show. */
export async function generate({ photo, style, discipline }, apiKey) {
  const res = await fetch('https://openrouter.ai/api/v1/images', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'https://trackwrapped.com',
      'X-Title': 'TrackWrapped',
    },
    body: JSON.stringify({
      model: MODEL,
      prompt: promptFor(style, discipline),
      input_references: [{ type: 'image_url', image_url: { url: photo } }],
      aspect_ratio: '9:16',
      quality: 'medium',
      output_format: 'jpeg',
      output_compression: 85,
      n: 1,
    }),
  })
  const json = await res.json().catch(() => null)
  if (!res.ok) {
    console.error('OpenRouter image error', res.status, JSON.stringify(json).slice(0, 500))
    // Their moderation turning a photo down reads differently from an outage
    const message = String(json?.error?.message ?? '')
    if (/moderat|safety|policy/i.test(message)) throw Object.assign(new Error('That photo couldn’t be used. Try a different one.'), { status: 422 })
    throw Object.assign(new Error('The AI is busy. Try again in a minute.'), { status: 502 })
  }
  const image = json?.data?.[0]
  if (!image?.b64_json) throw Object.assign(new Error('No photo came back. Try again.'), { status: 502 })
  return `data:${image.media_type ?? 'image/jpeg'};base64,${image.b64_json}`
}
