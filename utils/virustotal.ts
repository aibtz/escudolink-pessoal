export interface VtResult {
  status: 'ok' | 'submitted' | 'rate_limit' | 'no_key' | 'error';
  malicious: number;
  suspicious: number;
  harmless: number;
  message?: string;
}

function toBase64Url(url: string): string {
  return btoa(url).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function checkVirusTotal(url: string, apiKey: string): Promise<VtResult> {
  if (!apiKey) {
    return {
      status: 'no_key',
      malicious: 0,
      suspicious: 0,
      harmless: 0,
      message: 'Configure a sua chave da API do VirusTotal nas Configurações.',
    };
  }

  const id = toBase64Url(url);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);

  try {
    const res = await fetch(`https://www.virustotal.com/api/v3/urls/${id}`, {
      headers: { 'x-apikey': apiKey },
      signal: controller.signal,
    });

    if (res.status === 429) {
      return {
        status: 'rate_limit',
        malicious: 0,
        suspicious: 0,
        harmless: 0,
        message: 'Limite da API gratuita atingido (4 req/min). Aguarde 1 minuto.',
      };
    }

    if (res.status === 404) {
      await fetch('https://www.virustotal.com/api/v3/urls', {
        method: 'POST',
        headers: {
          'x-apikey': apiKey,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({ url }),
      });
      return {
        status: 'submitted',
        malicious: 0,
        suspicious: 0,
        harmless: 0,
        message: 'URL submetida para análise no VirusTotal. Reanalise em instantes.',
      };
    }

    if (!res.ok) {
      return {
        status: 'error',
        malicious: 0,
        suspicious: 0,
        harmless: 0,
        message: `Erro HTTP ${res.status}`,
      };
    }

    const data = await res.json();
    const stats = data.data?.attributes?.last_analysis_stats || {};

    return {
      status: 'ok',
      malicious: stats.malicious || 0,
      suspicious: stats.suspicious || 0,
      harmless: stats.harmless || 0,
    };
  } catch {
    return {
      status: 'error',
      malicious: 0,
      suspicious: 0,
      harmless: 0,
      message: 'Tempo limite esgotado ao consultar o VirusTotal.',
    };
  } finally {
    clearTimeout(timer);
  }
}