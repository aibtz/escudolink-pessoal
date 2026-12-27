export type ScreenshotProviderId = 'screenshotrender' | 'urlscan';

export interface ScreenshotSettings {
  screenshotProvider: ScreenshotProviderId;
  screenshotRenderKey: string;
  urlscanApiKey: string;
  screenshotFallbackEnabled: boolean;
}

export const DEFAULT_SCREENSHOT_SETTINGS: ScreenshotSettings = {
  screenshotProvider: 'screenshotrender',
  screenshotRenderKey: '',
  urlscanApiKey: '',
  screenshotFallbackEnabled: false,
};

const KEYS = Object.keys(DEFAULT_SCREENSHOT_SETTINGS) as (keyof ScreenshotSettings)[];

export async function loadScreenshotSettings(): Promise<ScreenshotSettings> {
  const data = await chrome.storage.local.get(KEYS);
  return {
    screenshotProvider:
      data.screenshotProvider === 'urlscan' ? 'urlscan' : 'screenshotrender',
    screenshotRenderKey:
      typeof data.screenshotRenderKey === 'string' ? data.screenshotRenderKey : '',
    urlscanApiKey:
      typeof data.urlscanApiKey === 'string' ? data.urlscanApiKey : '',
    screenshotFallbackEnabled: Boolean(data.screenshotFallbackEnabled),
  };
}

export async function saveScreenshotSettings(patch: Partial<ScreenshotSettings>): Promise<void> {
  await chrome.storage.local.set(patch);
}