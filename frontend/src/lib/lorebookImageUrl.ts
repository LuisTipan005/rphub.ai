export function lorebookImageUrl(url?: string | null): string | undefined {
  return url?.startsWith('/') ? `${import.meta.env.VITE_API_URL}${url}` : url ?? undefined;
}
