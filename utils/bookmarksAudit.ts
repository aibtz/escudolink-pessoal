import { analyzeUrl, type AnalysisReport } from './analyzer';

export interface BookmarkEntry {
  title: string;
  url: string;
}

export interface BookmarkFolderOption {
  id: string;
  path: string;
  directCount: number;
  totalCount: number;
}

export interface AuditProgress {
  done: number;
  total: number;
  currentUrl: string;
  flagged: number;
}

export interface AuditOptions {
  folderId?: string;
  includeSubfolders?: boolean;
  delayMs?: number;
  shouldCancel?: () => boolean;
}

export interface ReportMeta {
  scopeLabel?: string;
  checkedCount?: number;
}

const ROOT_BOOKMARK_IDS = new Set(['0', '1', '2']);
const ROOT_BOOKMARK_NAMES = new Set([
  'raiz',
  'barra de favoritos',
  'bookmarks bar',
  'outros favoritos',
  'other bookmarks',
  'favoritos móveis',
  'mobile bookmarks',
]);

function isHttpUrl(url: string | undefined): url is string {
  return typeof url === 'string' && (url.startsWith('http://') || url.startsWith('https://'));
}

function collectHttpBookmarks(
  nodes: chrome.bookmarks.BookmarkTreeNode[],
  includeSubfolders = true,
  isRootCall = true,
  out: BookmarkEntry[] = []
): BookmarkEntry[] {
  for (const node of nodes) {
    if (isHttpUrl(node.url)) {
      out.push({ title: node.title || node.url, url: node.url });
    }

    if (node.children && (isRootCall || includeSubfolders)) {
      collectHttpBookmarks(node.children, includeSubfolders, false, out);
    }
  }
  return out;
}

function countAllHttpBookmarks(nodes: chrome.bookmarks.BookmarkTreeNode[]): number {
  let count = 0;
  for (const node of nodes) {
    if (isHttpUrl(node.url)) count += 1;
    if (node.children) count += countAllHttpBookmarks(node.children);
  }
  return count;
}

export async function listBookmarkFolders(): Promise<BookmarkFolderOption[]> {
  const tree = await chrome.bookmarks.getTree();
  const folders: BookmarkFolderOption[] = [];

  function walk(nodes: chrome.bookmarks.BookmarkTreeNode[], prefix: string[]) {
    for (const node of nodes) {
      if (!node.children) continue;

      const rawTitle = node.title?.trim() || '';
      const normalized = rawTitle.toLowerCase();
      const isRootNode =
        ROOT_BOOKMARK_IDS.has(node.id) ||
        (prefix.length === 0 && ROOT_BOOKMARK_NAMES.has(normalized));

      const nextPath = isRootNode
        ? prefix
        : [...prefix, rawTitle || 'Pasta sem nome'];

      const directCount = node.children.filter((child) => isHttpUrl(child.url)).length;
      const totalCount = countAllHttpBookmarks(node.children);

      if (!isRootNode && nextPath.length > 0) {
        folders.push({
          id: node.id,
          path: nextPath.join(' / '),
          directCount,
          totalCount,
        });
      }

      walk(node.children, nextPath);
    }
  }

  walk(tree, []);
  return folders;
}

async function sleepInterruptible(ms: number, shouldCancel?: () => boolean) {
  const step = 250;
  let elapsed = 0;
  while (elapsed < ms) {
    if (shouldCancel?.()) return;
    const wait = Math.min(step, ms - elapsed);
    await new Promise((resolve) => setTimeout(resolve, wait));
    elapsed += wait;
  }
}

export async function auditBookmarks(
  onProgress?: (progress: AuditProgress) => void,
  delayMsOrOptions: number | AuditOptions = 15500, // ~4 req/min para não estourar a cota gratuita do VirusTotal
  shouldCancelArg?: () => boolean
): Promise<Array<{ bookmark: BookmarkEntry; report: AnalysisReport }>> {
  const options: AuditOptions =
    typeof delayMsOrOptions === 'number'
      ? { delayMs: delayMsOrOptions, shouldCancel: shouldCancelArg }
      : delayMsOrOptions;

  const delayMs = options.delayMs ?? 15500;
  const includeSubfolders = options.includeSubfolders ?? true;
  const shouldCancel = options.shouldCancel ?? shouldCancelArg;

  const nodes = options.folderId
    ? await chrome.bookmarks.getSubTree(options.folderId)
    : await chrome.bookmarks.getTree();

  const bookmarks = collectHttpBookmarks(nodes, includeSubfolders, true);

  const flagged: Array<{ bookmark: BookmarkEntry; report: AnalysisReport }> = [];
  let i = 0;

  for (; i < bookmarks.length; i++) {
    if (shouldCancel?.()) break;

    const bookmark = bookmarks[i];
    if (!bookmark) continue;

    onProgress?.({
      done: i,
      total: bookmarks.length,
      currentUrl: bookmark.url,
      flagged: flagged.length,
    });

    try {
      const report = await analyzeUrl(bookmark.url);
      if (report.risk === 'warning' || report.risk === 'danger') {
        flagged.push({ bookmark, report });
      }
      // Só espera se não veio do cache (se veio do cache, não consumiu cota do VT)
      if (!report.fromCache && i < bookmarks.length - 1) {
        await sleepInterruptible(delayMs, shouldCancel);
      }
    } catch {
      // Se um link quebrar de vez, pula para não travar a fila
    }
  }

  onProgress?.({
    done: i,
    total: bookmarks.length,
    currentUrl: '',
    flagged: flagged.length,
  });

  return flagged;
}

export function buildFlaggedMarkdown(
  flagged: Array<{ bookmark: BookmarkEntry; report: AnalysisReport }>,
  meta?: ReportMeta
): string {
  const header = [
    '# Relatório de Favoritos — EscudoLink Pessoal',
    `Gerado em: ${new Date().toLocaleString('pt-BR')}`,
    ...(meta?.scopeLabel ? [`Escopo: **${meta.scopeLabel}**`] : []),
    ...(typeof meta?.checkedCount === 'number'
      ? [`Favoritos verificados na sessão: **${meta.checkedCount}**`]
      : []),
    `Itens com atenção ou perigo: **${flagged.length}**`,
    '',
  ];

  if (flagged.length === 0) {
    return [...header, 'Nenhum favorito com alerta encontrado.'].join('\n');
  }

  const lines = flagged.flatMap(({ bookmark, report }, idx) => {
    const statusLabel = report.risk === 'danger' ? 'PERIGO' : 'ATENÇÃO';
    const lastHop = report.hops.length > 0 ? report.hops[report.hops.length - 1] : undefined;
    const lastStatus = lastHop?.status ?? 0;
    return [
      `## ${idx + 1}. [${statusLabel}] ${bookmark.title}`,
      `- **URL original:** ${report.originalUrl}`,
      `- **Destino final:** ${report.finalUrl}`,
      `- **HTTP final:** ${lastStatus || 'Indisponível'}`,
      `- **VirusTotal:** ${report.vt.malicious} malicioso(s), ${report.vt.suspicious} suspeito(s) (${report.vt.status})`,
      `- **RDAP (domínio novo):** ${report.rdap.isNew ? 'Sim' : 'Não'}`,
      '',
    ];
  });

  return [...header, ...lines].join('\n');
}

export function downloadTextFile(filename: string, content: string, mime = 'text/markdown;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}