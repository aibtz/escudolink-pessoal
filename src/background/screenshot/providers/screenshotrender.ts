import { ScreenshotError, type ScreenshotProvider, type ScreenshotResult } from '../types';

function extractImageFromPayload(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const obj = payload as Record<string, unknown>;

  const dataObj =
    obj.data && typeof obj.data === 'object'
      ? (obj.data as Record<string, unknown>)
      : null;

  const hasTextOnly =
    dataObj !== null &&
    !('screenshot' in dataObj) &&
    !('imageUrl' in dataObj) &&
    !('image_url' in dataObj) &&
    ('markdown' in dataObj || 'html' in dataObj);

  if (hasTextOnly) {
    return null;
  }

  const candidates = [
    obj.screenshot,
    obj.imageUrl,
    obj.image_url,
    dataObj?.screenshot,
    dataObj?.imageUrl,
    dataObj?.image_url,
  ];

  for (const raw of candidates) {
    if (typeof raw !== 'string' || !raw.trim()) continue;
    const trimmed = raw.trim();
    if (trimmed.startsWith('data:') || /^https?:\/\//i.test(trimmed)) {
      return trimmed;
    }
    return `data:image/png;base64,${trimmed}`;
  }

  return null;
}

export const screenshotRenderProvider: ScreenshotProvider = {
  id: 'screenshotrender',

  async capture({ url, apiKey, signal }): Promise<ScreenshotResult> {
    const cleanKey = apiKey.trim();
    if (!cleanKey) {
      throw new ScreenshotError('API key do ScreenshotRender não configurada.', 'missing_key');
    }

    const res = await fetch('https://www.screenshotrender.com/api/v1/scrape', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cleanKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        url,
        formats: [{ type: 'screenshot', fullPage: true }],
      }),
      signal,
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      const suffix = detail ? ` — ${detail.slice(0, 180)}` : '';
      throw new ScreenshotError(
        `ScreenshotRender respondeu HTTP ${res.status}${suffix}`,
        'provider_error',
        res.status
      );
    }

    const contentType = res.headers.get('content-type') || '';
    if (contentType.startsWith('image/')) {
      const blob = await res.blob();
      const buffer = await blob.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      let binary = '';
      for (let i = 0; i < bytes.length; i += 1) {
        binary += String.fromCharCode(bytes[i]);
      }
      const base64 = btoa(binary);
      return {
        provider: 'screenshotrender',
        url,
        imageUrl: `data:${blob.type || 'image/png'};base64,${base64}`,
        capturedAt: Date.now(),
      };
    }

    const json = (await res.json().catch(() => null)) as unknown;
    const imageUrl = extractImageFromPayload(json);
    if (!imageUrl) {
      const dataObj =
        json && typeof json === 'object' && 'data' in json && json.data && typeof json.data === 'object'
          ? (json.data as Record<string, unknown>)
          : null;
      const textOnly = dataObj && ('markdown' in dataObj || 'html' in dataObj);
      throw new ScreenshotError(
        textOnly
          ? 'O endpoint /api/v1/scrape retornou apenas Markdown/HTML, sem imagem.'
          : 'ScreenshotRender respondeu sem imagem reconhecida no JSON.',
        'provider_error',
        res.status
      );
    }

    return {
      provider: 'screenshotrender',
      url,
      imageUrl,
      capturedAt: Date.now(),
    };
  },
};