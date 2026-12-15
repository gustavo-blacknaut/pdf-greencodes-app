//! Processamento nativo de imagem em Rust (multi-thread com rayon).
//!
//! Escurecimento de alta qualidade para documentos apagados, notas fiscais,
//! digitalizacoes fracas e artes claras: aplica curva de gama + ponto preto +
//! protecao do fundo branco via tabela LUT de 256 posicoes em paralelo por linha.

use std::io::Cursor;

use image::ImageFormat;
use rayon::prelude::*;

pub struct OpcoesEscurecer {
    /// 0 a 100 (quanto escurecer os meios-tons e tintas claras).
    pub intensidade: f32,
    /// 0 a 100 (corta cinzas escuros para preto profundo).
    pub ponto_preto: f32,
    /// Se verdadeiro, preserva brancos proximos do papel sem sujar o fundo.
    pub proteger_branco: bool,
    /// "cor", "cinza" ou "preto" (alto contraste para texto/xerox).
    pub modo: String,
    /// "jpeg" ou "png"
    pub formato: String,
    /// Qualidade JPEG (50..100).
    pub qualidade: u8,
}

/// Monta a tabela de 256 niveis para escurecer preservando o papel branco.
pub fn tabela_escurecer(intensidade: f32, ponto_preto: f32, proteger_branco: bool) -> [u8; 256] {
    let mut lut = [0u8; 256];
    let forc = (intensidade.clamp(0.0, 100.0)) / 100.0;
    let preto = (ponto_preto.clamp(0.0, 80.0)) / 255.0 * 1.4;
    // Gama > 1 escurece meios-tons e texto claro mantendo 0=preto e 1=branco.
    let gamma = 1.0 + forc * 2.4;
    let corte_branco = if proteger_branco { 0.90 - forc * 0.08 } else { 1.0 };

    for i in 0..256usize {
        let v = i as f32 / 255.0;
        let out = if proteger_branco && v >= corte_branco {
            // Transicao suave para branco puro do papel
            let t = (v - corte_branco) / (1.0 - corte_branco).max(0.001);
            let base = ((v - preto).max(0.0) / (1.0 - preto).max(0.05)).powf(gamma);
            base + (1.0 - base) * t.powf(0.75)
        } else {
            let norm = ((v - preto).max(0.0)) / (1.0 - preto).max(0.05);
            norm.powf(gamma)
        };
        lut[i] = (out.clamp(0.0, 1.0) * 255.0).round() as u8;
    }
    lut
}

pub fn escurecer_bytes(entrada: &[u8], opcoes: &OpcoesEscurecer) -> Result<Vec<u8>, String> {
    let img = image::load_from_memory(entrada).map_err(|e| format!("nao consegui abrir a imagem: {e}"))?;
    let mut rgba = img.to_rgba8();
    let lut = tabela_escurecer(opcoes.intensidade, opcoes.ponto_preto, opcoes.proteger_branco);
    let modo = opcoes.modo.as_str();

    rgba.as_mut().par_chunks_exact_mut(4).for_each(|px| {
        if px[3] == 0 {
            return;
        }
        match modo {
            "cinza" => {
                let lum = (0.299 * px[0] as f32 + 0.587 * px[1] as f32 + 0.114 * px[2] as f32)
                    .round()
                    .clamp(0.0, 255.0) as usize;
                let v = lut[lum];
                px[0] = v;
                px[1] = v;
                px[2] = v;
            }
            "preto" => {
                let lum = (0.299 * px[0] as f32 + 0.587 * px[1] as f32 + 0.114 * px[2] as f32)
                    .round()
                    .clamp(0.0, 255.0) as usize;
                // Curva forte em S para texto super nitido e fundo limpo
                let base = lut[lum] as f32 / 255.0;
                let v = if base > 0.84 {
                    255
                } else if base < 0.35 {
                    0
                } else {
                    (((base - 0.35) / 0.49).clamp(0.0, 1.0) * 255.0).round() as u8
                };
                px[0] = v;
                px[1] = v;
                px[2] = v;
            }
            _ => {
                px[0] = lut[px[0] as usize];
                px[1] = lut[px[1] as usize];
                px[2] = lut[px[2] as usize];
            }
        }
    });

    let mut saida = Cursor::new(Vec::new());
    if opcoes.formato == "png" {
        image::DynamicImage::ImageRgba8(rgba)
            .write_to(&mut saida, ImageFormat::Png)
            .map_err(|e| format!("falha ao gravar PNG: {e}"))?;
    } else {
        let rgb = image::DynamicImage::ImageRgba8(rgba).to_rgb8();
        let mut enc = image::codecs::jpeg::JpegEncoder::new_with_quality(
            &mut saida,
            opcoes.qualidade.clamp(50, 100),
        );
        enc.encode_image(&rgb).map_err(|e| format!("falha ao gravar JPG: {e}"))?;
    }
    Ok(saida.into_inner())
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn lut_escurece_meios_tons_e_preserva_extremos() {
        let lut = tabela_escurecer(60.0, 15.0, true);
        assert_eq!(lut[0], 0);
        assert!(lut[128] < 100, "meio-tom deveria escurecer: {}", lut[128]);
        assert_eq!(lut[255], 255, "branco puro deve continuar branco");
    }

    #[test]
    fn escurece_png_em_memoria() {
        let mut img = image::RgbaImage::new(4, 4);
        for px in img.pixels_mut() {
            *px = image::Rgba([160, 160, 160, 255]);
        }
        let mut buf = Cursor::new(Vec::new());
        image::DynamicImage::ImageRgba8(img).write_to(&mut buf, ImageFormat::Png).unwrap();

        let out = escurecer_bytes(
            &buf.into_inner(),
            &OpcoesEscurecer {
                intensidade: 70.0,
                ponto_preto: 20.0,
                proteger_branco: true,
                modo: "cinza".into(),
                formato: "png".into(),
                qualidade: 92,
            },
        )
        .unwrap();
        let dec = image::load_from_memory(&out).unwrap().to_rgba8();
        assert!(dec.get_pixel(0, 0)[0] < 120);
    }
}
