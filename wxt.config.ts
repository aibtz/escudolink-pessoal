import { defineConfig } from 'wxt';

export default defineConfig({
  runner: {
    binaries: {
      chrome: 'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe',
    },
  },
  manifest: {
    name: 'EscudoLink Pessoal',
    description: 'Rastreador de redirecionamentos, idade de domínio (RDAP) e VirusTotal 100% local.',
    permissions: [
      'activeTab',
      'bookmarks',
      'contextMenus',
      'storage',
      'tabs',
      'notifications',
    ],
    host_permissions: [
      '<all_urls>',
      'https://www.virustotal.com/*',
      'https://rdap.registro.br/*',
      'https://rdap.org/*',
      'https://www.screenshotrender.com/*',
      'https://urlscan.io/*',
    ],
  },
});