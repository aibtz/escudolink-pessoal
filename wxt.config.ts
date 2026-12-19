import { defineConfig } from 'wxt';

export default defineConfig({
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
    ],
  },
});