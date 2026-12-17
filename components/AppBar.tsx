'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ArrowLeft, BarChart3, Columns2, Download, Loader2, RefreshCw, RotateCcw } from 'lucide-react';
import {
  instalarAtualizacao,
  verificarAtualizacao,
  type InfoAtualizacao,
} from '@/lib/desktop';
import { resetarTudo } from '@/lib/resetar';
import { PainelDeAtividade } from './PainelDeAtividade';
import { NOME_DA_EDICAO, NOME_DO_APP } from '@/lib/edicao';
import { cx } from '@/lib/utils';

export function AppBar() {
  const pathname = usePathname();
  const router = useRouter();
  const [confirmando, setConfirmando] = useState(false);

  // Estado do botão Atualizar (única ação que acessa a internet)
  const [verificando, setVerificando] = useState(false);
  const [instalando, setInstalando] = useState(false);
  const [infoAtt, setInfoAtt] = useState<InfoAtualizacao | null>(null);
  const [msgAtt, setMsgAtt] = useState('');

  const naHome = pathname === '/app' || pathname === '/app/';

  useEffect(() => {
    if (!confirmando) return;
    const prazo = setTimeout(() => setConfirmando(false), 4000);
    return () => clearTimeout(prazo);
  }, [confirmando]);

  useEffect(() => {
    if (!msgAtt) return;
    const t = setTimeout(() => setMsgAtt(''), 6000);
    return () => clearTimeout(t);
  }, [msgAtt]);

  async function checarAtualizacao() {
    if (verificando || instalando) return;
    setVerificando(true);
    setMsgAtt('');
    try {
      const info = await verificarAtualizacao();
      if (!info) {
        setMsgAtt(`Versão ${NOME_DA_EDICAO} ativa. A atualização automática funciona no aplicativo instalado.`);
        return;
      }
      setInfoAtt(info);
      if (!info.disponivel) {
        setMsgAtt(`Você já está na versão mais recente (${NOME_DA_EDICAO}).`);
      }
    } catch (e) {
      setMsgAtt(
        e instanceof Error
          ? e.message
          : 'Sem conexão com a internet. Todas as ferramentas continuam funcionando normalmente no seu computador.',
      );
    } finally {
      setVerificando(false);
    }
  }

  async function baixarAtualizacao() {
    if (!infoAtt?.download || instalando) return;
    setInstalando(true);
    try {
      await instalarAtualizacao(infoAtt.download);
      setMsgAtt('Instalador iniciado. O aplicativo será reiniciado para concluir a atualização.');
      setInfoAtt(null);
    } catch (e) {
      setMsgAtt(e instanceof Error ? e.message : 'Falha ao baixar atualização.');
    } finally {
      setInstalando(false);
    }
  }

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-surface/95 backdrop-blur-md">
      <div className="mx-auto flex min-h-14 max-w-[1440px] flex-wrap items-center gap-2.5 px-4 py-2 sm:px-6">
        {!naHome && (
          <button
            type="button"
            onClick={() => router.push('/app')}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line bg-elevated/80 px-3 text-xs font-medium text-ink transition hover:border-brand/50 hover:bg-elevated"
            title="Voltar para todas as ferramentas"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-brand" />
            <span>Voltar</span>
          </button>
        )}

        <Link href="/app" className="flex items-center gap-2.5" title="Início">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-128.png" alt="" className="h-7 w-7 shrink-0 rounded-lg ring-1 ring-white/10" />
          <span className="text-[15px] font-semibold tracking-tight text-ink">{NOME_DO_APP}</span>
        </Link>

        <span className="rounded-md border border-brand/30 bg-brand/10 px-2 py-0.5 text-[11px] font-semibold tracking-wide text-brand">
          {NOME_DA_EDICAO}
        </span>

        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <Link
            href="/app/dividir-tela"
            className={cx(
              'inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition',
              pathname.startsWith('/app/dividir-tela')
                ? 'border-brand/50 bg-brand/15 text-brand'
                : 'border-line bg-elevated/50 text-ink hover:border-brand/40 hover:bg-elevated',
            )}
            title="Trabalhar com duas ferramentas ao mesmo tempo"
          >
            <Columns2 className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Dividir Tela</span>
          </Link>

          {infoAtt?.disponivel ? (
            <button
              type="button"
              disabled={instalando}
              onClick={() => void baixarAtualizacao()}
              className="btn-primary h-9 px-3 py-0 text-xs"
            >
              {instalando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
              <span>Instalar atualização</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={verificando}
              onClick={() => void checarAtualizacao()}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-brand/35 bg-brand/10 px-3 text-xs font-medium text-brand transition hover:border-brand/60 hover:bg-brand/15 disabled:opacity-50"
              title="Verificar e baixar atualizações do aplicativo (única função que usa internet)"
            >
              {verificando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              <span>Atualizar</span>
            </button>
          )}

          <Link
            href="/app/uso"
            className={cx(
              'inline-flex h-9 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium transition',
              pathname.startsWith('/app/uso')
                ? 'border-brand/50 bg-brand/15 text-brand'
                : 'border-line bg-elevated/50 text-muted hover:bg-elevated hover:text-ink',
            )}
            title="Estatísticas locais de uso"
          >
            <BarChart3 className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Uso</span>
          </Link>

          <PainelDeAtividade />

          <button
            type="button"
            onClick={() => (confirmando ? resetarTudo() : setConfirmando(true))}
            className={cx(
              'inline-flex h-9 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium transition',
              confirmando
                ? 'border-rose-500/50 bg-rose-500/10 text-rose-400'
                : 'border-line bg-elevated/50 text-muted hover:bg-elevated hover:text-ink',
            )}
            title="Limpar arquivos abertos e restaurar configurações padrão"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">{confirmando ? 'Confirmar?' : 'Resetar'}</span>
          </button>
        </div>
      </div>

      {msgAtt && (
        <div className="border-t border-line bg-elevated/90 px-4 py-2 text-center text-xs font-medium text-ink">
          {msgAtt}
        </div>
      )}
    </header>
  );
}
