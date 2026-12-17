import { analyzeUrl } from '@/utils/analyzer';
import { checkDomainAge } from '@/utils/rdap';

export default defineBackground(() => {
  chrome.runtime.onInstalled.addListener(() => {
    chrome.contextMenus.create({
      id: 'escudolink-check',
      title: 'Verificar link com EscudoLink',
      contexts: ['link'],
    });
  });

  chrome.contextMenus.onClicked.addListener(async (info) => {
    if (info.menuItemId !== 'escudolink-check' || !info.linkUrl) return;

    await chrome.storage.local.set({ pendingUrl: info.linkUrl });

    try {
      await chrome.action.openPopup();
    } catch {
      // Nem todo ambiente permite abrir o popup via código; segue com análise e janela/notificação
    }

    try {
      const report = await analyzeUrl(info.linkUrl);
      await chrome.storage.local.set({
        lastContextReport: report,
        lastContextUrl: info.linkUrl,
      });

      const title =
        report.risk === 'danger'
          ? 'PERIGO — Link suspeito'
          : report.risk === 'warning'
            ? 'ATENÇÃO — Verifique com cuidado'
            : 'SEGURO — Nenhuma ameaça detectada';

      const message = `Destino: ${report.rdap?.domain ?? report.finalUrl} | Saltos: ${report.hops?.length ?? 0} | VT: ${report.vt?.malicious ?? 0} malicioso(s)`;

      try {
        chrome.notifications.create({
          type: 'basic',
          iconUrl: chrome.runtime.getURL('icon/128.png'),
          title,
          message,
        });
      } catch {
        // Ignora caso notificações estejam desativadas
      }
    } catch (err) {
      await chrome.storage.local.set({
        lastContextError: err instanceof Error ? err.message : String(err),
      });
    }
  });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.type === 'ANALYZE_URL') {
      analyzeUrl(message.url, message.forceRefresh)
        .then((report) => sendResponse({ ok: true, report }))
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;
    }
  });

  chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
    if (changeInfo.status !== 'complete' || !tab.url?.startsWith('http')) return;

    const rdap = await checkDomainAge(tab.url);
    const insecure = !tab.url.startsWith('https://');

    if (rdap.isNew || insecure) {
      chrome.action.setBadgeText({ tabId, text: '!' });
      chrome.action.setBadgeBackgroundColor({ tabId, color: '#DC2626' });
    } else {
      chrome.action.setBadgeText({ tabId, text: '' });
    }
  });
});