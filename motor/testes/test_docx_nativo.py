import os
import unicodedata
import zipfile
import pymupdf
from motor.docx_nativo import converter_docx_para_pdf


def _criar_docx(caminho):
    doc_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        '<w:body>'
        '<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Relatorio Offline</w:t></w:r></w:p>'
        '<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Texto em negrito</w:t></w:r>'
        '<w:r><w:t> e texto normal.</w:t></w:r></w:p>'
        '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Coluna A</w:t></w:r></w:p></w:tc>'
        '<w:tc><w:p><w:r><w:t>Coluna B</w:t></w:r></w:p></w:tc></w:tr></w:tbl>'
        '</w:body></w:document>'
    )
    with zipfile.ZipFile(caminho, "w") as zf:
        zf.writestr("word/document.xml", doc_xml)


def test_converte_docx_sem_microsoft_word(tmp_path):
    origem = tmp_path / "teste.docx"
    destino = tmp_path / "teste.pdf"
    _criar_docx(origem)

    out = converter_docx_para_pdf(str(origem), str(destino))
    assert os.path.isfile(out)
    with pymupdf.open(out) as doc:
        assert doc.page_count >= 1
        texto = unicodedata.normalize("NFKC", doc[0].get_text())
        assert "Relatorio Offline" in texto
        assert "Texto em negrito" in texto
        assert "Coluna A" in texto
