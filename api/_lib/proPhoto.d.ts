export const MODEL: string
export const INSPECT_MODEL: string
export const STYLE_NAMES: string[]
export function promptFor(style: string, discipline?: string, faceless?: boolean): string
export function validPhoto(photo: unknown): boolean
export function inspect(photo: string, apiKey: string): Promise<{ face: 'clear' | 'unclear' | 'hidden'; box: [number, number, number, number] | null }>
export function generate(input: { photo: string; face?: string | null; style: string; discipline?: string }, apiKey: string): Promise<string>
