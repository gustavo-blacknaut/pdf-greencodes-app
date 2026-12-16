"""Conversor nativo e 100% offline de .docx para PDF (sem Microsoft Word).

Le o OOXML interno do .docx (paragrafos, titulos, negrito, italico, sublinhado,
tachado, tamanhos, cores, alinhamento, listas, tabelas e imagens embutidas),
monta HTML/CSS limpo e pagina diretamente com `pymupdf.Story` em C++.
"""

from __future__ import annotations

import base64
import html
import os
import zipfile
import xml.etree.ElementTree as ET
from typing import Dict, List, Tuple

import pymupdf

from .protocolo import ErroDoUsuario

NS_W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
NS_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
NS_A = "http://schemas.openxmlformats.org/drawingml/2006/main"
NS_WP = "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
NS_REL = "http://schemas.openxmlformats.org/package/2006/relationships"


def _w(tag: str) -> str:
    return f"{{{NS_W}}}{tag}"


def _attr(elem: ET.Element | None, nome: str) -> str | None:
    if elem is None:
        return None
    return elem.attrib.get(_w(nome)) or elem.attrib.get(nome)


def _carregar_relacoes_midia(zf: zipfile.ZipFile) -> Dict[str, Tuple[str, str]]:
    """Mapa rId -> (mime, base64) das imagens embutidas no .docx."""
    mapa: Dict[str, Tuple[str, str]] = {}
    rels_path = "word/_rels/document.xml.rels"
    if rels_path not in zf.namelist():
        return mapa
    raiz = ET.fromstring(zf.read(rels_path))
    for rel in raiz.findall(f"{{{NS_REL}}}Relationship"):
        rid = rel.attrib.get("Id", "")
        alvo = rel.attrib.get("Target", "")
        if not rid or not alvo:
            continue
        caminho_zip = alvo.lstrip("/")
        if not caminho_zip.startswith("word/"):
            caminho_zip = f"word/{caminho_zip}"
        if caminho_zip not in zf.namelist():
            continue
        ext = os.path.splitext(caminho_zip)[1].lower().lstrip(".")
        mime = {
            "png": "image/png",
            "jpg": "image/jpeg",
            "jpeg": "image/jpeg",
            "gif": "image/gif",
            "bmp": "image/bmp",
            "webp": "image/webp",
        }.get(ext)
        if not mime:
            continue
        b64 = base64.b64encode(zf.read(caminho_zip)).decode("ascii")
        mapa[rid] = (mime, b64)
    return mapa


def _render_run(run: ET.Element, midia: Dict[str, Tuple[str, str]]) -> str:
    rpr = run.find(_w("rPr"))
    estilos: List[str] = []
    if rpr is not None:
        b = rpr.find(_w("b"))
        if b is not None and _attr(b, "val") not in ("0", "false"):
            estilos.append("font-weight:bold")
        i = rpr.find(_w("i"))
        if i is not None and _attr(i, "val") not in ("0", "false"):
            estilos.append("font-style:italic")
        u = rpr.find(_w("u"))
        if u is not None and _attr(u, "val") not in ("none", "0", "false"):
            estilos.append("text-decoration:underline")
        strike = rpr.find(_w("strike"))
        if strike is not None and _attr(strike, "val") not in ("0", "false"):
            estilos.append("text-decoration:line-through")
        sz = rpr.find(_w("sz"))
        val_sz = _attr(sz, "val")
        if val_sz and val_sz.isdigit():
            pt = max(6.0, min(72.0, int(val_sz) / 2.0))
            estilos.append(f"font-size:{pt:.1f}pt")
        cor = rpr.find(_w("color"))
        val_cor = _attr(cor, "val")
        if val_cor and val_cor.lower() != "auto" and len(val_cor) == 6:
            estilos.append(f"color:#{val_cor}")

    partes: List[str] = []
    for filho in run:
        tag = filho.tag
        if tag == _w("t") and filho.text:
            partes.append(html.escape(filho.text))
        elif tag == _w("tab"):
            partes.append("&nbsp;&nbsp;&nbsp;&nbsp;")
        elif tag == _w("br"):
            if _attr(filho, "type") == "page":
                partes.append('<div style="page-break-before:always;"></div>')
            else:
                partes.append("<br/>")
        elif tag == _w("drawing"):
            blip = filho.find(f".//{{{NS_A}}}blip")
            if blip is not None:
                rid = blip.attrib.get(f"{{{NS_R}}}embed")
                if rid and rid in midia:
                    mime, b64 = midia[rid]
                    extent = filho.find(f".//{{{NS_WP}}}extent")
                    style_img = "max-width:100%;height:auto;"
                    if extent is not None and extent.attrib.get("cx"):
                        try:
                            w_pt = int(extent.attrib["cx"]) / 12700.0
                            style_img = f"width:{min(w_pt, 480):.1f}pt;max-width:100%;height:auto;"
                        except ValueError:
                            pass
                    partes.append(f'<img src="data:{mime};base64,{b64}" style="{style_img}"/>')

    conteudo = "".join(partes)
    if not conteudo:
        return ""
    if estilos:
        return f'<span style="{";".join(estilos)}">{conteudo}</span>'
    return conteudo


def _render_paragrafo(p: ET.Element, midia: Dict[str, Tuple[str, str]]) -> str:
    ppr = p.find(_w("pPr"))
    tag_html = "p"
    estilos: List[str] = []
    eh_lista = False

    if ppr is not None:
        pstyle = _attr(ppr.find(_w("pStyle")), "val") or ""
        low = pstyle.lower()
        if low in ("title", "titulo"):
            tag_html = "h1"
        elif low.startswith("heading1") or low.startswith("ttulo1") or low == "heading 1":
            tag_html = "h1"
        elif low.startswith("heading2") or low.startswith("ttulo2") or low == "heading 2":
            tag_html = "h2"
        elif low.startswith("heading3") or low.startswith("ttulo3") or low == "heading 3":
            tag_html = "h3"
        elif low.startswith("heading4"):
            tag_html = "h4"

        jc = _attr(ppr.find(_w("jc")), "val")
        if jc in ("center", "right", "left", "both"):
            estilos.append(f"text-align:{'justify' if jc == 'both' else jc}")

        if ppr.find(_w("numPr")) is not None:
            eh_lista = True

    runs = "".join(_render_run(r, midia) for r in p.findall(_w("r")))
    if not runs.strip():
        runs = "&nbsp;"

    if eh_lista:
        runs = f"&bull;&nbsp;{runs}"
        estilos.append("margin-left:16pt")

    st = f' style="{";".join(estilos)}"' if estilos else ""
    return f"<{tag_html}{st}>{runs}</{tag_html}>"


def _render_tabela(tbl: ET.Element, midia: Dict[str, Tuple[str, str]]) -> str:
    linhas_html: List[str] = []
    for tr in tbl.findall(_w("tr")):
        celulas: List[str] = []
        for tc in tr.findall(_w("tc")):
            tcpr = tc.find(_w("tcPr"))
            attrs = ""
            bg = ""
            if tcpr is not None:
                gs = _attr(tcpr.find(_w("gridSpan")), "val")
                if gs and gs.isdigit() and int(gs) > 1:
                    attrs += f' colspan="{gs}"'
                shd = _attr(tcpr.find(_w("shd")), "fill")
                if shd and shd.lower() != "auto" and len(shd) == 6:
                    bg = f"background-color:#{shd};"
            corpo = "".join(_render_paragrafo(p, midia) for p in tc.findall(_w("p")))
            celulas.append(f'<td{attrs} style="{bg}">{corpo}</td>')
        linhas_html.append(f"<tr>{''.join(celulas)}</tr>")
    return f"<table>{''.join(linhas_html)}</table>"


def _medidas_pagina(body: ET.Element) -> Tuple[float, float, float, float, float, float]:
    """Devolve (largura, altura, topo, direita, base, esquerda) em pontos."""
    w, h = 595.28, 841.89  # A4
    mt, mr, mb, ml = 56.7, 56.7, 56.7, 56.7  # ~20 mm
    sect = body.find(_w("sectPr"))
    if sect is not None:
        pgsz = sect.find(_w("pgSz"))
        if pgsz is not None:
            pw = _attr(pgsz, "w")
            ph = _attr(pgsz, "h")
            if pw and pw.isdigit() and ph and ph.isdigit():
                w = max(200.0, int(pw) / 20.0)
                h = max(200.0, int(ph) / 20.0)
        pgmar = sect.find(_w("pgMar"))
        if pgmar is not None:
            for nome, fallback in (("top", mt), ("right", mr), ("bottom", mb), ("left", ml)):
                v = _attr(pgmar, nome)
                if v and v.isdigit():
                    val = max(18.0, min(144.0, int(v) / 20.0))
                    if nome == "top":
                        mt = val
                    elif nome == "right":
                        mr = val
                    elif nome == "bottom":
                        mb = val
                    elif nome == "left":
                        ml = val
    return w, h, mt, mr, mb, ml


def converter_docx_para_pdf(origem: str, destino: str) -> str:
    """Converte .docx em PDF 100% offline usando PyMuPDF Story (sem Microsoft Word)."""
    if not os.path.isfile(origem):
        raise ErroDoUsuario(f"Arquivo não encontrado: {os.path.basename(origem)}")
    if not zipfile.is_zipfile(origem):
        raise ErroDoUsuario(
            f"{os.path.basename(origem)} não é um .docx válido (arquivos .doc antigos precisam ser salvos como .docx)."
        )

    with zipfile.ZipFile(origem, "r") as zf:
        if "word/document.xml" not in zf.namelist():
            raise ErroDoUsuario(f"{os.path.basename(origem)} não contém word/document.xml.")
        midia = _carregar_relacoes_midia(zf)
        raiz = ET.fromstring(zf.read("word/document.xml"))

    body = raiz.find(_w("body"))
    if body is None:
        raise ErroDoUsuario("Documento Word vazio ou corrompido.")

    w, h, mt, mr, mb, ml = _medidas_pagina(body)
    blocos: List[str] = []
    for elem in body:
        if elem.tag == _w("p"):
            blocos.append(_render_paragrafo(elem, midia))
        elif elem.tag == _w("tbl"):
            blocos.append(_render_tabela(elem, midia))

    css = """
    body { font-family: sans-serif; font-size: 11pt; line-height: 1.42; color: #111; margin: 0; }
    p { margin: 0 0 6pt 0; }
    h1 { font-size: 18pt; font-weight: bold; margin: 12pt 0 6pt 0; }
    h2 { font-size: 14.5pt; font-weight: bold; margin: 10pt 0 5pt 0; }
    h3 { font-size: 12.5pt; font-weight: bold; margin: 8pt 0 4pt 0; }
    table { width: 100%; border-collapse: collapse; margin: 8pt 0; }
    td, th { border: 0.6pt solid #94a3b8; padding: 4pt 6pt; vertical-align: top; }
    td p { margin: 0 0 2pt 0; }
    img { max-width: 100%; height: auto; }
    """
    documento_html = f"<html><head><meta charset='utf-8'/></head><body>{''.join(blocos) or '<p>&nbsp;</p>'}</body></html>"

    os.makedirs(os.path.dirname(os.path.abspath(destino)) or ".", exist_ok=True)
    story = pymupdf.Story(html=documento_html, user_css=css)
    writer = pymupdf.DocumentWriter(destino)
    mediabox = pymupdf.Rect(0, 0, w, h)
    where = pymupdf.Rect(ml, mt, w - mr, h - mb)

    try:
        mais = True
        while mais:
            dev = writer.begin_page(mediabox)
            mais, _ = story.place(where)
            story.draw(dev)
            writer.end_page()
    finally:
        writer.close()

    return destino
