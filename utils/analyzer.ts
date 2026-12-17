import { traceUrl } from './tracer';
import type { Hop } from './tracer';
import { checkDomainAge } from './rdap';
import type { RdapResult } from './rdap';
import { checkVirusTotal } from './virustotal';
import type { VtResult } from './virustotal';

export interface AnalysisReport {
  originalUrl: string;
  finalUrl: string;
  hops: Hop[];
  rdap: RdapResult;
  vt: VtResult;
  risk: 'safe' | 'warning' | 'danger';
  analyzedAt: number;
}

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export async function analyzeUrl(url: string, forceRefresh = false): Promise<AnalysisReport> {
  const cacheKey = `cache:${url}`;

  if (!forceRefresh) {
    const stored = await chrome.storage.local.get(cacheKey);
    const cached = stored[cacheKey] as AnalysisReport | undefined;
    if (cached && Date.now() - cached.analyzedAt < CACHE_TTL_MS) {
      return cached;
    }
  }

  const { vtApiKey = '' } = await chrome.storage.local.get('vtApiKey');

  const hops = await traceUrl(url);
  const finalUrl = hops[hops.length - 1]?.url || url;

  const [rdap, vt] = await Promise.all([
    checkDomainAge(finalUrl),
    checkVirusTotal(finalUrl, vtApiKey),
  ]);

  let risk: 'safe' | 'warning' | 'danger' = 'safe';
  if (vt.malicious > 0 || rdap.isNew) {
    risk = 'danger';
  } else if (vt.suspicious > 0 || hops.length > 3 || !finalUrl.startsWith('https://')) {
    risk = 'warning';
  }

  const report: AnalysisReport = {
    originalUrl: url,
    finalUrl,
    hops,
    rdap,
    vt,
    risk,
    analyzedAt: Date.now(),
  };

  await chrome.storage.local.set({ [cacheKey]: report });
  return report;
}