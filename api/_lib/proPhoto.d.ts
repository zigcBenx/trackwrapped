export const MODEL: string
export const STYLE_NAMES: string[]
export function promptFor(style: string, discipline?: string): string
export function validPhoto(photo: unknown): boolean
export function generate(input: { photo: string; style: string; discipline?: string }, apiKey: string): Promise<string>
