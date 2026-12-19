import { traceUrl } from './tracer';
import type { Hop } from './tracer';
import { checkDomainAge } from './rdap';
import type { RdapResult } from './rdap';
import { checkVirusTotal } from './virustotal';
import type { VtResult } from './virustotal';
import { sanitizeUrl } from './urlSanitizer';
import type { SanitizeResult } from './urlSanitizer';

export interface AnalysisReport {
  originalUrl: string;
  finalUrl: string;
  hops: Hop[];
  rdap: RdapResult;
  vt: VtResult;
  risk: 'safe' | 'warning' | 'danger';
  analyzedAt: number;
  sanitization: SanitizeResult;
  fromCache?: boolean;
}

interface CachedAnalysisEntry extends Omit<AnalysisReport, 'fromCache'> {
  whitelisted: boolean;
}

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

function isWhitelisted(url: string, whitelist: string[]): boolean {
  if (!whitelist.length) return false;
  try {
    const host = new URL(url).hostname.toLowerCase();
    return whitelist.some((entry) => {
      const domain = entry.trim().toLowerCase();
      return domain.length > 0 && (host === domain || host.endsWith(`.${domain}`));
    });
  } catch {
    return false;
  }
}

function mergeChainsChronologically(first: string[], second: string[]): string[] {
  const merged: string[] = [];

  for (const item of [...first, ...second]) {
    if (merged[merged.length - 1] !== item) {
      merged.push(item);
    }
  }

  return merged;
}

function isCacheEntryValid(
  entry: CachedAnalysisEntry | undefined,
  expectedWhitelisted: boolean
): entry is CachedAnalysisEntry {
  if (!entry) return false;
  if (Date.now() - entry.analyzedAt >= CACHE_TTL_MS) return false;
  if (entry.whitelisted !== expectedWhitelisted) return false;
  return true;
}

export async function analyzeUrl(url: string, forceRefresh = false): Promise<AnalysisReport> {
  const { vtApiKey = '', whitelist = [] } = await chrome.storage.local.get([
    'vtApiKey',
    'whitelist',
  ]);
  const safeWhitelist = Array.isArray(whitelist) ? (whitelist as string[]) : [];

  const isInputWhitelisted = isWhitelisted(url, safeWhitelist);

  const preSanitized: SanitizeResult = isInputWhitelisted
    ? {
        finalUrl: url,
        unwrappedChain: [url],
        removedParamsCount: 0,
        wasUnwrapped: false,
      }
    : sanitizeUrl(url);

  const preCacheKey = `cache:${preSanitized.finalUrl}`;

  if (!forceRefresh) {
    const stored = await chrome.storage.local.get(preCacheKey);
    const cached = stored[preCacheKey] as CachedAnalysisEntry | undefined;

    if (isCacheEntryValid(cached, isInputWhitelisted)) {
      const { whitelisted: _whitelisted, ...report } = cached;
      return {
        ...report,
        originalUrl: url,
        sanitization: preSanitized,
        fromCache: true,
      };
    }
  }

  const hops = await traceUrl(preSanitized.finalUrl);
  const tracedFinalUrl = hops[hops.length - 1]?.url || preSanitized.finalUrl;

  const isFinalWhitelisted = isWhitelisted(tracedFinalUrl, safeWhitelist);

  const postSanitized: SanitizeResult = isFinalWhitelisted
    ? {
        finalUrl: tracedFinalUrl,
        unwrappedChain: [],
        removedParamsCount: 0,
        wasUnwrapped: false,
      }
    : sanitizeUrl(tracedFinalUrl);

  const finalUrl = postSanitized.finalUrl;
  const mergedChain = mergeChainsChronologically(
    preSanitized.unwrappedChain,
    postSanitized.unwrappedChain
  );

  const sanitization: SanitizeResult = {
    finalUrl,
    unwrappedChain: mergedChain,
    removedParamsCount: preSanitized.removedParamsCount + postSanitized.removedParamsCount,
    wasUnwrapped: mergedChain.length > 1 || preSanitized.wasUnwrapped || postSanitized.wasUnwrapped,
  };

  const finalCacheKey = `cache:${finalUrl}`;

  if (!forceRefresh && finalCacheKey !== preCacheKey) {
    const storedFinal = await chrome.storage.local.get(finalCacheKey);
    const cachedFinal = storedFinal[finalCacheKey] as CachedAnalysisEntry | undefined;

    if (isCacheEntryValid(cachedFinal, isFinalWhitelisted)) {
      const { whitelisted: _whitelisted, ...report } = cachedFinal;
      return {
        ...report,
        originalUrl: url,
        sanitization,
        fromCache: true,
      };
    }
  }

  const [rdap, vt] = await Promise.all([
    checkDomainAge(finalUrl),
    checkVirusTotal(finalUrl, vtApiKey as string),
  ]);

  const lastStatus = hops[hops.length - 1]?.status ?? 0;

  let risk: 'safe' | 'warning' | 'danger' = 'safe';
  if (vt.malicious > 0 || rdap.isNew) {
    risk = 'danger';
  } else if (
    vt.suspicious > 0 ||
    hops.length > 3 ||
    !finalUrl.startsWith('https://') ||
    lastStatus >= 400
  ) {
    risk = 'warning';
  }

  const analyzedAt = Date.now();
const baseReport: Omit<AnalysisReport, 'fromCache'> = {
  originalUrl: url,
  finalUrl,
  hops,
  rdap,
  vt,
  risk,
  analyzedAt,
  sanitization,
};

if (vt.status === 'ok') {
  const entriesToSave: Record<string, CachedAnalysisEntry> = {
    [preCacheKey]: {
      ...baseReport,
      whitelisted: isInputWhitelisted,
    },
  };

  if (finalCacheKey !== preCacheKey) {
    entriesToSave[finalCacheKey] = {
      ...baseReport,
      whitelisted: isFinalWhitelisted,
    };
  }

  await chrome.storage.local.set(entriesToSave);
}

return {
  ...baseReport,
  fromCache: false,
};

}
