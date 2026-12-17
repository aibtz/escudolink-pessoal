import React, { useEffect, useState } from 'react';
import type { AnalysisReport } from '@/utils/analyzer';

export default function App() {
  const [url, setUrl] = useState('');
  const [vtApiKey, setVtApiKey] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [report, setReport] = useState<AnalysisReport | null>(null);

  useEffect(() => {
    chrome.storage.local.get(['vtApiKey', 'pendingUrl'], (res) => {
      if (typeof res?.vtApiKey === 'string') {
        setVtApiKey(res.vtApiKey);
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
    });
  }, []);

  function handleSaveKey() {
    chrome.storage.local.set({ vtApiKey: vtApiKey.trim() }, () => {
      setShowSettings(false);
    });
  }

  async function handleAnalyze(forceRefresh = false) {
    const clean = url.trim();
    if (!clean) {
      setErrorMsg('Informe uma URL válida para analisar.');
      return;
    }

    setLoading(true);
    setErrorMsg(null);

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

  return (
    <div className="w-[380px] min-h-[320px] bg-slate-950 text-slate-100 p-4 font-sans text-sm">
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
          <label className="block text-xs text-slate-300">
            Chave da API do VirusTotal (salva localmente)
          </label>
          <input
            type="password"
            value={vtApiKey}
            onChange={(e) => setVtApiKey(e.target.value)}
            placeholder="Cole sua API key aqui"
            className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100 text-xs"
          />
          <button
            type="button"
            onClick={handleSaveKey}
            className="w-full py-1.5 rounded bg-sky-600 hover:bg-sky-500 font-medium text-xs"
          >
            Salvar chave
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
              disabled={loading}
              onClick={() => handleAnalyze(false)}
              className="px-3 py-1.5 rounded bg-sky-600 hover:bg-sky-500 disabled:opacity-50 font-medium text-xs"
            >
              {loading ? 'Analisando...' : 'Verificar'}
            </button>
          </div>

          {report && (
            <button
              type="button"
              disabled={loading}
              onClick={() => handleAnalyze(true)}
              className="text-xs text-sky-400 hover:underline disabled:opacity-50"
            >
              Forçar nova análise (ignorar cache)
            </button>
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

              <div className="p-2.5 rounded bg-slate-900 border border-slate-800 text-xs space-y-1">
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

              <div className="p-2.5 rounded bg-slate-900 border border-slate-800 text-xs space-y-1">
                <div className="font-semibold text-slate-300">
                  Caminho / Saltos ({hops.length})
                </div>
                {hops.length === 0 ? (
                  <div className="text-slate-400">Nenhum salto registrado.</div>
                ) : (
                  <ul className="space-y-1">
                    {hops.map((hop, idx) => (
                      <li key={`${hop?.url ?? 'hop'}-${idx}`} className="break-all text-slate-300">
                        <span className="text-slate-500">{idx + 1}.</span> [{hop?.status ?? 0} / {hop?.type ?? 'final'}] {hop?.url ?? ''}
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
  );
}