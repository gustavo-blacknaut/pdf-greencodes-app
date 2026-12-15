import os
import pymupdf
from motor.operacoes.escurecer import _montar_lut


def test_lut_escurecer_preserva_extremos():
    lut = _montar_lut(60.0, 15.0, True, "cor")
    assert lut[0] == 0
    assert lut[255] == 255
    assert lut[128] < 100


def test_escurecer_pdf_gera_saida(tmp_path, rodar):
    origem = tmp_path / "claro.pdf"
    doc = pymupdf.open()
    pag = doc.new_page(width=200, height=200)
    pag.insert_text((30, 100), "Texto claro", color=(0.6, 0.6, 0.6))
    doc.save(str(origem))
    doc.close()

    destino = tmp_path / "escuro.pdf"
    res = rodar("escurecer", [str(origem)], {"intensidade": 70, "dpi": 100}, saida=str(destino))
    assert res["paginas"] == 1
    assert os.path.exists(destino)
    assert res["bytes"] > 0


def test_renderizar_impressao_gera_jpegs(tmp_path, rodar):
    origem = tmp_path / "doc.pdf"
    doc = pymupdf.open()
    doc.new_page(width=595, height=842)
    doc.new_page(width=842, height=595)
    doc.save(str(origem))
    doc.close()

    pasta = tmp_path / "sessao"
    pasta.mkdir()
    res = rodar("renderizar-impressao", [str(origem)], {"pastaSaida": str(pasta), "papel": "A4", "dpi": 100})
    assert res["folhas"] == 2
    assert (pasta / "0001.jpg").exists()
    assert (pasta / "0002.jpg").exists()
