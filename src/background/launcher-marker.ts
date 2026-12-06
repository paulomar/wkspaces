/**
 * The launcher tab URL carries the bound workspace in its fragment: `launcher.html#ws=<id>`.
 * Browsers restore that URL with the window after a restart, which lets OpenWorkspaces rebind
 * restored windows deterministically. Other fragment parameters are preserved.
 */
const PARAM = 'ws';

function fragmentParams(url: string): URLSearchParams {
  const hash = url.includes('#') ? url.slice(url.indexOf('#') + 1) : '';
  return new URLSearchParams(hash);
}

export function readMarker(url: string | undefined): string | null {
  if (!url) return null;
  const value = fragmentParams(url).get(PARAM);
  return value ? value : null;
}

export function withMarker(url: string, workspaceId: string | null): string {
  const base = url.includes('#') ? url.slice(0, url.indexOf('#')) : url;
  const params = fragmentParams(url);
  if (workspaceId) params.set(PARAM, workspaceId);
  else params.delete(PARAM);
  const hash = params.toString();
  return hash ? `${base}#${hash}` : base;
}
