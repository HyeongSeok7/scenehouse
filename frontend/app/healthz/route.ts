import { apiOrigin } from '../../lib/api-origin';

export async function GET() {
  const available = await fetch(`${apiOrigin()}/actuator/health`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(2000),
  }).then((response) => response.ok, () => false);

  return Response.json({ status: available ? 'ok' : 'unavailable' }, {
    status: available ? 200 : 503,
    headers: { 'Cache-Control': 'no-store' },
  });
}
