"""Conversao de alta fidelidade entre Word (.doc/.docx) e PDF.

- Word -> PDF: usa Microsoft Word (COM) para 100% de fidelidade; se nao estiver
  instalado, tenta LibreOffice (soffice --headless).
- PDF -> Word: usa Microsoft Word (COM) quando disponivel (preserva tabelas,
  colunas, imagens e fontes); se nao estiver disponivel, monta um .docx rico
  com PyMuPDF preservando paragrafos, tamanhos de fonte, negrito/italico e imagens.
"""

from __future__ import annotations

import os
import shutil
import subprocess
import tempfile
import zipfile
from pathlib import Path
from xml.sax.saxutils import escape

import pymupdf

from .protocolo import ErroDoUsuario


def _achar_libreoffice() -> str | None:
    for candidato in (
        shutil.which("soffice"),
        shutil.which("libreoffice"),
        r"C:\Program Files\LibreOffice\program\soffice.exe",
        r"C:\Program Files (x86)\LibreOffice\program\soffice.exe",
    ):
        if candidato and os.path.isfile(candidato):
            return candidato
    return None


def converter_word(caminho: str) -> str:
    if os.name != "nt":
        soffice = _achar_libreoffice()
        if not soffice:
            raise ErroDoUsuario("A conversão de Word requer Windows com Microsoft Word ou LibreOffice instalado.")
        return _converter_word_libreoffice(soffice, caminho)

    descritor, destino = tempfile.mkstemp(suffix=".pdf", dir=os.path.dirname(caminho))
    os.close(descritor)
    os.unlink(destino)
    script = Path(__file__).with_name("word_para_pdf.ps1")
    concluido = False
    try:
        processo = subprocess.run(
            ["powershell.exe", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", str(script), caminho, destino],
            capture_output=True,
            text=True,
            timeout=120,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            check=False,
        )
        if processo.returncode == 0 and os.path.isfile(destino):
            concluido = True
            return destino

        soffice = _achar_libreoffice()
        if soffice:
            concluido = True
            return _converter_word_libreoffice(soffice, caminho)

        detalhe = (processo.stderr or processo.stdout).strip()
        raise ErroDoUsuario(
            f"Não consegui converter {os.path.basename(caminho)} pelo Microsoft Word. "
            + (detalhe[-500:] if detalhe else "Confirme que o Word ou LibreOffice está instalado e o arquivo abre normalmente.")
        )
    except subprocess.TimeoutExpired as erro:
        raise ErroDoUsuario(
            f"O Microsoft Word demorou demais para converter {os.path.basename(caminho)}. "
            "Feche diálogos abertos no Word e tente novamente."
        ) from erro
    except OSError as erro:
        soffice = _achar_libreoffice()
        if soffice:
            concluido = True
            return _converter_word_libreoffice(soffice, caminho)
        raise ErroDoUsuario("Não consegui iniciar o Microsoft Word para converter o documento.") from erro
    finally:
        if not concluido:
            try:
                os.unlink(destino)
            except FileNotFoundError:
                pass


def _converter_word_libreoffice(soffice: str, caminho: str) -> str:
    pasta = os.path.dirname(os.path.abspath(caminho))
    stem = Path(caminho).stem
    processo = subprocess.run(
        [soffice, "--headless", "--convert-to", "pdf", "--outdir", pasta, caminho],
        capture_output=True,
        text=True,
        timeout=120,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        check=False,
    )
    esperado = os.path.join(pasta, f"{stem}.pdf")
    if processo.returncode != 0 or not os.path.isfile(esperado):
        raise ErroDoUsuario(f"LibreOffice não conseguiu converter {os.path.basename(caminho)}.")
    return esperado


def converter_pdf_para_word(origem: str, destino: str) -> tuple[str, list[str]]:
    """Converte PDF para .docx rico com PyMuPDF (instantaneo, sem travar em janelas do Word)."""
    return _pdf_para_docx_pymupdf(origem, destino)


def _pdf_para_docx_pymupdf(origem: str, destino: str) -> tuple[str, list[str]]:
    """Construtor .docx rico usando PyMuPDF: preserva parágrafos, negrito, itálico, tamanhos e imagens."""
    doc = pymupdf.open(origem)
    media_files: list[tuple[str, bytes]] = []
    rels_extra: list[str] = []
    body_parts: list[str] = []
    img_idx = 0

    try:
        total = doc.page_count
        for p_idx in range(total):
            page = doc[p_idx]
            dados = page.get_text("dict")
            blocos = sorted(dados.get("blocks", []), key=lambda b: (round(b["bbox"][1], 1), round(b["bbox"][0], 1)))

            for bloco in blocos:
                tipo = bloco.get("type")
                if tipo == 0:  # texto estruturado
                    runs_xml: list[str] = []
                    for linha in bloco.get("lines", []):
                        for span in linha.get("spans", []):
                            txt = span.get("text", "")
                            if not txt:
                                continue
                            flags = int(span.get("flags", 0))
                            negrito = bool(flags & 16) or "bold" in str(span.get("font", "")).lower()
                            italico = bool(flags & 2) or "italic" in str(span.get("font", "")).lower()
                            tam_pt = max(6, min(72, round(float(span.get("size", 11)) * 2)))
                            cor_int = int(span.get("color", 0))
                            cor_hex = f"{cor_int:06X}"
                            rpr = f"<w:rPr><w:sz w:val=\"{tam_pt}\"/><w:szCs w:val=\"{tam_pt}\"/>"
                            if negrito:
                                rpr += "<w:b/>"
                            if italico:
                                rpr += "<w:i/>"
                            if cor_hex != "000000":
                                rpr += f"<w:color w:val=\"{cor_hex}\"/>"
                            rpr += "</w:rPr>"
                            runs_xml.append(f"<w:r>{rpr}<w:t xml:space=\"preserve\">{escape(txt)}</w:t></w:r>")
                        runs_xml.append("<w:r><w:t xml:space=\"preserve\"> </w:t></w:r>")
                    if runs_xml:
                        body_parts.append(f"<w:p>{''.join(runs_xml)}</w:p>")
                elif tipo == 1 and bloco.get("image"):  # imagem embutida
                    img_bytes = bloco["image"]
                    ext = str(bloco.get("ext", "png")).lower()
                    if ext not in ("png", "jpeg", "jpg"):
                        continue
                    img_idx += 1
                    rid = f"rIdImg{img_idx}"
                    nome_img = f"image{img_idx}.{ext}"
                    media_files.append((f"word/media/{nome_img}", img_bytes))
                    rels_extra.append(
                        f'<Relationship Id="{rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/{nome_img}"/>'
                    )
                    bbox = bloco.get("bbox", [0, 0, 200, 150])
                    cx = max(91440, min(5943600, int((bbox[2] - bbox[0]) * 12700)))
                    cy = max(91440, min(8000000, int((bbox[3] - bbox[1]) * 12700)))
                    body_parts.append(
                        f'<w:p><w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">'
                        f'<wp:extent cx="{cx}" cy="{cy}"/><wp:docPr id="{img_idx}" name="{nome_img}"/>'
                        f'<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">'
                        f'<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">'
                        f'<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">'
                        f'<pic:nvPicPr><pic:cNvPr id="{img_idx}" name="{nome_img}"/><pic:cNvPicPr/></pic:nvPicPr>'
                        f'<pic:blipFill><a:blip xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:embed="{rid}"/>'
                        f'<a:stretch><a:fillRect/></a:stretch></pic:blipFill>'
                        f'<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="{cx}" cy="{cy}"/></a:xfrm>'
                        f'<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>'
                        f'</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>'
                    )

            if p_idx < total - 1:
                body_parts.append('<w:p><w:r><w:br w:type="page"/></w:r></w:p>')
    finally:
        doc.close()

    doc_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        f'<w:body>{"".join(body_parts) or "<w:p/>"}<w:sectPr/></w:body></w:document>'
    )
    content_types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Default Extension="png" ContentType="image/png"/>'
        '<Default Extension="jpg" ContentType="image/jpeg"/>'
        '<Default Extension="jpeg" ContentType="image/jpeg"/>'
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
        '</Types>'
    )
    root_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
        '</Relationships>'
    )
    doc_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        f'{"".join(rels_extra)}</Relationships>'
    )

    os.makedirs(os.path.dirname(os.path.abspath(destino)) or ".", exist_ok=True)
    with zipfile.ZipFile(destino, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", content_types)
        zf.writestr("_rels/.rels", root_rels)
        zf.writestr("word/document.xml", doc_xml)
        zf.writestr("word/_rels/document.xml.rels", doc_rels)
        for caminho_zip, dados_img in media_files:
            zf.writestr(caminho_zip, dados_img)

    return destino, [
        f"Documento Word gerado preservando texto formatado (tamanhos, negrito, itálico, cores) e {img_idx} imagem(ns)."
    ]
