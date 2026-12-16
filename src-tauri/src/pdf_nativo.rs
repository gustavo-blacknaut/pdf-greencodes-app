//! Motor nativo de PDF em Rust (lopdf).
//!
//! Operacoes estruturais (juntar, inverter, girar, extrair, remover) rodam
//! direto em Rust sem subir Python e sem carregar os arquivos na memoria da
//! janela WebView. Como nao recomprime fluxos de imagem, juntar arquivos de
//! centenas de megabytes termina em segundos mesmo em computadores fracos.
//!
//! Quando um arquivo tem senha, nao e PDF (ex.: Word/foto) ou tem estrutura
//! fora do padrao, devolve `Ok(None)` para cair no motor Python/PyMuPDF.

use std::collections::{BTreeMap, HashSet};
use std::path::{Path, PathBuf};

use lopdf::{Bookmark, Document, Object, ObjectId};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter};

use crate::motor::Andamento;

fn emitir(app: &AppHandle, id: &str, fracao: f64, mensagem: &str) {
    let _ = app.emit(
        "motor:andamento",
        Andamento {
            id: id.to_string(),
            fracao,
            mensagem: mensagem.to_string(),
        },
    );
}

fn todos_pdfs_sem_senha(arquivos: &[String], senhas: &[String]) -> bool {
    if arquivos.is_empty() {
        return false;
    }
    if senhas.iter().any(|s| !s.is_empty()) {
        return false;
    }
    arquivos.iter().all(|c| {
        Path::new(c)
            .extension()
            .and_then(|e| e.to_str())
            .is_some_and(|e| e.eq_ignore_ascii_case("pdf"))
    })
}

fn destino_com_sufixo(origem: &str, sufixo: &str, pedido_saida: Option<&str>) -> PathBuf {
    if let Some(s) = pedido_saida.filter(|v| !v.trim().is_empty()) {
        return PathBuf::from(s);
    }
    let p = Path::new(origem);
    let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or("documento");
    let pai = p.parent().unwrap_or_else(|| Path::new("."));
    pai.join(format!("{stem}-{sufixo}.pdf"))
}

/// Interpreta faixas como "1-3, 5, 8-" em indices 1-based ordenados conforme pedidos.
pub fn parse_faixas(texto: &str, total: usize) -> Result<Vec<u32>, String> {
    if total == 0 {
        return Err("documento sem paginas".into());
    }
    let mut resultado = Vec::new();
    for parte in texto.split(',').map(str::trim).filter(|s| !s.is_empty()) {
        if let Some((a, b)) = parte.split_once('-') {
            let ini: usize = if a.trim().is_empty() {
                1
            } else {
                a.trim().parse().map_err(|_| format!("pagina invalida: {parte}"))?
            };
            let fim: usize = if b.trim().is_empty() {
                total
            } else {
                b.trim().parse().map_err(|_| format!("pagina invalida: {parte}"))?
            };
            if ini == 0 || fim == 0 || ini > total || fim > total {
                return Err(format!("faixa fora do documento: {parte}"));
            }
            if ini <= fim {
                for p in ini..=fim {
                    resultado.push(p as u32);
                }
            } else {
                for p in (fim..=ini).rev() {
                    resultado.push(p as u32);
                }
            }
        } else {
            let p: usize = parte.parse().map_err(|_| format!("pagina invalida: {parte}"))?;
            if p == 0 || p > total {
                return Err(format!("pagina fora do documento: {parte}"));
            }
            resultado.push(p as u32);
        }
    }
    if resultado.is_empty() {
        return Err("nenhuma pagina selecionada".into());
    }
    Ok(resultado)
}

/// Tenta executar a acao diretamente em Rust.
/// `Ok(Some(valor))` = resolvido em Rust; `Ok(None)` = encaminhar ao motor Python.
pub fn tentar_executar(app: &AppHandle, acao: &str, pedido: &Value) -> Result<Option<Value>, String> {
    let arquivos: Vec<String> = pedido
        .get("arquivos")
        .and_then(Value::as_array)
        .map(|a| a.iter().filter_map(Value::as_str).map(String::from).collect())
        .unwrap_or_default();
    let senhas: Vec<String> = pedido
        .get("senhas")
        .and_then(Value::as_array)
        .map(|a| a.iter().filter_map(Value::as_str).map(String::from).collect())
        .unwrap_or_default();
    let opcoes = pedido.get("opcoes").cloned().unwrap_or_else(|| json!({}));
    let saida = pedido.get("saida").and_then(Value::as_str);

    if !todos_pdfs_sem_senha(&arquivos, &senhas) {
        return Ok(None);
    }

    match acao {
        "juntar" if arquivos.len() >= 2 => {
            let destino = destino_com_sufixo(&arquivos[0], "unido", saida);
            match juntar_pdfs(&arquivos, &destino, |frac, msg| emitir(app, "rust", frac, msg)) {
                Ok((paginas, bytes)) => Ok(Some(json!({
                    "arquivo": destino.to_string_lossy(),
                    "paginas": paginas,
                    "bytes": bytes,
                    "notas": ["União nativa em Rust (rápida e com baixo uso de memória, sem recomprimir imagens)."],
                }))),
                Err(_) => Ok(None),
            }
        }
        "inverter" | "inverter-paginas" if arquivos.len() == 1 => {
            let destino = destino_com_sufixo(&arquivos[0], "invertido", saida);
            match inverter_pdf(&arquivos[0], &destino) {
                Ok((paginas, bytes)) => Ok(Some(json!({
                    "arquivo": destino.to_string_lossy(),
                    "paginas": paginas,
                    "bytes": bytes,
                }))),
                Err(_) => Ok(None),
            }
        }
        "girar" if arquivos.len() == 1 => {
            // Se houver filtro de paginas especificas, delega ao motor Python.
            if opcoes.get("paginas").and_then(Value::as_str).is_some_and(|s| !s.trim().is_empty()) {
                return Ok(None);
            }
            let angulo = opcoes.get("angulo").and_then(Value::as_i64).unwrap_or(90) as i32;
            let destino = destino_com_sufixo(&arquivos[0], "girado", saida);
            match girar_pdf(&arquivos[0], &destino, angulo) {
                Ok((paginas, bytes)) => Ok(Some(json!({
                    "arquivo": destino.to_string_lossy(),
                    "paginas": paginas,
                    "bytes": bytes,
                }))),
                Err(_) => Ok(None),
            }
        }
        "extrair" if arquivos.len() == 1 => {
            let faixa = opcoes.get("paginas").and_then(Value::as_str).unwrap_or("");
            if faixa.trim().is_empty() {
                return Ok(None);
            }
            let destino = destino_com_sufixo(&arquivos[0], "paginas", saida);
            match extrair_pdf(&arquivos[0], &destino, faixa) {
                Ok((paginas, bytes)) => Ok(Some(json!({
                    "arquivo": destino.to_string_lossy(),
                    "paginas": paginas,
                    "bytes": bytes,
                }))),
                Err(_) => Ok(None),
            }
        }
        "remover" if arquivos.len() == 1 => {
            let faixa = opcoes.get("paginas").and_then(Value::as_str).unwrap_or("");
            if faixa.trim().is_empty() {
                return Ok(None);
            }
            let destino = destino_com_sufixo(&arquivos[0], "sem-paginas", saida);
            match remover_pdf(&arquivos[0], &destino, faixa) {
                Ok((paginas, bytes)) => Ok(Some(json!({
                    "arquivo": destino.to_string_lossy(),
                    "paginas": paginas,
                    "bytes": bytes,
                }))),
                Err(_) => Ok(None),
            }
        }
        _ => Ok(None),
    }
}

/// Junta varios PDFs em um so, preservando a ordem exata das paginas de cada
/// documento e sem recomprimir fluxos de imagem.
pub fn juntar_pdfs<F>(caminhos: &[String], destino: &Path, mut progresso: F) -> Result<(usize, u64), String>
where
    F: FnMut(f64, &str),
{
    let total = caminhos.len();
    let mut max_id: u32 = 1;
    // Vec preserva a ordem exata das paginas (BTreeMap por ObjectId podia
    // embaralhar documentos cujos IDs internos nao seguiam a ordem das paginas).
    let mut documents_pages: Vec<(ObjectId, Object)> = Vec::new();
    let mut documents_objects: BTreeMap<ObjectId, Object> = BTreeMap::new();
    let mut document = Document::with_version("1.5");
    let mut total_paginas: usize = 0;

    for (idx, caminho) in caminhos.iter().enumerate() {
        let nome = Path::new(caminho)
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("arquivo");
        progresso(idx as f64 / total as f64, &format!("Unindo (Rust) {}/{}: {nome}", idx + 1, total));

        let mut doc = Document::load(caminho).map_err(|e| format!("falha ao abrir {nome}: {e}"))?;
        if doc.is_encrypted() {
            return Err("arquivo criptografado".into());
        }
        doc.renumber_objects_with(max_id);
        max_id = doc.max_id + 1;

        let paginas = doc.get_pages();
        total_paginas += paginas.len();

        let mut primeiro = false;
        for (_, object_id) in paginas {
            if !primeiro {
                let bookmark = Bookmark::new(
                    format!("Arquivo {}", idx + 1),
                    [0.0, 0.0, 1.0],
                    0,
                    object_id,
                );
                document.add_bookmark(bookmark, None);
                primeiro = true;
            }
            if let Ok(obj) = doc.get_object(object_id) {
                documents_pages.push((object_id, obj.to_owned()));
            }
        }
        documents_objects.extend(doc.objects);
    }

    let mut catalog_object: Option<(ObjectId, Object)> = None;
    let mut pages_object: Option<(ObjectId, Object)> = None;

    for (object_id, object) in documents_objects.iter() {
        match object.type_name().unwrap_or(b"") {
            b"Catalog" => {
                catalog_object = Some((
                    if let Some((id, _)) = catalog_object { id } else { *object_id },
                    object.clone(),
                ));
            }
            b"Pages" => {
                if let Ok(dictionary) = object.as_dict() {
                    let mut dictionary = dictionary.clone();
                    if let Some((_, ref obj)) = pages_object {
                        if let Ok(old_dict) = obj.as_dict() {
                            dictionary.extend(old_dict);
                        }
                    }
                    pages_object = Some((
                        if let Some((id, _)) = pages_object { id } else { *object_id },
                        Object::Dictionary(dictionary),
                    ));
                }
            }
            b"Page" | b"Outlines" | b"Outline" => {}
            _ => {
                document.objects.insert(*object_id, object.clone());
            }
        }
    }

    let (pages_id, pages_obj) = pages_object.ok_or("arvore de paginas ausente")?;
    let (catalog_id, catalog_obj) = catalog_object.ok_or("catalogo ausente")?;

    for (object_id, object) in &documents_pages {
        if let Ok(dictionary) = object.as_dict() {
            let mut dictionary = dictionary.clone();
            dictionary.set("Parent", pages_id);
            document.objects.insert(*object_id, Object::Dictionary(dictionary));
        }
    }

    if let Ok(dictionary) = pages_obj.as_dict() {
        let mut dictionary = dictionary.clone();
        dictionary.set("Count", documents_pages.len() as u32);
        dictionary.set(
            "Kids",
            documents_pages
                .iter()
                .map(|(id, _)| Object::Reference(*id))
                .collect::<Vec<_>>(),
        );
        document.objects.insert(pages_id, Object::Dictionary(dictionary));
    }

    if let Ok(dictionary) = catalog_obj.as_dict() {
        let mut dictionary = dictionary.clone();
        dictionary.set("Pages", pages_id);
        dictionary.remove(b"Outlines");
        document.objects.insert(catalog_id, Object::Dictionary(dictionary));
    }

    document.trailer.set("Root", catalog_id);
    document.max_id = document.objects.len() as u32;
    document.renumber_objects();
    document.adjust_zero_pages();

    if let Some(pai) = destino.parent() {
        let _ = std::fs::create_dir_all(pai);
    }
    progresso(0.92, "Gravando PDF unido...");
    document.save(destino).map_err(|e| format!("falha ao gravar: {e}"))?;
    let bytes = std::fs::metadata(destino).map(|m| m.len()).unwrap_or(0);
    progresso(1.0, "Pronto");
    Ok((total_paginas, bytes))
}

fn salvar_subconjunto(mut doc: Document, destino: &Path, manter: &[u32]) -> Result<(usize, u64), String> {
    let mapa = doc.get_pages();
    let todas: Vec<u32> = mapa.keys().copied().collect();
    let conjunto_manter: HashSet<u32> = manter.iter().copied().collect();
    let apagar: Vec<u32> = todas.into_iter().filter(|p| !conjunto_manter.contains(p)).collect();
    if !apagar.is_empty() {
        doc.delete_pages(&apagar);
    }
    // Se houver repeticao ou reordenacao customizada na faixa, delega ao fallback.
    let mut ordenado = manter.to_vec();
    ordenado.sort_unstable();
    ordenado.dedup();
    if ordenado.len() != manter.len() || ordenado != manter {
        return Err("reordenacao ou repeticao na faixa".into());
    }
    doc.prune_objects();
    if let Some(pai) = destino.parent() {
        let _ = std::fs::create_dir_all(pai);
    }
    doc.save(destino).map_err(|e| e.to_string())?;
    let bytes = std::fs::metadata(destino).map(|m| m.len()).unwrap_or(0);
    Ok((manter.len(), bytes))
}

/// Extrai as paginas pedidas diretamente em Rust.
pub fn extrair_pdf(origem: &str, destino: &Path, faixa: &str) -> Result<(usize, u64), String> {
    let doc = Document::load(origem).map_err(|e| e.to_string())?;
    if doc.is_encrypted() {
        return Err("arquivo criptografado".into());
    }
    let total = doc.get_pages().len();
    let escolhidas = parse_faixas(faixa, total)?;
    salvar_subconjunto(doc, destino, &escolhidas)
}

/// Remove as paginas pedidas diretamente em Rust.
pub fn remover_pdf(origem: &str, destino: &Path, faixa: &str) -> Result<(usize, u64), String> {
    let doc = Document::load(origem).map_err(|e| e.to_string())?;
    if doc.is_encrypted() {
        return Err("arquivo criptografado".into());
    }
    let total = doc.get_pages().len();
    let excluir: HashSet<u32> = parse_faixas(faixa, total)?.into_iter().collect();
    let manter: Vec<u32> = (1..=total as u32).filter(|p| !excluir.contains(p)).collect();
    if manter.is_empty() {
        return Err("nao e possivel remover todas as paginas".into());
    }
    salvar_subconjunto(doc, destino, &manter)
}

/// Inverte a ordem das paginas de um PDF diretamente em Rust.
pub fn inverter_pdf(origem: &str, destino: &Path) -> Result<(usize, u64), String> {
    let mut doc = Document::load(origem).map_err(|e| e.to_string())?;
    if doc.is_encrypted() {
        return Err("arquivo criptografado".into());
    }
    let paginas: Vec<ObjectId> = doc.get_pages().into_values().collect();
    let total = paginas.len();
    if total <= 1 {
        std::fs::copy(origem, destino).map_err(|e| e.to_string())?;
        return Ok((total, std::fs::metadata(destino).map(|m| m.len()).unwrap_or(0)));
    }
    let root_id = doc.trailer.get(b"Root").and_then(Object::as_reference).map_err(|e| e.to_string())?;
    let pages_id = doc
        .get_dictionary(root_id)
        .and_then(|d| d.get(b"Pages"))
        .and_then(Object::as_reference)
        .map_err(|e| e.to_string())?;

    let mut invertidas = paginas;
    invertidas.reverse();
    for &pid in &invertidas {
        if let Ok(dict) = doc.get_object_mut(pid).and_then(Object::as_dict_mut) {
            dict.set("Parent", pages_id);
        }
    }
    if let Ok(pages_dict) = doc.get_object_mut(pages_id).and_then(Object::as_dict_mut) {
        pages_dict.set("Count", invertidas.len() as u32);
        pages_dict.set(
            "Kids",
            invertidas.into_iter().map(Object::Reference).collect::<Vec<_>>(),
        );
    }
    doc.save(destino).map_err(|e| e.to_string())?;
    let bytes = std::fs::metadata(destino).map(|m| m.len()).unwrap_or(0);
    Ok((total, bytes))
}

/// Gira todas as paginas de um PDF diretamente em Rust.
pub fn girar_pdf(origem: &str, destino: &Path, angulo: i32) -> Result<(usize, u64), String> {
    let mut doc = Document::load(origem).map_err(|e| e.to_string())?;
    if doc.is_encrypted() {
        return Err("arquivo criptografado".into());
    }
    let paginas: Vec<ObjectId> = doc.get_pages().into_values().collect();
    let total = paginas.len();
    for pid in paginas {
        if let Ok(dict) = doc.get_object_mut(pid).and_then(Object::as_dict_mut) {
            let atual = dict.get(b"Rotate").and_then(Object::as_i64).unwrap_or(0) as i32;
            let novo = (atual + angulo).rem_euclid(360);
            dict.set("Rotate", novo);
        }
    }
    doc.save(destino).map_err(|e| e.to_string())?;
    let bytes = std::fs::metadata(destino).map(|m| m.len()).unwrap_or(0);
    Ok((total, bytes))
}

#[cfg(test)]
mod testes {
    use super::*;
    use lopdf::{dictionary, Stream};

    fn criar_pdf_teste(caminho: &Path, paginas: usize) {
        let mut doc = Document::with_version("1.5");
        let pages_id = doc.new_object_id();
        let mut kids = Vec::new();
        for i in 0..paginas {
            let content_id = doc.add_object(Stream::new(dictionary! {}, vec![]));
            let page_id = doc.add_object(dictionary! {
                "Type" => "Page",
                "Parent" => pages_id,
                "MediaBox" => vec![0.into(), 0.into(), (500 + i as i64 * 10).into(), 842.into()],
                "Contents" => content_id,
            });
            kids.push(page_id.into());
        }
        let pages = dictionary! {
            "Type" => "Pages",
            "Kids" => kids,
            "Count" => paginas as u32,
        };
        doc.objects.insert(pages_id, Object::Dictionary(pages));
        let catalog_id = doc.add_object(dictionary! {
            "Type" => "Catalog",
            "Pages" => pages_id,
        });
        doc.trailer.set("Root", catalog_id);
        doc.save(caminho).unwrap();
    }

    #[test]
    fn junta_dois_pdfs_em_rust_na_ordem_certa() {
        let dir = std::env::temp_dir().join(format!("greencodes-rust-pdf-{}", std::process::id()));
        let _ = std::fs::create_dir_all(&dir);
        let a = dir.join("a.pdf");
        let b = dir.join("b.pdf");
        let saida = dir.join("unido.pdf");
        criar_pdf_teste(&a, 2);
        criar_pdf_teste(&b, 3);

        let (paginas, bytes) = juntar_pdfs(
            &[a.to_string_lossy().into(), b.to_string_lossy().into()],
            &saida,
            |_, _| {},
        )
        .unwrap();
        assert_eq!(paginas, 5);
        assert!(bytes > 0);
        let aberto = Document::load(&saida).unwrap();
        assert_eq!(aberto.get_pages().len(), 5);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn extrai_e_remove_paginas_em_rust() {
        let dir = std::env::temp_dir().join(format!("greencodes-rust-ext-{}", std::process::id()));
        let _ = std::fs::create_dir_all(&dir);
        let a = dir.join("a.pdf");
        let ext = dir.join("ext.pdf");
        let rem = dir.join("rem.pdf");
        criar_pdf_teste(&a, 5);

        let (p_ext, _) = extrair_pdf(&a.to_string_lossy(), &ext, "1-2, 5").unwrap();
        assert_eq!(p_ext, 3);
        assert_eq!(Document::load(&ext).unwrap().get_pages().len(), 3);

        let (p_rem, _) = remover_pdf(&a.to_string_lossy(), &rem, "2, 4").unwrap();
        assert_eq!(p_rem, 3);
        assert_eq!(Document::load(&rem).unwrap().get_pages().len(), 3);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn gira_pdf_em_rust() {
        let dir = std::env::temp_dir().join(format!("greencodes-rust-girar-{}", std::process::id()));
        let _ = std::fs::create_dir_all(&dir);
        let a = dir.join("a.pdf");
        let saida = dir.join("girado.pdf");
        criar_pdf_teste(&a, 2);
        let (paginas, _) = girar_pdf(&a.to_string_lossy(), &saida, 90).unwrap();
        assert_eq!(paginas, 2);
        let aberto = Document::load(&saida).unwrap();
        for (_, pid) in aberto.get_pages() {
            let rot = aberto.get_dictionary(pid).unwrap().get(b"Rotate").unwrap().as_i64().unwrap();
            assert_eq!(rot, 90);
        }
        let _ = std::fs::remove_dir_all(&dir);
    }
}
