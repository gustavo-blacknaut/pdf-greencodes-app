"""Acoes do motor para conversao Word <-> PDF em alta fidelidade."""

from __future__ import annotations

import os
import shutil
from typing import Any, Dict

import pymupdf

from ..documento import nome_com_sufixo
from ..protocolo import ErroDoUsuario, Pedido
from ..word import converter_pdf_para_word, converter_word


def word_para_pdf(pedido: Pedido) -> Dict[str, Any]:
    if not pedido.arquivos:
        raise ErroDoUsuario("nenhum arquivo Word escolhido")
    origem = pedido.arquivos[0]
    pedido.andamento(0.2, f"Convertendo {os.path.basename(origem)} em PDF...")
    gerado = converter_word(origem)
    destino = pedido.saida or nome_com_sufixo(origem, "convertido", ".pdf")
    if os.path.abspath(gerado) != os.path.abspath(destino):
        shutil.move(gerado, destino)
    with pymupdf.open(destino) as doc:
        paginas = doc.page_count
    pedido.andamento(1.0)
    return {
        "arquivo": destino,
        "paginas": paginas,
        "bytes": os.path.getsize(destino),
        "notas": ["Convertido mantendo fontes, tabelas, imagens e formatação original do Word."],
    }


def pdf_para_word(pedido: Pedido) -> Dict[str, Any]:
    if not pedido.arquivos:
        raise ErroDoUsuario("nenhum PDF escolhido")
    origem = pedido.arquivos[0]
    pedido.andamento(0.2, f"Convertendo {os.path.basename(origem)} para Word (.docx)...")
    destino = pedido.saida or nome_com_sufixo(origem, "editavel", ".docx")
    _, notas = converter_pdf_para_word(origem, destino)
    with pymupdf.open(origem) as doc:
        paginas = doc.page_count
    pedido.andamento(1.0)
    return {
        "arquivo": destino,
        "paginas": paginas,
        "bytes": os.path.getsize(destino),
        "notas": notas,
    }
