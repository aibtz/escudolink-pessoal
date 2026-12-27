import React, { useEffect, useRef, useState } from 'react';
import type { AnalysisReport } from '@/utils/analyzer';
import {
  auditBookmarks,
  buildFlaggedMarkdown,
  downloadTextFile,
  listBookmarkFolders,
  type AuditProgress,
  type BookmarkFolderOption,
} from '@/utils/bookmarksAudit';
import {
  loadScreenshotSettings,
  saveScreenshotSettings,
  type ScreenshotProviderId,
} from '../../src/storage/screenshotSettings';

interface ScreenshotPreviewData {
  provider: ScreenshotProviderId;
  url: string;
  imageUrl: string;
  reportUrl?: string;
  capturedAt: number;
  fromCache?: boolean;
}

function parseWhitelistInput(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[\n,;]+/)
        .map((item) => item.trim().toLowerCase())
        .filter(Boolean)
    )
  );
}

export default function App() {
  const [url, setUrl] = useState('');
  const [vtApiKey, setVtApiKey] = useState('');
  const [whitelistText, setWhitelistText] = useState('');

  const [screenshotProvider, setScreenshotProvider] =
    useState<ScreenshotProviderId>('screenshotrender');
  const [screenshotRenderKey, setScreenshotRenderKey] = useState('');
  const [urlscanApiKey, setUrlscanApiKey] = useState('');
  const [screenshotFallbackEnabled, setScreenshotFallbackEnabled] = useState(false);

  const [showSettings, setShowSettings] = useState(false);
  const [resultTab, setResultTab] = useState<'overview' | 'chain'>('overview');

  const [loading, setLoading] = useState(false);
  const [screenshotLoading, setScreenshotLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [report, setReport] = useState<AnalysisReport | null>(null);
  const [screenshot, setScreenshot] = useState<ScreenshotPreviewData | null>(null);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [zoomScale, setZoomScale] = useState<1 | 2>(1);

  const [folders, setFolders] = useState<BookmarkFolderOption[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useState('');
  const [includeSubfolders, setIncludeSubfolders] = useState(true);

  const [auditing, setAuditing] = useState(false);
  const [auditProgress, setAuditProgress] = useState<AuditProgress | null>(null);
  const [auditSummary, setAuditSummary] = useState<string | null>(null);
  const cancelAuditRef = useRef(false);

  useEffect(() => {
    chrome.storage.local.get(
      ['vtApiKey', 'whitelist', 'pendingUrl', 'lastContextReport'],
      (res) => {
        if (typeof res?.vtApiKey === 'string') {
          setVtApiKey(res.vtApiKey);
        }

        if (Array.isArray(res?.whitelist)) {
          setWhitelistText(res.whitelist.join('\n'));
        }

        if (res?.lastContextReport && typeof res.lastContextReport === 'object') {
          setReport(res.lastContextReport as AnalysisReport);
        }

        if (typeof res?.pendingUrl === 'string' && res.pendingUrl.trim()) {
          const queuedUrl = res.pendingUrl.trim();
          setUrl(queuedUrl);
          chrome.storage.local.remove('pendingUrl');
          return;
        }

        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
          const currentUrl = tabs[0]?.url;
          if (currentUrl && currentUrl.startsWith('http')) {
            setUrl(currentUrl);
          }
        });
      }
    );

    loadScreenshotSettings()
      .then((cfg) => {
        setScreenshotProvider(cfg.screenshotProvider);
        setScreenshotRenderKey(cfg.screenshotRenderKey);
        setUrlscanApiKey(cfg.urlscanApiKey);
        setScreenshotFallbackEnabled(cfg.screenshotFallbackEnabled);
      })
      .catch(() => {});

    listBookmarkFolders()
      .then((list) => setFolders(list))
      .catch(() => setFolders([]));
  }, []);

  useEffect(() => {
    if (!zoomOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setZoomOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [zoomOpen]);

  async function handleSaveSettings() {
    const whitelist = parseWhitelistInput(whitelistText);
    setWhitelistText(whitelist.join('\n'));

    await new Promise<void>((resolve) => {
      chrome.storage.local.set(
        {
          vtApiKey: vtApiKey.trim(),
          whitelist,
        },
        () => resolve()
      );
    });

    await saveScreenshotSettings({
      screenshotProvider,
      screenshotRenderKey: screenshotRenderKey.trim(),
      urlscanApiKey: urlscanApiKey.trim(),
      screenshotFallbackEnabled,
    });

    setShowSettings(false);
  }

  async function handleAnalyze(forceRefresh = false) {
    const clean = url.trim();
    if (!clean) {
      setErrorMsg('Informe uma URL válida para analisar.');
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    setScreenshot(null);
    setResultTab('overview');

    try {
      const res = await chrome.runtime.sendMessage({
        type: 'ANALYZE_URL',
        url: clean,
        forceRefresh,
      });

      if (!res?.ok || !res?.report) {
        setErrorMsg(res?.error || 'Não foi possível obter o relatório de análise.');
        setReport(null);
        return;
      }

      setReport(res.report as AnalysisReport);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Falha ao comunicar com o serviço em segundo plano.'
      );
      setReport(null);
    } finally {
      setLoading(false);
    }
  }

  async function handleCaptureScreenshot(forceRefresh = false) {
    const targetUrl = (report?.finalUrl || url).trim();
    if (!targetUrl) {
      setErrorMsg('Informe uma URL válida para gerar o print isolado.');
      return;
    }

    setScreenshotLoading(true);
    setErrorMsg(null);

    try {
      const res = await chrome.runtime.sendMessage({
        type: 'CAPTURE_SCREENSHOT',
        url: targetUrl,
        forceRefresh,
      });

      if (!res?.ok || !res?.screenshot?.imageUrl) {
        setErrorMsg(res?.error || 'Não foi possível gerar o screenshot isolado.');
        return;
      }

      setScreenshot(res.screenshot as ScreenshotPreviewData);
      setResultTab('overview');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Falha ao solicitar o screenshot ao service worker.'
      );
    } finally {
      setScreenshotLoading(false);
    }
  }

  async function handleAuditBookmarks() {
    if (auditing) {
      cancelAuditRef.current = true;
      return;
    }

    cancelAuditRef.current = false;
    setAuditing(true);
    setErrorMsg(null);
    setAuditSummary(null);
    setAuditProgress(null);

    let lastDone = 0;
    const selectedFolder = folders.find((f) => f.id === selectedFolderId);
    const scopeLabel = selectedFolder
      ? `${selectedFolder.path}${includeSubfolders ? ' (com subpastas)' : ' (apenas esta pasta)'}`
      : 'Todos os favoritos';

    try {
      const flagged = await auditBookmarks(
        (progress) => {
          lastDone = progress.done;
          setAuditProgress(progress);
        },
        {
          folderId: selectedFolderId || undefined,
          includeSubfolders,
          delayMs: 15500,
          shouldCancel: () => cancelAuditRef.current,
        }
      );

      const md = buildFlaggedMarkdown(flagged, {
        scopeLabel,
        checkedCount: lastDone,
      });
      const stamp = new Date().toISOString().slice(0, 10);
      downloadTextFile(`escudolink-favoritos-alertas-${stamp}.md`, md);

      setAuditSummary(
        cancelAuditRef.current
          ? `Auditoria interrompida (${lastDone} verificados). Relatório parcial baixado com ${flagged.length} alerta(s).`
          : `Auditoria concluída (${lastDone} verificados). Relatório baixado com ${flagged.length} alerta(s).`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Falha ao auditar os favoritos.'
      );
    } finally {
      cancelAuditRef.current = false;
      setAuditing(false);
    }
  }

  const riskLabel =
    report?.risk === 'danger'
      ? 'PERIGO — Link suspeito'
      : report?.risk === 'warning'
        ? 'ATENÇÃO — Verifique com cuidado'
        : 'SEGURO — Nenhuma ameaça detectada';

  const riskStyle =
    report?.risk === 'danger'
      ? 'bg-red-950 text-red-200 border-red-700'
      : report?.risk === 'warning'
        ? 'bg-amber-950 text-amber-200 border-amber-700'
        : 'bg-emerald-950 text-emerald-200 border-emerald-700';

  const hops = Array.isArray(report?.hops) ? report.hops : [];
  const chain = Array.isArray(report?.sanitization?.unwrappedChain)
    ? report.sanitization.unwrappedChain
    : [];
  const removedParams = report?.sanitization?.removedParamsCount ?? 0;

  return (
    <div className="w-[400px] min-h-[340px] bg-slate-950 text-slate-100 p-4 font-sans text-sm relative">
      <div className="flex items-center justify-between mb-3">
        <h1 className="font-bold text-base tracking-tight">EscudoLink Pessoal</h1>
        <button
          type="button"
          onClick={() => setShowSettings((prev) => !prev)}
          className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs"
        >
          {showSettings ? 'Voltar' : 'Configurações'}
        </button>
      </div>

      {showSettings ? (
        <div className="space-y-3 bg-slate-900 p-3 rounded border border-slate-800">
          <div>
            <label className="block text-xs text-slate-300 mb-1">
              Chave da API do VirusTotal (salva localmente)
            </label>
            <input
              type="password"
              value={vtApiKey}
              onChange={(e) => setVtApiKey(e.target.value)}
              placeholder="Cole sua API key aqui"
              className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100 text-xs"
            />
          </div>

          <div className="pt-2 border-t border-slate-800 space-y-2.5">
            <div>
              <label className="block text-xs text-slate-300 mb-1">
                Provedor de screenshot isolado
              </label>
              <select
                value={screenshotProvider}
                onChange={(e) =>
                  setScreenshotProvider(e.target.value as ScreenshotProviderId)
                }
                className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100 text-xs"
              >
                <option value="screenshotrender">ScreenshotRender (síncrono)</option>
                <option value="urlscan">urlscan.io (assíncrono)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">
                API key — ScreenshotRender
              </label>
              <input
                type="password"
                value={screenshotRenderKey}
                onChange={(e) => setScreenshotRenderKey(e.target.value)}
                placeholder="Chave do ScreenshotRender"
                className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">
                API key — urlscan.io
              </label>
              <input
                type="password"
                value={urlscanApiKey}
                onChange={(e) => setUrlscanApiKey(e.target.value)}
                placeholder="Chave do urlscan.io"
                className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100 text-xs"
              />
            </div>

            <label className="flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={screenshotFallbackEnabled}
                onChange={(e) => setScreenshotFallbackEnabled(e.target.checked)}
                className="rounded border-slate-700 bg-slate-950"
              />
              Alternar automaticamente para o outro provedor se faltar crédito/limite
            </label>
          </div>

          <div>
            <label className="block text-xs text-slate-300 mb-1">
              Whitelist de domínios (1 por linha — sem sanitização)
            </label>
            <textarea
              rows={4}
              value={whitelistText}
              onChange={(e) => setWhitelistText(e.target.value)}
              placeholder={'exemplo.com.br\nmeusistema.local'}
              className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100 text-xs font-mono"
            />
          </div>

          <button
            type="button"
            onClick={handleSaveSettings}
            className="w-full py-1.5 rounded bg-sky-600 hover:bg-sky-500 font-medium text-xs"
          >
            Salvar configurações
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex gap-2">
            <input
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://exemplo.com"
              className="flex-1 px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-slate-100 text-xs"
            />
            <button
              type="button"
              disabled={loading || auditing}
              onClick={() => handleAnalyze(false)}
              className="px-3 py-1.5 rounded bg-sky-600 hover:bg-sky-500 disabled:opacity-50 font-medium text-xs"
            >
              {loading ? 'Analisando...' : 'Verificar'}
            </button>
          </div>

          <div className="p-2.5 rounded bg-slate-900 border border-slate-800 text-xs space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-300 font-medium">Relatório de favoritos</span>
              <button
                type="button"
                disabled={loading}
                onClick={handleAuditBookmarks}
                className={`px-2.5 py-1 rounded font-medium disabled:opacity-50 ${
                  auditing
                    ? 'bg-amber-700 hover:bg-amber-600 text-amber-50'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-100'
                }`}
              >
                {auditing ? 'Cancelar e baixar' : 'Auditar favoritos (.md)'}
              </button>
            </div>

            <div className="space-y-1.5">
              <select
                value={selectedFolderId}
                disabled={auditing}
                onChange={(e) => setSelectedFolderId(e.target.value)}
                className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100 text-[11px] disabled:opacity-50"
              >
                <option value="">Todos os favoritos</option>
                {folders.map((folder) => (
                  <option key={folder.id} value={folder.id}>
                    {folder.path} ({includeSubfolders ? folder.totalCount : folder.directCount})
                  </option>
                ))}
              </select>

              {selectedFolderId && (
                <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeSubfolders}
                    disabled={auditing}
                    onChange={(e) => setIncludeSubfolders(e.target.checked)}
                    className="rounded border-slate-700 bg-slate-950"
                  />
                  Incluir subpastas
                </label>
              )}
            </div>

            {auditProgress && (
              <div className="text-[11px] text-slate-400 space-y-0.5">
                <div>
                  Progresso: <strong className="text-slate-200">{auditProgress.done}/{auditProgress.total}</strong> · Alertas:{' '}
                  <strong className="text-amber-300">{auditProgress.flagged}</strong>
                </div>
                {auditProgress.currentUrl && (
                  <div className="truncate font-mono text-slate-500">
                    {auditProgress.currentUrl}
                  </div>
                )}
              </div>
            )}

            {auditSummary && (
              <div className="text-[11px] text-emerald-300">{auditSummary}</div>
            )}
          </div>

          {report && (
            <div className="flex items-center justify-between text-xs">
              <button
                type="button"
                disabled={loading || auditing}
                onClick={() => handleAnalyze(true)}
                className="text-sky-400 hover:underline disabled:opacity-50"
              >
                Forçar nova análise (ignorar cache)
              </button>
              {report.fromCache && (
                <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                  Cache 24h
                </span>
              )}
            </div>
          )}

          {errorMsg && (
            <div className="p-2.5 rounded bg-red-950/80 border border-red-800 text-red-200 text-xs">
              {errorMsg}
            </div>
          )}

          {report && (
            <div className="space-y-2.5">
              <div className={`p-2.5 rounded border text-xs font-semibold ${riskStyle}`}>
                {riskLabel}
              </div>

              <div className="flex gap-2 border-b border-slate-800 pb-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => setResultTab('overview')}
                  className={`px-2 py-1 rounded ${
                    resultTab === 'overview'
                      ? 'bg-slate-800 text-slate-100 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Resumo & Print
                </button>
                <button
                  type="button"
                  onClick={() => setResultTab('chain')}
                  className={`px-2 py-1 rounded ${
                    resultTab === 'chain'
                      ? 'bg-slate-800 text-slate-100 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Sanitização & Saltos ({hops.length})
                </button>
              </div>

              {resultTab === 'overview' ? (
                <div className="space-y-2.5">
                  <div className="p-2.5 rounded bg-slate-900 border border-slate-800 text-xs space-y-1">
                    <div>
                      <span className="text-slate-400">URL original: </span>
                      <span className="break-all">{report?.originalUrl ?? url}</span>
                    </div>
                    <div>
                      <span className="text-slate-400">Destino final: </span>
                      <span className="break-all">{report?.finalUrl ?? url}</span>
                    </div>
                    <div>
                      <span className="text-slate-400">Domínio: </span>
                      <span>{report?.rdap?.domain ?? 'Não identificado'}</span>
                    </div>
                    <div>
                      <span className="text-slate-400">Idade do domínio: </span>
                      <span>
                        {typeof report?.rdap?.ageDays === 'number'
                          ? `${report.rdap.ageDays} dia(s)${report?.rdap?.isNew ? ' (Recente < 30d)' : ''}`
                          : 'Indisponível'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400">VirusTotal: </span>
                      <span>
                        {report?.vt?.status === 'ok'
                          ? `${report?.vt?.malicious ?? 0} malicioso(s), ${report?.vt?.suspicious ?? 0} suspeito(s), ${report?.vt?.harmless ?? 0} limpo(s)`
                          : report?.vt?.message || report?.vt?.status || 'Sem dados'}
                      </span>
                    </div>
                  </div>

                  <div className="p-2.5 rounded bg-slate-900 border border-slate-800 text-xs space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-300">
                        Screenshot isolado
                        {screenshot?.provider ? ` (${screenshot.provider})` : ''}
                      </span>
                      <button
                        type="button"
                        disabled={screenshotLoading || loading}
                        onClick={() => handleCaptureScreenshot(Boolean(screenshot))}
                        className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-100"
                      >
                        {screenshotLoading
                          ? 'Capturando...'
                          : screenshot
                            ? 'Atualizar print'
                            : 'Gerar print isolado'}
                      </button>
                    </div>

                    {screenshot?.imageUrl ? (
                      <button
                        type="button"
                        onClick={() => {
                          setZoomScale(1);
                          setZoomOpen(true);
                        }}
                        className="block w-full overflow-hidden rounded border border-slate-700 text-left"
                        title="Clique para ampliar"
                      >
                        <img
                          src={screenshot.imageUrl}
                          alt="Preview isolado do destino"
                          className="max-h-40 w-full object-cover"
                        />
                        <div className="bg-slate-950/90 px-2 py-1 text-[11px] text-sky-400">
                          Clique na imagem para ampliar
                        </div>
                      </button>
                    ) : (
                      <div className="text-[11px] text-slate-400">
                        Nenhum print gerado para este destino ainda.
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="p-2.5 rounded bg-slate-900 border border-slate-800 text-xs space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-300">Sanitização</span>
                      <span className="text-slate-400">
                        Trackers removidos:{' '}
                        <strong className="text-slate-200">-{removedParams}</strong>
                      </span>
                    </div>
                    <div className="text-slate-400">
                      Desaninhamento:{' '}
                      <span className="text-slate-200">
                        {report?.sanitization?.wasUnwrapped ? 'Sim' : 'Não'} (profundidade{' '}
                        {chain.length})
                      </span>
                    </div>
                    {chain.length > 0 && (
                      <ul className="space-y-1 pt-1 border-t border-slate-800">
                        {chain.map((step, idx) => (
                          <li
                            key={`${step}-${idx}`}
                            className="break-all text-slate-300 font-mono text-[11px]"
                          >
                            <span className="text-slate-500">{idx + 1}.</span> {step}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="p-2.5 rounded bg-slate-900 border border-slate-800 text-xs space-y-1">
                    <div className="font-semibold text-slate-300">
                      Caminho / Saltos ({hops.length})
                    </div>
                    {hops.length === 0 ? (
                      <div className="text-slate-400">Nenhum salto registrado.</div>
                    ) : (
                      <ul className="space-y-1">
                        {hops.map((hop, idx) => (
                          <li
                            key={`${hop?.url ?? 'hop'}-${idx}`}
                            className="break-all text-slate-300"
                          >
                            <span className="text-slate-500">{idx + 1}.</span> [
                            {hop?.status ?? 0} / {hop?.type ?? 'final'}] {hop?.url ?? ''}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {zoomOpen && screenshot?.imageUrl && (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-black/95 p-3"
          onClick={() => setZoomOpen(false)}
        >
          <div
            className="mb-2 flex items-center justify-between text-xs text-slate-100"
            onClick={(e) => e.stopPropagation()}
          >
            <span>Print ({screenshot.provider})</span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setZoomScale((s) => (s === 1 ? 2 : 1))}
                className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700"
              >
                {zoomScale === 1 ? 'Zoom 2x' : 'Ajustar'}
              </button>
              <button
                type="button"
                onClick={() => setZoomOpen(false)}
                className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700"
              >
                Fechar
              </button>
            </div>
          </div>
          <div
            className="flex-1 overflow-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={screenshot.imageUrl}
              alt="Screenshot ampliado"
              style={{ width: zoomScale === 2 ? '200%' : '100%' }}
              className="mx-auto h-auto rounded"
            />
          </div>
        </div>
      )}
    </div>
  );
}