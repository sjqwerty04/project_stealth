/** Empty base keeps same-origin `/api` for Vite and Vercel. The iOS build sets an absolute origin. */
export function apiBase(): string {
  const raw = (import.meta.env.VITE_API_BASE as string | undefined) || '';
  return raw.replace(/\/$/, '');
}

export function joinApi(base: string, path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${base.replace(/\/$/, '')}${normalized}`;
}

export function apiUrl(path: string): string {
  return joinApi(apiBase(), path);
}
