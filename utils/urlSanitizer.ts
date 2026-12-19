const TRACKING_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'utm_id',
  'fbclid',
  'gclid',
  'gclsrc',
  'dclid',
  'msclkid',
  'mc_cid',
  'mc_eid',
  'igshid',
  'si',
  'spm',
]);

const TRACKING_PREFIXES = ['utm_', 'pk_', 'mtm_', 'hsa_'];

// Sem 'q', 'query', 'search', 's' ou 'k' para evitar falso positivo em buscas
const REDIRECT_PARAMS = new Set([
  'url',
  'u',
  'target',
  'dest',
  'destination',
  'redirect',
  'redirect_uri',
  'redirect_url',
  'return',
  'return_url',
  'next',
  'continue',
  'go',
  'link',
  'r',
  'to',
]);

// Hosts/rotas de busca onde o desaninhamento genérico não deve ocorrer
const SEARCH_HOSTS_SUFFIXES = [
  'google.com',
  'google.com.br',
  'bing.com',
  'duckduckgo.com',
  'search.yahoo.com',
  'startpage.com',
  'ecosia.org',
  'yandex.com',
  'youtube.com',
];

export interface SanitizeResult {
  finalUrl: string;
  unwrappedChain: string[];
  removedParamsCount: number;
  wasUnwrapped: boolean;
}

function isHttpUrl(candidate: string): URL | null {
  try {
    const parsed = new URL(candidate.trim());
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function isGoogleRedirectRoute(url: URL): boolean {
  const host = url.hostname.toLowerCase();
  const isGoogle =
    host === 'google.com' ||
    host.endsWith('.google.com') ||
    /^(.+\.)?google\.[a-z]{2,3}(\.[a-z]{2})?$/.test(host);

  return isGoogle && (url.pathname === '/url' || url.pathname === '/imgres');
}

function isSearchUrl(url: URL): boolean {
  if (isGoogleRedirectRoute(url)) {
    return false;
  }

  const host = url.hostname.toLowerCase();
  return SEARCH_HOSTS_SUFFIXES.some(
    (suffix) => host === suffix || host.endsWith(`.${suffix}`)
  );
}

function decodeUpToTwice(value: string): string {
  let current = value;
  const maxPasses = 2;

  for (let pass = 0; pass < maxPasses; pass++) {
    try {
      const next = decodeURIComponent(current);
      if (next === current) {
        break;
      }
      current = next;
    } catch (error) {
      if (error instanceof URIError) {
        break;
      }
      throw error;
    }
  }

  return current;
}

function tryExtractNestedUrl(value: string): string | null {
  if (!value) return null;

  const decoded = decodeUpToTwice(value);
  const parsed = isHttpUrl(decoded);
  return parsed ? parsed.toString() : null;
}

function extractGoogleRedirectTarget(url: URL): string | null {
  if (!isGoogleRedirectRoute(url)) return null;

  const candidates =
    url.pathname === '/imgres'
      ? [url.searchParams.get('imgurl'), url.searchParams.get('url'), url.searchParams.get('q')]
      : [url.searchParams.get('q'), url.searchParams.get('url')];

  for (const rawValue of candidates) {
    if (!rawValue) continue;
    const extracted = tryExtractNestedUrl(rawValue);
    if (extracted) return extracted;
  }

  return null;
}

function cleanQueryParams(url: URL): { cleanedUrl: string; removedCount: number } {
  const keysToDelete: string[] = [];

  for (const key of url.searchParams.keys()) {
    const lowerKey = key.toLowerCase();
    if (
      TRACKING_PARAMS.has(lowerKey) ||
      TRACKING_PREFIXES.some((prefix) => lowerKey.startsWith(prefix))
    ) {
      keysToDelete.push(key);
    }
  }

  for (const key of keysToDelete) {
    url.searchParams.delete(key);
  }

  url.searchParams.sort();

  return {
    cleanedUrl: url.toString(),
    removedCount: keysToDelete.length,
  };
}

export function sanitizeUrl(
  rawUrl: string,
  options?: { maxDepth?: number; unwrapRedirects?: boolean }
): SanitizeResult {
  const maxDepth = options?.maxDepth ?? 4;
  const unwrapRedirects = options?.unwrapRedirects ?? true;

  const chain: string[] = [];
  const seen = new Set<string>();

  let currentUrl = rawUrl;
  let totalRemoved = 0;

  for (let depth = 0; depth <= maxDepth; depth++) {
    const parsed = isHttpUrl(currentUrl);
    if (!parsed) {
      return {
        finalUrl: rawUrl,
        unwrappedChain: chain,
        removedParamsCount: totalRemoved,
        wasUnwrapped: chain.length > 1,
      };
    }

    const { cleanedUrl, removedCount } = cleanQueryParams(parsed);
    totalRemoved += removedCount;

    if (seen.has(cleanedUrl)) {
      currentUrl = cleanedUrl;
      break;
    }

    seen.add(cleanedUrl);
    chain.push(cleanedUrl);
    currentUrl = cleanedUrl;

    const cleanedParsed = new URL(cleanedUrl);
    if (!unwrapRedirects || depth === maxDepth || isSearchUrl(cleanedParsed)) {
      break;
    }

    let nestedTarget = extractGoogleRedirectTarget(cleanedParsed);

    if (!nestedTarget) {
      for (const [key, value] of cleanedParsed.searchParams.entries()) {
        if (REDIRECT_PARAMS.has(key.toLowerCase())) {
          const candidate = tryExtractNestedUrl(value);
          if (candidate && !seen.has(candidate)) {
            nestedTarget = candidate;
            break;
          }
        }
      }
    }

    if (!nestedTarget || seen.has(nestedTarget)) {
      break;
    }

    currentUrl = nestedTarget;
  }

  // Garante limpeza e ordenação mesmo se o último salto veio de nestedTarget
  const finalParsed = isHttpUrl(currentUrl);
  let finalUrl = currentUrl;

  if (finalParsed) {
    const beforeFinal = finalParsed.toString();
    const finalClean = cleanQueryParams(finalParsed);
    finalUrl = finalClean.cleanedUrl;

    if (finalUrl !== beforeFinal) {
      totalRemoved += finalClean.removedCount;
    }

    if (chain[chain.length - 1] !== finalUrl) {
      chain.push(finalUrl);
    }
  }

  return {
    finalUrl,
    unwrappedChain: chain,
    removedParamsCount: totalRemoved,
    wasUnwrapped: chain.length > 1,
  };
}