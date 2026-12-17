export interface RdapResult {
  domain: string;
  createdAt?: string;
  ageDays?: number;
  isNew: boolean;
}

export async function checkDomainAge(url: string): Promise<RdapResult> {
  const domain = new URL(url).hostname.replace(/^www\./, '');
  const endpoint = domain.endsWith('.br')
    ? `https://rdap.registro.br/domain/${domain}`
    : `https://rdap.org/domain/${domain}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);

  try {
    const res = await fetch(endpoint, { signal: controller.signal });
    if (!res.ok) return { domain, isNew: false };

    const data = await res.json();
    const regEvent = (data.events || []).find(
      (e: { eventAction: string }) => e.eventAction === 'registration'
    );

    if (!regEvent?.eventDate) return { domain, isNew: false };

    const created = new Date(regEvent.eventDate);
    const ageDays = Math.floor((Date.now() - created.getTime()) / (1000 * 60 * 60 * 24));

    return {
      domain,
      createdAt: regEvent.eventDate,
      ageDays,
      isNew: ageDays < 30,
    };
  } catch {
    return { domain, isNew: false };
  } finally {
    clearTimeout(timer);
  }
}