/** Where the game server is. */
export const server = new URL((import.meta.env?.VITE_SERVER as string | undefined) ?? 'http://localhost:8080');
/** A sleeping server needs about a minute. */
export const WAKING_SECONDS = 100;
