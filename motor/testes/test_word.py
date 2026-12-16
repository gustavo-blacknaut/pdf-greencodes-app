"""Conversao de Word para PDF 100% offline, sem Microsoft Word."""

from __future__ import annotations

import os
import zipfile

import pymupdf
import pytest

from motor.protocolo import ErroDoUsuario
from motor.word import converter_word


def test_converte_docx_100_porcento_offline_sem_word(tmp_path):
    origem = tmp_path / "documento.docx"
    doc_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        '<w:body><w:p><w:r><w:t>Conversao independente sem Microsoft Word</w:t></w:r></w:p></w:body>'
        '</w:document>'
    )
    with zipfile.ZipFile(origem, "w") as zf:
        zf.writestr("word/document.xml", doc_xml)

    destino = converter_word(str(origem))
    try:
        assert os.path.isfile(destino)
        with pymupdf.open(destino) as doc:
            assert doc.page_count == 1
            assert "Conversao independente" in doc[0].get_text()
    finally:
        if os.path.exists(destino):
            os.unlink(destino)


def test_doc_legado_sem_libreoffice_da_mensagem_clara(tmp_path, monkeypatch):
    origem = tmp_path / "antigo.doc"
    origem.write_bytes(bytes.fromhex("D0CF11E0A1B11AE1"))
    monkeypatch.setattr("motor.word._achar_libreoffice", lambda: None)
    with pytest.raises(ErroDoUsuario, match="formato antigo"):
        converter_word(str(origem))
