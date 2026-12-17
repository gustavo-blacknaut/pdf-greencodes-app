//! Verificacao manual de atualizacoes (unica comunicacao com a internet).
//!
//! Nenhuma verificacao acontece automaticamente na inicializacao: so quando o
//! usuario clica explicitamente no botao "Atualizar".

use serde_json::{json, Value};
use std::process::{Command, Stdio};
use tauri::AppHandle;

#[cfg(windows)]
use std::os::windows::process::CommandExt;
#[cfg(windows)]
const SEM_JANELA: u32 = 0x0800_0000;

const API_ULTIMA_RELEASE: &str =
    "https://api.github.com/repos/gustavo-blacknaut/pdf-greencodes-app/releases/latest";

fn comparar_versoes(atual: &str, remota: &str) -> bool {
    let parse = |s: &str| -> Vec<u32> {
        s.trim()
            .trim_start_matches('v')
            .split('.')
            .map(|p| p.parse::<u32>().unwrap_or(0))
            .collect()
    };
    let a = parse(atual);
    let r = parse(remota);
    let max_len = a.len().max(r.len());
    for i in 0..max_len {
        let va = *a.get(i).unwrap_or(&0);
        let vr = *r.get(i).unwrap_or(&0);
        if vr > va {
            return true;
        }
        if vr < va {
            return false;
        }
    }
    false
}

/// Consulta a ultima release no GitHub somente quando solicitado pelo usuario.
pub fn verificar(app: &AppHandle) -> Result<Value, String> {
    let atual = app.package_info().version.to_string();
    let filtro_asset = if cfg!(feature = "opus") {
        "$_.name -eq 'PDF.GreenCodes-6.0-OPUS-Setup.exe' -or $_.name -eq 'OPUS-Setup.exe'"
    } else {
        "$_.name -eq 'PDF.GreenCodes-Setup.exe'"
    };
    let script = format!(
        "$ProgressPreference='SilentlyContinue'; \
         $r = Invoke-RestMethod -Uri '{}' -Headers @{{'User-Agent'='PDF.GreenCodes'}} -TimeoutSec 12; \
         $asset = $r.assets | Where-Object {{ {} }} | Select-Object -First 1; \
         @{{ tag = $r.tag_name; nome = $r.name; url = $r.html_url; download = if($asset){{$asset.browser_download_url}}else{{$r.html_url}} }} | ConvertTo-Json -Compress",
        API_ULTIMA_RELEASE, filtro_asset
    );

    let mut cmd = Command::new("powershell.exe");
    cmd.args(["-NoProfile", "-NonInteractive", "-Command", &script])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(windows)]
    cmd.creation_flags(SEM_JANELA);

    let out = cmd
        .output()
        .map_err(|_| "Sem conexão com a internet ou não foi possível consultar atualizações.".to_string())?;

    if !out.status.success() {
        return Err("Sem conexão com a internet. O aplicativo continua funcionando 100% offline.".into());
    }

    let texto = String::from_utf8_lossy(&out.stdout);
    let dados: Value = serde_json::from_str(texto.trim())
        .map_err(|_| "Não foi possível ler os dados da atualização.".to_string())?;
    let remota = dados.get("tag").and_then(Value::as_str).unwrap_or("");
    let disponivel = comparar_versoes(&atual, remota);

    Ok(json!({
        "atual": atual,
        "remota": remota.trim_start_matches('v'),
        "disponivel": disponivel,
        "titulo": dados.get("nome").and_then(Value::as_str).unwrap_or(""),
        "url": dados.get("url").and_then(Value::as_str).unwrap_or(""),
        "download": dados.get("download").and_then(Value::as_str).unwrap_or(""),
    }))
}

/// Baixa o instalador da nova versao na pasta temporaria, inicia o setup e encerra esta instancia.
pub fn baixar_e_instalar(app: &AppHandle, url: &str) -> Result<Value, String> {
    if !url.starts_with("https://github.com/gustavo-blacknaut/pdf-greencodes-app/") {
        return Err("Endereço de atualização inválido.".into());
    }
    let destino = std::env::temp_dir().join("PDF.GreenCodes-Atualizacao.exe");
    let script = format!(
        "$ProgressPreference='SilentlyContinue'; Invoke-WebRequest -Uri '{}' -OutFile '{}' -TimeoutSec 180",
        url.replace('\'', "''"),
        destino.to_string_lossy().replace('\'', "''")
    );
    let mut cmd = Command::new("powershell.exe");
    cmd.args(["-NoProfile", "-NonInteractive", "-Command", &script])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(windows)]
    cmd.creation_flags(SEM_JANELA);

    let out = cmd
        .output()
        .map_err(|_| "Não foi possível baixar a atualização.".to_string())?;
    if !out.status.success() || !destino.exists() {
        return Err("Falha ao baixar o instalador. Verifique sua conexão.".into());
    }

    tauri_plugin_opener::open_path(&destino, None::<&str>)
        .map_err(|e| format!("Baixado, mas não consegui abrir o instalador: {e}"))?;

    let alca = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(700));
        alca.exit(0);
    });

    Ok(json!({ "ok": true, "caminho": destino.to_string_lossy() }))
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn compara_versoes_corretamente() {
        assert!(comparar_versoes("5.2.0", "v5.3.0"));
        assert!(comparar_versoes("5.2.0", "6.0.0"));
        assert!(!comparar_versoes("5.2.0", "v5.2.0"));
        assert!(!comparar_versoes("5.3.0", "v5.2.9"));
    }
}
