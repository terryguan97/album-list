/**
 * Spotify Web API client for the control panel, using the PKCE login flow.
 * PKCE needs only the public Client ID, never the client secret, so it is safe
 * to run entirely in the browser. Tokens are kept in this browser's localStorage
 * and refreshed automatically.
 *
 * Setup: in the Spotify developer dashboard, add both redirect URIs to your app:
 *   https://<your-github-username>.github.io/album-list/cp
 *   http://127.0.0.1:5173/album-list/cp      (Spotify rejects "localhost")
 */

const CLIENT_ID = import.meta.env.VITE_SPOTIFY_CLIENT_ID;
const TOKEN_KEY = "cp:spotify-token";
const VERIFIER_KEY = "cp:spotify-verifier";
const STATE_KEY = "cp:spotify-state";

export const isSpotifyConfigured = Boolean(CLIENT_ID);
export const redirectUri = () => `${window.location.origin}${import.meta.env.BASE_URL}cp`;

export class SpotifyAuthError extends Error {}

// ─── PKCE helpers ─────────────────────────────────────────────────────────────

function randomString(length) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

async function challengeFor(verifier) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return btoa(String.fromCharCode(...new Uint8Array(hash)))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// ─── Token storage ────────────────────────────────────────────────────────────

const loadToken = () => {
  try { return JSON.parse(localStorage.getItem(TOKEN_KEY)); } catch { return null; }
};

function saveToken(json, previous = null) {
  const token = {
    access: json.access_token,
    refresh: json.refresh_token ?? previous?.refresh ?? null,
    expiresAt: Date.now() + json.expires_in * 1000,
  };
  localStorage.setItem(TOKEN_KEY, JSON.stringify(token));
  return token;
}

export const isSpotifyConnected = () => Boolean(loadToken());
export const disconnectSpotify = () => localStorage.removeItem(TOKEN_KEY);

async function tokenRequest(params) {
  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: CLIENT_ID, ...params }),
  });
  if (!res.ok) throw new SpotifyAuthError(`Spotify login failed (${res.status})`);
  return res.json();
}

// ─── Login flow ───────────────────────────────────────────────────────────────

/** Redirects to Spotify's login page. */
export async function connectSpotify() {
  const verifier = randomString(64);
  const state = randomString(16);
  sessionStorage.setItem(VERIFIER_KEY, verifier);
  sessionStorage.setItem(STATE_KEY, state);
  const params = new URLSearchParams({
    response_type: "code",
    client_id: CLIENT_ID,
    redirect_uri: redirectUri(),
    code_challenge_method: "S256",
    code_challenge: await challengeFor(verifier),
    state,
  });
  window.location.assign(`https://accounts.spotify.com/authorize?${params}`);
}

/**
 * Call on page load. If the URL carries Spotify's ?code=… response, swaps it for
 * tokens and cleans the URL. Returns true if a login was completed.
 */
export async function completeSpotifyLogin() {
  const params = new URLSearchParams(window.location.search);
  const code = params.get("code");
  const error = params.get("error");
  if (!code && !error) return false;

  const expectedState = sessionStorage.getItem(STATE_KEY);
  const verifier = sessionStorage.getItem(VERIFIER_KEY);
  sessionStorage.removeItem(STATE_KEY);
  sessionStorage.removeItem(VERIFIER_KEY);
  window.history.replaceState(null, "", window.location.pathname);

  if (error) throw new SpotifyAuthError(`Spotify login cancelled (${error})`);
  if (!verifier || params.get("state") !== expectedState) {
    throw new SpotifyAuthError("Spotify login could not be verified. Try connecting again.");
  }
  saveToken(await tokenRequest({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri(),
    code_verifier: verifier,
  }));
  return true;
}

async function accessToken() {
  const token = loadToken();
  if (!token) throw new SpotifyAuthError("Spotify is not connected");
  if (Date.now() < token.expiresAt - 60_000) return token.access;
  if (!token.refresh) { disconnectSpotify(); throw new SpotifyAuthError("Spotify session expired"); }
  try {
    const json = await tokenRequest({ grant_type: "refresh_token", refresh_token: token.refresh });
    return saveToken(json, token).access;
  } catch {
    disconnectSpotify();
    throw new SpotifyAuthError("Spotify session expired. Connect again.");
  }
}

async function api(path) {
  const res = await fetch(`https://api.spotify.com/v1${path}`, {
    headers: { Authorization: `Bearer ${await accessToken()}` },
  });
  if (res.status === 401) { disconnectSpotify(); throw new SpotifyAuthError("Spotify session expired. Connect again."); }
  if (res.status === 429) throw new Error("Spotify rate limit hit. Wait a moment and retry.");
  if (!res.ok) throw new Error(`Spotify error ${res.status}`);
  return res.json();
}

// ─── Albums ───────────────────────────────────────────────────────────────────

/** Accepts an open.spotify.com album link (any locale) or a spotify:album: URI. */
export function parseSpotifyAlbumId(input) {
  const m = input.trim().match(/(?:open\.spotify\.com\/(?:intl-[\w-]+\/)?album\/|spotify:album:)([A-Za-z0-9]{22})/);
  return m?.[1] ?? null;
}

/** Converts a Spotify album object into a pre-filled album draft. */
function toDraft(a) {
  // ~300px images match the size of the existing covers
  const image = a.images?.find((img) => img.width === 300) ?? a.images?.[0];
  return {
    spotifyId: a.id,
    title: a.name,
    artist: a.artists.map((x) => x.name).join(", "),
    year: Number.parseInt(a.release_date?.slice(0, 4), 10) || null,
    cover: image?.url ?? null,
    spotifyUrl: a.external_urls?.spotify ?? null,
    albumType: a.album_type,
  };
}

/**
 * Searches full albums only. Spotify's "album" search also returns singles, EPs
 * and compilations and can't be narrowed server-side, so two pages are fetched
 * and filtered here to still show a useful number of results.
 */
export async function searchAlbums(query) {
  const page = (offset) =>
    api(`/search?${new URLSearchParams({ q: query, type: "album", limit: "10", offset: String(offset) })}`);
  const pages = await Promise.all([page(0), page(10)]);
  const seen = new Set();
  return pages
    .flatMap((json) => json.albums?.items ?? [])
    .filter((a) => a && a.album_type === "album" && !seen.has(a.id) && seen.add(a.id))
    .slice(0, 10)
    .map(toDraft);
}

export async function getAlbum(id) {
  return toDraft(await api(`/albums/${id}`));
}
