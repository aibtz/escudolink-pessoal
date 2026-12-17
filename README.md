# EscudoLink Pessoal

Extensão de navegador (Manifest V3) para verificação rápida de links suspeitos, rodando **100% localmente** no seu navegador — sem backend, sem servidores intermediários e sem coleta de dados.

## O que ela faz

- **Expansão de encurtadores (`tracer.ts`):** segue redirecionamentos (incluindo `meta-refresh`, como links `t.co` do X/Twitter) e mostra o destino final e os saltos percorridos.
- **Idade do domínio (`rdap.ts`):** consulta dados RDAP (`rdap.registro.br` e `rdap.org`) para identificar domínios recém-criados.
- **Reputação via VirusTotal (`virustotal.ts`):** consulta diretamente a API v3 do VirusTotal usando a sua própria chave de API.
- **Análise integrada (`analyzer.ts`):** combina os três pilares acima em uma classificação clara (`SEGURO`, `ATENÇÃO` ou `PERIGO`).
- **Menu de contexto e selo de aviso:** permite verificar links com o botão direito do mouse e alerta na barra do navegador quando a aba atual usa HTTP ou domínio recente.
- **Privacidade local:** a sua chave do VirusTotal e o cache de respostas ficam salvos apenas em `chrome.storage.local`.

## Tecnologias

- [WXT](https://wxt.dev/) (Manifest V3)
- React + TypeScript
- Tailwind CSS
- Vite

## Como instalar e usar localmente

1. Clone este repositório:
   ```bash
   git clone [https://github.com/aibtz/escudolink-pessoal.git](https://github.com/aibtz/escudolink-pessoal.git)
   cd escudolink-pessoal
   ```

2. Instale as dependências:
   ```bash
   npm install
   ```

3. Gere o build da extensão:
   ```bash
   npm run build
   ```

4. Carregue a extensão no navegador (Chrome, Edge, Brave, etc.):
   - Abra `chrome://extensions/`
   - Ative o **Modo do desenvolvedor** (no canto superior direito)
   - Clique em **Carregar sem compactação**
   - Selecione a pasta `.output/chrome-mv3` gerada dentro do projeto

5. Configure a sua chave da API do VirusTotal:
   - Clique no ícone da extensão na barra do navegador
   - Cole a sua chave de API pessoal (ela fica salva apenas localmente no seu dispositivo)
