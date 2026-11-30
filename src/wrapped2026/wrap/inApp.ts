/*
 * Links opened from Instagram, Facebook, TikTok or Snapchat land in the app's own built-in browser.
 * Those block audio that doesn't start from a tap inside the player itself, so the walk-out song
 * can't drop on the gun there. We spot them and offer the real browser instead.
 */

export interface InAppBrowser {
  /** "Instagram", "Facebook"… for the message */
  app: string
  os: 'ios' | 'android' | 'other'
}

const APPS: Array<[RegExp, string]> = [
  [/Instagram/i, 'Instagram'],
  [/FBAN|FBAV|FB_IAB|FBIOS/i, 'Facebook'],
  [/musical_ly|Bytedance|TikTok/i, 'TikTok'],
  [/Snapchat/i, 'Snapchat'],
  [/LinkedInApp/i, 'LinkedIn'],
]

export function inAppBrowser(userAgent = navigator.userAgent): InAppBrowser | null {
  const match = APPS.find(([pattern]) => pattern.test(userAgent))
  if (!match) return null
  const os = /iPhone|iPad|iPod/i.test(userAgent) ? 'ios' : /Android/i.test(userAgent) ? 'android' : 'other'
  return { app: match[1], os }
}

/**
 * A link that leaves the in-app browser for the phone's own: an intent for Chrome on Android,
 * Safari's URL scheme on iOS (honoured by recent iOS versions; the manual route is shown too).
 */
export function openInBrowserUrl(os: InAppBrowser['os'], href = location.href) {
  const url = new URL(href)
  const rest = `${url.host}${url.pathname}${url.search}`
  if (os === 'android') {
    return `intent://${rest}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(href)};end`
  }
  if (os === 'ios') return `x-safari-https://${rest}`
  return null
}
