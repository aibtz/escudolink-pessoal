import { ScreenshotError, type ScreenshotProvider, type ScreenshotResult } from '../types';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const urlscanProvider: ScreenshotProvider = {
  id: 'urlscan',

  async capture({ url, apiKey, signal }): Promise<ScreenshotResult> {
    if (!apiKey.trim()) {
      throw new ScreenshotError('API key do urlscan.io não configurada.', 'missing_key');
    }

    const submitRes = await fetch('https://urlscan.io/api/v1/scan/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'API-Key': apiKey.trim(),
      },
      body: JSON.stringify({ url, visibility: 'unlisted' }),
      signal,
    });

    if (!submitRes.ok) {
      throw new ScreenshotError(
        `urlscan.io recusou a submissão (HTTP ${submitRes.status}).`,
        'provider_error',
        submitRes.status
      );
    }

    const submitJson = (await submitRes.json()) as { uuid?: string; result?: string };
    if (!submitJson.uuid) {
      throw new ScreenshotError('urlscan.io não retornou UUID da análise.', 'provider_error');
    }

    const shotUrl = `https://urlscan.io/screenshots/${submitJson.uuid}.png`;
    const resultApi = `https://urlscan.io/api/v1/result/${submitJson.uuid}/`;

    for (let attempt = 0; attempt < 12; attempt += 1) {
      await sleep(2500);
      const poll = await fetch(resultApi, { signal });
      if (poll.ok) {
        return {
          provider: 'urlscan',
          url,
          imageUrl: shotUrl,
          reportUrl: submitJson.result || `https://urlscan.io/result/${submitJson.uuid}/`,
          capturedAt: Date.now(),
        };
      }
      if (poll.status !== 404) {
        break;
      }
    }

    return {
      provider: 'urlscan',
      url,
      imageUrl: shotUrl,
      reportUrl: submitJson.result || `https://urlscan.io/result/${submitJson.uuid}/`,
      capturedAt: Date.now(),
    };
  },
};