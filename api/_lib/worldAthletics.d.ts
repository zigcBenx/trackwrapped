export function routeRequest(
  pathname: string,
  searchParams?: URLSearchParams
): Promise<{ status: number; body: unknown; cacheControl?: string }>
