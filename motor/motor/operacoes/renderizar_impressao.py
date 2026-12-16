"""Renderizacao nativa rapida de PDF para impressao (estilo Adobe).

Em vez de rasterizar pagina por pagina em JavaScript (pdf.js a 600 DPI) e
mandar megabytes de JPEG pelo IPC do Tauri, o PyMuPDF desenha cada folha
diretamente em C++ na pasta temporaria da sessao de impressao — 5x a 10x mais
rapido e com baixo uso de memoria.
"""

from __future__ import annotations

import os
from typing import Any, Dict

import pymupdf

from ..documento import abrir
from ..protocolo import ErroDoUsuario, Pedido

PAPEIS_MM = {
    "A3": (297.0, 420.0),
    "A4": (210.0, 297.0),
    "A5": (148.0, 210.0),
    "Letter": (215.9, 279.4),
    "Legal": (215.9, 355.6),
    "Tabloid": (279.4, 431.8),
    "10x15": (100.0, 150.0),
    "13x18": (130.0, 180.0),
    "15x20": (150.0, 200.0),
}


def _medida_papel_mm(papel: str) -> tuple[float, float]:
    if papel.startswith("driver:"):
        partes = papel.split(":")
        if len(partes) >= 4:
            try:
                return float(partes[2]), float(partes[3])
            except ValueError:
                pass
    return PAPEIS_MM.get(papel, PAPEIS_MM["A4"])


def renderizar_impressao(pedido: Pedido) -> Dict[str, Any]:
    if not pedido.arquivos:
        raise ErroDoUsuario("nenhum PDF para imprimir")

    pasta_saida = str(pedido.opcao("pastaSaida", ""))
    if not pasta_saida:
        pasta_saida = os.path.join(os.path.dirname(os.path.abspath(pedido.arquivos[0])), "folhas-impressao")
        os.makedirs(pasta_saida, exist_ok=True)
    elif not os.path.isdir(pasta_saida):
        raise ErroDoUsuario("pasta de sessao de impressao invalida")

    papel = str(pedido.opcao("papel", "A4"))
    dpi = max(100, min(1200, int(pedido.opcao("dpi", 300))))
    orientacao = str(pedido.opcao("orientacao", "auto"))
    escala_modo = str(pedido.opcao("escala", "pagina"))
    escala_pct = max(10.0, min(400.0, float(pedido.opcao("escalaPorcento", 100))))
    colorido = bool(pedido.opcao("colorido", True))
    subconjunto = str(pedido.opcao("subconjunto", "todas"))
    inverter = bool(pedido.opcao("inverterOrdem", False))
    lote_inicio = max(1, int(pedido.opcao("loteInicio", 1)))
    lote_fim = int(pedido.opcao("loteFim", 0))

    papel_l_mm, papel_a_mm = _medida_papel_mm(papel)
    entrada = abrir(pedido.arquivos[0], pedido.senha(0))
    try:
        indices = list(range(entrada.page_count))
        if subconjunto == "impares":
            indices = [i for i in indices if (i + 1) % 2 == 1]
        elif subconjunto == "pares":
            indices = [i for i in indices if (i + 1) % 2 == 0]
        if inverter:
            indices.reverse()

        if not indices:
            raise ErroDoUsuario("nenhuma pagina selecionada para imprimir")

        colorspace = pymupdf.csRGB if colorido else pymupdf.csGRAY
        total = len(indices)
        fim = min(total, lote_fim) if lote_fim > 0 else total
        faixa_lote = indices[lote_inicio - 1 : fim]
        gerados: list[str] = []

        for desloc, idx in enumerate(faixa_lote):
            seq = lote_inicio + desloc
            pedido.andamento(seq / total, f"Processando página {seq} de {total}")
            pag = entrada[idx]
            rect = pag.rect
            arte_l_mm = rect.width * 25.4 / 72.0
            arte_a_mm = rect.height * 25.4 / 72.0

            if orientacao == "paisagem":
                deitada = True
            elif orientacao == "retrato":
                deitada = False
            else:
                deitada = arte_l_mm > arte_a_mm

            folha_l_mm = max(papel_l_mm, papel_a_mm) if deitada else min(papel_l_mm, papel_a_mm)
            folha_a_mm = min(papel_l_mm, papel_a_mm) if deitada else max(papel_l_mm, papel_a_mm)

            folha_l_pt = folha_l_mm * 72.0 / 25.4
            folha_a_pt = folha_a_mm * 72.0 / 25.4

            if escala_modo == "original":
                fator = 1.0
            elif escala_modo == "reduzir":
                fator = min(1.0, folha_l_pt / max(1.0, rect.width), folha_a_pt / max(1.0, rect.height))
            elif escala_modo == "porcento":
                fator = escala_pct / 100.0
            elif escala_modo == "preencher":
                fator = max(folha_l_pt / max(1.0, rect.width), folha_a_pt / max(1.0, rect.height))
            else:
                fator = min(folha_l_pt / max(1.0, rect.width), folha_a_pt / max(1.0, rect.height))

            # Monta folha temporaria na medida exata do papel e rasteriza em C++
            temp_doc = pymupdf.open()
            try:
                folha_pag = temp_doc.new_page(width=folha_l_pt, height=folha_a_pt)
                dw = rect.width * fator
                dh = rect.height * fator
                x0 = (folha_l_pt - dw) / 2.0
                y0 = (folha_a_pt - dh) / 2.0
                folha_pag.show_pdf_page(pymupdf.Rect(x0, y0, x0 + dw, y0 + dh), entrada, idx)

                matriz = pymupdf.Matrix(dpi / 72.0, dpi / 72.0)
                pix = folha_pag.get_pixmap(matrix=matriz, colorspace=colorspace, alpha=False)
                destino = os.path.join(pasta_saida, f"{seq:04d}.jpg")
                with open(destino, "wb") as arq:
                    arq.write(pix.tobytes("jpeg", jpg_quality=92))
                gerados.append(destino)
            finally:
                temp_doc.close()

        pedido.andamento(1.0, f"Lote pronto ({len(gerados)} de {total} páginas)")
        return {"folhas": total, "lote": len(gerados), "arquivos": gerados}
    finally:
        entrada.close()
