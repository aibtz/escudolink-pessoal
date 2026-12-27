import type { ScreenshotProviderId } from '@/src/storage/screenshotSettings';

export interface ScreenshotResult {
  provider: ScreenshotProviderId;
  url: string;
  imageUrl: string;
  reportUrl?: string;
  capturedAt: number;
  fromCache?: boolean;
}

export class ScreenshotError extends Error {
  constructor(
    message: string,
    public readonly code: 'missing_key' | 'network' | 'timeout' | 'provider_error',
    public readonly status?: number
  ) {
    super(message);
    this.name = 'ScreenshotError';
  }
}

export interface ScreenshotProvider {
  readonly id: ScreenshotProviderId;
  capture(params: { url: string; apiKey: string; signal?: AbortSignal }): Promise<ScreenshotResult>;
}