/*
 * The AI photo pack: one photo of the athlete in, one floodlit "pro" shot out, through OpenRouter's
 * Images API (OpenAI's GPT image model). Only the four styles below can be asked for, so the key can't
 * be used to make anything else. Shared by the Vercel function and the local dev server.
 *
 * Faces: before the pack is made, a vision model looks at the photo (`inspect`). When the face is
 * clear, a close-up crop of it goes along as a second reference, so all four shots keep the same
 * face. Keeping the face identical matters more than anything else in a shot: the prompt says so first,
 * and the poses keep the head towards the camera. (A vision model judging "same person?" afterwards was
 * tried and dropped: it passed strangers and failed true likenesses.) The model was picked side by side
 * on real photos: gpt-image-2.6-flare kept faces as well as gpt-image-2 (better than Gemini's image
 * models, which slimmed and sharpened them) in about 7 s a shot instead of 24. When it isn't, every style switches to a version where the face can't be seen: we'd rather
 * show the back of your head than invent a face that isn't yours.
 */

export const MODEL = 'openai/gpt-image-2.6-flare'
/** Looks at the photo before the pack: is the face clear enough to keep, and where is it */
export const INSPECT_MODEL = 'google/gemini-3.5-flash'

/**
 * Each style, as the scene to stage the athlete in: with the face shown, and without. The face versions
 * keep the head turned towards the camera with a calm or determined look, close to how faces are in
 * most photos: a roaring mouth or a bowed head is where a face drifts away from the person's own.
 */
const STYLES = {
  floodlights: {
    face: 'Standing on the track under the stadium floodlights, body turned slightly away, head turned back over the shoulder towards the camera with a calm, confident look, haze in the air, dramatic rim light on the shoulders.',
    faceless: 'Seen from directly behind, standing on the track and looking up at the stadium floodlights so only the back of the head shows, haze in the air, dramatic rim light on the shoulders.',
  },
  victory: {
    face: 'Just crossed the finish line, fists clenched in celebration, looking straight into the camera with a proud, fierce look, mouth closed, sweat on the skin, the crowd and floodlights blurred behind.',
    faceless: 'Seen from behind just after crossing the finish line, arms raised wide in victory towards the roaring crowd and the floodlights, sweat on the shoulders, low camera angle.',
  },
  focus: {
    face: 'Facing the camera, hands on hips, catching their breath after a race, a plain paper race bib with a number pinned to the front, an intense focused look straight into the lens, floodlights flaring in the haze behind.',
    faceless: 'From directly behind, hands on hips catching their breath after a race, head turned away towards the track, a plain paper race bib with a number pinned to the back, floodlights flaring in the haze.',
  },
  reset: {
    face: 'A close portrait from the chest up in a quiet moment before the race, looking just past the camera with a calm, focused expression, lit from the side and behind by a single floodlight, the empty stands dark behind them.',
    faceless: 'A backlit silhouette in a quiet moment before the race, head bowed, lit only from behind by a single blinding floodlight so the face is completely in black shadow, the empty stands dark behind them.',
  },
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

/**
 * `faceless`: the face in the photo isn't clear enough to keep, so it's never shown.
 * Otherwise the second reference is a close-up of the face, and the face must match it.
 */
export function promptFor(style, discipline, faceless = false) {
  const athlete = athleteFor(discipline)
  return [
    faceless
      ? `A photograph of the person in the reference image as an elite ${athlete} in a big athletics stadium at night. Keep their build, skin tone, hair colour and hairstyle. Their face is never visible in this photo: it is turned away from the camera or lost in deep shadow, and no facial features can be seen.`
      : `A real photograph of the exact person in the reference images, as an elite ${athlete} in a big athletics stadium at night. The first reference shows the person; the second is a close-up of the same person's face. Their face is the most important thing in this image and must be identical to the reference, as if it were the same photo of them: the same face shape and proportions, eyes and eye shape, eyebrows, nose, lips, jaw and chin, ears, hairline, skin tone, skin texture, freckles, moles and marks, hair colour and hairstyle, and any facial hair. Keep their real age and their real body build. Do not beautify, idealise, slim, add muscle, sharpen the jaw, de-age or otherwise change them; someone who knows them must recognise them instantly.`,
    STYLES[style][faceless ? 'faceless' : 'face'],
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

const headers = (apiKey) => ({
  Authorization: `Bearer ${apiKey}`,
  'Content-Type': 'application/json',
  'HTTP-Referer': 'https://trackwrapped.com',
  'X-Title': 'TrackWrapped',
})

/**
 * How well the photo shows the athlete's face: { face: 'clear' | 'unclear' | 'hidden', box } with the
 * face's box as [left, top, right, bottom] fractions of the photo, or null. Throws if the check fails.
 */
export async function inspect(photo, apiKey) {
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: headers(apiKey),
    body: JSON.stringify({
      model: INSPECT_MODEL,
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: 'Look at the main person in this photo. Reply with JSON only: {"face": "clear" | "unclear" | "hidden", "box_2d": [ymin, xmin, ymax, xmax]}. "clear" means their face is visible from the front or three-quarter view, in focus, big and well lit enough to recognise them. "unclear" means visible but small, blurred, in shadow, side-on, or partly covered (sunglasses, hands, hair). "hidden" means not visible (seen from behind, turned away, fully covered) or there is no person. "box_2d" is the face (hairline to chin, ear to ear) on a 0-1000 scale, or null when hidden.',
            },
            { type: 'image_url', image_url: { url: photo } },
          ],
        },
      ],
    }),
  })
  const json = await res.json().catch(() => null)
  if (!res.ok) {
    console.error('OpenRouter inspect error', res.status, JSON.stringify(json).slice(0, 500))
    throw Object.assign(new Error('The AI is busy. Try again in a minute.'), { status: 502 })
  }
  let answer = null
  try {
    answer = JSON.parse(String(json?.choices?.[0]?.message?.content ?? '').replace(/^```(json)?|```$/g, ''))
  } catch {
    // Unreadable: treated as no face below
  }
  const face = ['clear', 'unclear', 'hidden'].includes(answer?.face) ? answer.face : 'hidden'
  const b = answer?.box_2d
  const box =
    Array.isArray(b) && b.length === 4 && b.every((v) => Number.isFinite(v)) && b[2] > b[0] && b[3] > b[1]
      ? [b[1] / 1000, b[0] / 1000, b[3] / 1000, b[2] / 1000].map((v) => Math.min(1, Math.max(0, v)))
      : null
  return { face: box ? face : 'hidden', box }
}

/**
 * Generates one shot. With `face` (a close-up of the face, as a data URL) the shot shows the face and
 * keeps it; without, the face stays hidden. Returns a JPEG data URL, or throws with a message that's
 * safe to show.
 */
export async function generate({ photo, face, style, discipline }, apiKey) {
  const res = await fetch('https://openrouter.ai/api/v1/images', {
    method: 'POST',
    headers: headers(apiKey),
    body: JSON.stringify({
      model: MODEL,
      prompt: promptFor(style, discipline, !face),
      input_references: [photo, ...(face ? [face] : [])].map((url) => ({ type: 'image_url', image_url: { url } })),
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
