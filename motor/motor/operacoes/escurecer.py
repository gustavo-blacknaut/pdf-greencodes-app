"""Escurecer PDF e digitalizacoes apagadas usando LUT em C (bytes.translate).

Preserva o fundo branco do papel enquanto reforca texto claro, notas fiscais
desbotadas e copias fracas. `bytes.translate` roda em C puro no CPython,
entao processar dezenas de paginas a 200-300 DPI leva poucos segundos.
"""

from __future__ import annotations

import os
from typing import Any, Dict

import pymupdf

from ..documento import abrir, nome_com_sufixo, salvar
from ..protocolo import ErroDoUsuario, Pedido


def _montar_lut(intensidade: float, ponto_preto: float, proteger_branco: bool, modo: str) -> bytes:
    forc = max(0.0, min(100.0, intensidade)) / 100.0
    preto = max(0.0, min(80.0, ponto_preto)) / 255.0 * 1.4
    gamma = 1.0 + forc * 2.4
    corte_branco = (0.90 - forc * 0.08) if proteger_branco else 1.0

    tabela = bytearray(256)
    for i in range(256):
        v = i / 255.0
        if proteger_branco and v >= corte_branco:
            t = (v - corte_branco) / max(0.001, 1.0 - corte_branco)
            base = (max(0.0, v - preto) / max(0.05, 1.0 - preto)) ** gamma
            out = base + (1.0 - base) * (t ** 0.75)
        else:
            norm = max(0.0, v - preto) / max(0.05, 1.0 - preto)
            out = norm ** gamma

        if modo == "preto":
            if out > 0.84:
                out = 1.0
            elif out < 0.35:
                out = 0.0
            else:
                out = (out - 0.35) / 0.49

        tabela[i] = max(0, min(255, round(out * 255.0)))
    return bytes(tabela)


def escurecer_pdf(pedido: Pedido) -> Dict[str, Any]:
    if not pedido.arquivos:
        raise ErroDoUsuario("nenhum arquivo escolhido")

    origem = pedido.arquivos[0]
    senha = pedido.senha(0)
    intensidade = float(pedido.opcao("intensidade", 55))
    ponto_preto = float(pedido.opcao("pontoPreto", 15))
    proteger_branco = bool(pedido.opcao("protegerBranco", True))
    modo = str(pedido.opcao("modo", "cor"))
    dpi = max(72, min(400, int(pedido.opcao("dpi", 200))))

    lut = _montar_lut(intensidade, ponto_preto, proteger_branco, modo)
    cinza = modo in ("cinza", "preto")
    colorspace = pymupdf.csGRAY if cinza else pymupdf.csRGB

    entrada = abrir(origem, senha)
    saida = pymupdf.open()
    try:
        total = entrada.page_count
        matriz = pymupdf.Matrix(dpi / 72.0, dpi / 72.0)

        for idx in range(total):
            pedido.andamento(idx / max(1, total), f"Escurecendo pagina {idx + 1} de {total}")
            pag = entrada[idx]
            pix = pag.get_pixmap(matrix=matriz, colorspace=colorspace, alpha=False)
            amostras = pix.samples.translate(lut)
            pix_novo = pymupdf.Pixmap(colorspace, pix.width, pix.height, amostras, False)
            jpg = pix_novo.tobytes("jpeg", jpg_quality=88)

            nova = saida.new_page(width=pag.rect.width, height=pag.rect.height)
            nova.insert_image(nova.rect, stream=jpg)

        destino = pedido.saida or nome_com_sufixo(origem, "escurecido")
        bytes_saida = salvar(saida, destino, senha, comprimir=False, rapido=True)
        pedido.andamento(1.0)
        return {"arquivo": destino, "paginas": total, "bytes": bytes_saida}
    finally:
        saida.close()
        entrada.close()
