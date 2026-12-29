export const TIMEOUT = 20_000
export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
export const problem = (status: number, error: string, more: object = {}) => json({ error, ...more }, status)
