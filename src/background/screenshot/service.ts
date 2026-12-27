import {
  loadScreenshotSettings,
  type ScreenshotProviderId,
} from '@/src/storage/screenshotSettings';
import { screenshotRenderProvider } from './providers/screenshotrender';
import { urlscanProvider } from './providers/urlscan';
import { ScreenshotError, type ScreenshotProvider, type ScreenshotResult } from './types';

const PROVIDERS: Record<ScreenshotProviderId, ScreenshotProvider> = {
  screenshotrender: screenshotRenderProvider,
  urlscan: urlscanProvider,
};

const CACHE_TTL_MS = 60 * 60 * 1000;
const CACHE_KEY = 'screenshotCacheV1';

type CacheMap = Record<string, ScreenshotResult>;

function cacheKeyFor(provider: ScreenshotProviderId, url: string): string {
  return `${provider}::${url.trim()}`;
}

async function readCache(key: string): Promise<ScreenshotResult | null> {
  const data = await chrome.storage.local.get(CACHE_KEY);
  const map = (data?.[CACHE_KEY] || {}) as CacheMap;
  const entry = map[key];
  if (!entry) return null;
  if (Date.now() - entry.capturedAt > CACHE_TTL_MS) return null;
  return { ...entry, fromCache: true };
}

async function writeCache(key: string, value: ScreenshotResult): Promise<void> {
  const data = await chrome.storage.local.get(CACHE_KEY);
  const map = (data?.[CACHE_KEY] || {}) as CacheMap;
  map[key] = value;
  const entries = Object.entries(map).sort((a, b) => b[1].capturedAt - a[1].capturedAt);
  const trimmed = Object.fromEntries(entries.slice(0, 25));
  await chrome.storage.local.set({ [CACHE_KEY]: trimmed });
}

export async function captureIsolatedScreenshot(
  url: string,
  forceRefresh = false
): Promise<ScreenshotResult> {
  const settings = await loadScreenshotSettings();
  const primaryId = settings.screenshotProvider;
  const secondaryId: ScreenshotProviderId =
    primaryId === 'screenshotrender' ? 'urlscan' : 'screenshotrender';

  const keyFor = (id: ScreenshotProviderId) =>
    id === 'screenshotrender' ? settings.screenshotRenderKey : settings.urlscanApiKey;

  if (!forceRefresh) {
    const cached = await readCache(cacheKeyFor(primaryId, url));
    if (cached) return cached;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);

  try {
    const primary = PROVIDERS[primaryId];
    const result = await primary.capture({
      url,
      apiKey: keyFor(primaryId),
      signal: controller.signal,
    });
    await writeCache(cacheKeyFor(primaryId, url), result);
    return result;
  } catch (err) {
    const shouldFallback =
      settings.screenshotFallbackEnabled &&
      keyFor(secondaryId).trim().length > 0;

    if (!shouldFallback) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new ScreenshotError('Tempo limite esgotado ao gerar o print.', 'timeout');
      }
      throw err;
    }

    const fallback = PROVIDERS[secondaryId];
    const result = await fallback.capture({
      url,
      apiKey: keyFor(secondaryId),
      signal: controller.signal,
    });
    await writeCache(cacheKeyFor(secondaryId, url), result);
    return result;
  } finally {
    clearTimeout(timer);
  }
}