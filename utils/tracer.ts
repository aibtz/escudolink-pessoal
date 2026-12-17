export interface Hop {
  url: string;
  status: number;
  type: 'http' | 'meta-refresh' | 'final';
}

const MAX_HOPS = 10;
const TIMEOUT_MS = 6000;

async function fetchWithTimeout(url: string, method: 'HEAD' | 'GET') {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, {
      method,
      redirect: 'manual',
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function traceUrl(initialUrl: string): Promise<Hop[]> {
  const hops: Hop[] = [];
  let currentUrl = initialUrl;

  for (let i = 0; i < MAX_HOPS; i++) {
    let res: Response;
    try {
      res = await fetchWithTimeout(currentUrl, 'HEAD');
      if (res.status === 405 || res.status === 403) {
        res = await fetchWithTimeout(currentUrl, 'GET');
      }
    } catch {
      hops.push({ url: currentUrl, status: 0, type: 'final' });
      break;
    }

    const location = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && location) {
      hops.push({ url: currentUrl, status: res.status, type: 'http' });
      currentUrl = new URL(location, currentUrl).toString();
      continue;
    }

    if (res.status === 200) {
      try {
        const getRes = await fetchWithTimeout(currentUrl, 'GET');
        const html = (await getRes.text()).slice(0, 4096);
        const match = html.match(
          /<meta[^>]+http-equiv=["']?refresh["']?[^>]+content=["']?\d+;\s*url=([^"'>]+)["']?/i
        );
        if (match && match[1]) {
          hops.push({ url: currentUrl, status: res.status, type: 'meta-refresh' });
          currentUrl = new URL(match[1].trim(), currentUrl).toString();
          continue;
        }
      } catch {
        // Ignora falha na leitura parcial do HTML
      }
    }

    hops.push({ url: currentUrl, status: res.status, type: 'final' });
    break;
  }

  return hops;
}