'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ArrowLeft, BarChart3, Columns2, Download, Loader2, RefreshCw, RotateCcw } from 'lucide-react';
import {
  instalarAtualizacao,
  verificarAtualizacao,
  versaoDoAplicativo,
  type InfoAtualizacao,
} from '@/lib/desktop';
import { resetarTudo } from '@/lib/resetar';
import { PainelDeAtividade } from './PainelDeAtividade';
import { EDICAO_OPUS, NOME_DA_EDICAO, NOME_DO_APP } from '@/lib/edicao';
import { cx } from '@/lib/utils';

export function AppBar() {
  const pathname = usePathname();
  const router = useRouter();
  const [versao, setVersao] = useState('');
  const [confirmando, setConfirmando] = useState(false);

  // Estado do botão Atualizar (única ação que acessa a internet)
  const [verificando, setVerificando] = useState(false);
  const [instalando, setInstalando] = useState(false);
  const [infoAtt, setInfoAtt] = useState<InfoAtualizacao | null>(null);
  const [msgAtt, setMsgAtt] = useState('');

  const naHome = pathname === '/app' || pathname === '/app/';

  useEffect(() => {
    void versaoDoAplicativo().then(setVersao);
  }, []);

  useEffect(() => {
    if (!confirmando) return;
    const prazo = setTimeout(() => setConfirmando(false), 4000);
    return () => clearTimeout(prazo);
  }, [confirmando]);

  useEffect(() => {
    if (!msgAtt) return;
    const t = setTimeout(() => setMsgAtt(''), 5000);
    return () => clearTimeout(t);
  }, [msgAtt]);

  async function checarAtualizacao() {
    if (verificando || instalando) return;
    setVerificando(true);
    setMsgAtt('');
    try {
      const info = await verificarAtualizacao();
      if (!info) {
        setMsgAtt('Atualização disponível no aplicativo desktop.');
        return;
      }
      setInfoAtt(info);
      if (!info.disponivel) {
        setMsgAtt(`Você já está na última versão (v${info.atual}).`);
      }
    } catch (e) {
      setMsgAtt(e instanceof Error ? e.message : 'Sem conexão com a internet.');
    } finally {
      setVerificando(false);
    }
  }

  async function baixarAtualizacao() {
    if (!infoAtt?.download || instalando) return;
    setInstalando(true);
    try {
      await instalarAtualizacao(infoAtt.download);
      setMsgAtt('Instalador iniciado! Siga as instruções na tela.');
      setInfoAtt(null);
    } catch (e) {
      setMsgAtt(e instanceof Error ? e.message : 'Falha ao baixar atualização.');
    } finally {
      setInstalando(false);
    }
  }

  return (
    <header className="sticky top-0 z-40 border-b border-line/80 bg-bg/95 backdrop-blur-sm">
      <div className="mx-auto flex min-h-14 max-w-[1440px] flex-wrap items-center gap-2 px-4 py-1.5 sm:px-6">
        {!naHome && (
          <button
            type="button"
            onClick={() => router.push('/app')}
            className="btn-ghost px-2.5 py-1.5 text-xs font-medium"
            title="Voltar para todas as ferramentas"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Ferramentas</span>
          </button>
        )}

        <Link href="/app" className="flex items-center gap-2.5" title="Início">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-128.png" alt="" className="h-7 w-7 shrink-0 rounded-lg" />
          <span className="text-[15px] font-semibold tracking-tight">{NOME_DO_APP}</span>
        </Link>
        {(versao || EDICAO_OPUS) && (
          <span className="rounded-md border border-line bg-surface px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-muted">
            {NOME_DA_EDICAO || `v${versao}`}
          </span>
        )}

        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <Link
            href="/app/dividir-tela"
            className={cx(
              'btn-ghost px-2.5 py-1.5 text-xs font-medium',
              pathname.startsWith('/app/dividir-tela') && 'border-brand/60 bg-brand/10 text-brand',
            )}
            title="Abrir duas ferramentas lado a lado"
          >
            <Columns2 className="h-4 w-4" />
            <span className="hidden md:inline">Dividir Tela</span>
          </Link>

          {infoAtt?.disponivel ? (
            <button
              type="button"
              disabled={instalando}
              onClick={() => void baixarAtualizacao()}
              className="btn-primary px-2.5 py-1.5 text-xs"
            >
              {instalando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
              Instalar v{infoAtt.remota}
            </button>
          ) : (
            <button
              type="button"
              disabled={verificando}
              onClick={() => void checarAtualizacao()}
              className="btn-ghost px-2.5 py-1.5 text-xs font-medium"
              title="Verificar atualizações (única ação que usa internet)"
            >
              {verificando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">Atualizar</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => (confirmando ? resetarTudo() : setConfirmando(true))}
            className="btn-ghost px-2.5 py-1.5 text-xs font-medium"
            title="Limpar arquivos e restaurar padrões"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">{confirmando ? 'Confirmar reset?' : 'Resetar'}</span>
          </button>

          <Link href="/app/uso" className="btn-ghost px-2.5 py-1.5 text-xs font-medium" title="Estatísticas de uso local">
            <BarChart3 className="h-4 w-4" />
            <span className="hidden lg:inline">Uso</span>
          </Link>
          <PainelDeAtividade />
        </div>
      </div>
      {msgAtt && (
        <div className="border-t border-line/60 bg-surface px-4 py-1.5 text-center text-xs text-brand">
          {msgAtt}
        </div>
      )}
    </header>
  );
}
