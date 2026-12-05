// Carry the current session and colour mode across the product rename.
for (const [storage, keys] of [
  [sessionStorage, ['token', 'key']],
  [localStorage, ['theme']],
] as const) {
  for (const key of keys) {
    const oldKey = 'directride.' + key;
    const value = storage.getItem(oldKey);
    if (value !== null) {
      if (storage.getItem('justride.' + key) === null) storage.setItem('justride.' + key, value);
      storage.removeItem(oldKey);
    }
  }
}
export type Item = Record<string, any>;
export type Place = { id: string; name: string; coord: [number, number]; area: string };
export const money = (p: number) =>
  new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(p / 100);
export const mi = (m: number) => (m / 1609.344).toFixed(1) + ' mi';
export const mins = (s: number) => Math.max(1, Math.round(s / 60)) + ' min';
export const title = (s: string) =>
  String(s || '')
    .replaceAll('_', ' ')
    .replace(/^./, (c) => c.toUpperCase());
export const when = (s: string) =>
  new Date(s).toLocaleString('en-GB', {
    timeZone: 'Europe/London',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
export const headers = () => ({
  Authorization: 'Bearer ' + (sessionStorage.getItem('justride.token') || ''),
  'Content-Type': 'application/json',
  'X-Demo-Key': sessionStorage.getItem('justride.key') || '',
});
export async function api(path: string, data?: any) {
  const r = await fetch('/api/' + path, {
    method: data === undefined ? 'GET' : 'POST',
    headers: headers(),
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  const v = await r.json();
  if (!r.ok) throw Error(v.error || 'Request failed.');
  return v;
}
export const action = (name: string, p: Item) => api('actions/' + name, p);
export async function sign(op: string, p: Item) {
  const r = await api('auth/' + op, p);
  if (r.token) sessionStorage.setItem('justride.token', r.token);
  if (r.accessCookie) sessionStorage.removeItem('justride.key');
  return r;
}
export async function download(path: string, name: string) {
  const r = await fetch('/api/' + path, { headers: headers() });
  if (!r.ok) throw Error((await r.json()).error);
  const url = URL.createObjectURL(await r.blob());
  const el = document.createElement('a');
  el.href = url;
  el.download = name;
  el.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export async function listen(
  signal: AbortSignal,
  refresh: () => Promise<void>,
  status: (s: boolean) => void,
) {
  let revision: string | undefined;
  while (!signal.aborted)
    try {
      const r = await fetch('/api/events', { headers: headers(), signal });
      if (!r.ok || !r.body) throw Error('Offline');
      if (r.headers.get('content-type')?.includes('application/json')) {
        const change = await r.json();
        if (change.transport !== 'poll' || typeof change.revision !== 'string')
          throw Error('Invalid dispatch response.');
        if (change.revision !== revision) {
          await refresh();
          revision = change.revision;
        }
        status(true);
        await new Promise((resolve) => setTimeout(resolve, 3000));
        continue;
      }
      status(true);
      const reader = r.body.getReader();
      let pending = '';
      const decoder = new TextDecoder();
      while (!signal.aborted) {
        const { done, value } = await reader.read();
        if (done) break;
        pending += decoder.decode(value, { stream: true });
        let cut;
        while ((cut = pending.indexOf('\n\n')) >= 0) {
          const event = pending.slice(0, cut);
          pending = pending.slice(cut + 2);
          if (event.startsWith('data:')) await refresh();
        }
      }
      if (!signal.aborted) throw Error('Disconnected');
    } catch {
      if (!signal.aborted) {
        revision = undefined;
        status(false);
        await new Promise((resolve) => setTimeout(resolve, 1500));
      }
    }
}

export function attemptId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (v) =>
    v.toString(16).padStart(2, '0'),
  ).join('');
}
