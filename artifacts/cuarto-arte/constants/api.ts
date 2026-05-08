const ENV_DOMAIN = process.env.EXPO_PUBLIC_DOMAIN?.trim();
const FALLBACK_BASE_URL = "https://zestful-laughter-cuartoarte.up.railway.app";

export const API_BASE_URL = ENV_DOMAIN
  ? `https://${ENV_DOMAIN.replace(/^https?:\/\//, "")}`
  : FALLBACK_BASE_URL;

export function apiUrl(path: string) {
  return `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}
