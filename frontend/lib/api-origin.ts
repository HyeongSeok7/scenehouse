export function apiOrigin(): string {
  const explicitOrigin = process.env.API_ORIGIN;
  if (explicitOrigin) return new URL(explicitOrigin).origin;

  const internalAddress = process.env.API_INTERNAL_HOSTPORT;
  return internalAddress ? `http://${internalAddress}` : 'http://127.0.0.1:8080';
}
