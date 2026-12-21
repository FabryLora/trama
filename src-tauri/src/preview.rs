use anyhow::{ensure, Context, Result};
use base64::{engine::general_purpose::STANDARD, Engine};
use reqwest::{blocking::Client, header, redirect::Policy};
use scraper::{Html, Selector};
use serde_json::{json, Value};
use std::{
    io::Read,
    net::{IpAddr, ToSocketAddrs},
    time::Duration,
};
use url::Url;

fn public(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v) => {
            let [a, b, c, _] = v.octets();
            !v.is_private()
                && !v.is_loopback()
                && !v.is_link_local()
                && !v.is_documentation()
                && a != 0
                && a < 224
                && !(a == 100 && (64..128).contains(&b))
                && !(a == 198 && matches!(b, 18 | 19))
                && !(a == 192 && ((b == 0 && c == 0) || (b == 88 && c == 99)))
        }
        IpAddr::V6(v) => {
            let [a, b, ..] = v.segments();
            (0x2000..0x4000).contains(&a)
                && a != 0x2002
                && !(a == 0x2001 && (b < 0x200 || b == 0xdb8))
        }
    }
}
fn get(mut url: Url, image: bool) -> Result<(Url, String, Vec<u8>)> {
    for _ in 0..5 {
        ensure!(
            matches!(url.scheme(), "http" | "https")
                && url.username().is_empty()
                && url.password().is_none()
                && url.port().is_none()
                && url.as_str().len() < 8192,
            "URL inválida"
        );
        let host = url
            .host_str()
            .context("URL sin dominio")?
            .trim_matches(&['[', ']'][..]);
        ensure!(
            ![".local", ".localhost", ".internal", ".lan", ".home"]
                .iter()
                .any(|e| host.trim_end_matches('.').ends_with(e))
                && (host.contains('.') || host.contains(':')),
            "Dominio local"
        );
        let mut addresses: Vec<_> = (host, url.port_or_known_default().unwrap())
            .to_socket_addrs()?
            .filter(|a| public(a.ip()))
            .collect();
        ensure!(!addresses.is_empty(), "Dirección no pública");
        addresses.sort_by_key(|a| a.is_ipv6());
        let client = Client::builder()
            .redirect(Policy::none())
            .no_proxy()
            .timeout(Duration::from_secs(8))
            .user_agent("Trama/2.0 (link preview)")
            .resolve_to_addrs(host, &addresses)
            .build()?;
        let mut response = client.get(url.clone()).send()?;
        if response.status().is_redirection() {
            url = url.join(
                response
                    .headers()
                    .get(header::LOCATION)
                    .context("Redirección inválida")?
                    .to_str()?,
            )?;
            continue;
        }
        ensure!(response.status().is_success(), "Página no disponible");
        let kind = response
            .headers()
            .get(header::CONTENT_TYPE)
            .context("Sin tipo")?
            .to_str()?
            .to_lowercase();
        let mime = kind.split(';').next().unwrap().trim();
        ensure!(
            if image {
                matches!(
                    mime,
                    "image/gif" | "image/webp" | "image/png" | "image/jpeg" | "image/avif"
                )
            } else {
                matches!(mime, "text/html" | "application/xhtml+xml")
            },
            "Formato incorrecto"
        );
        let limit = if image { 5 * 1024 * 1024 } else { 1024 * 1024 };
        let mut bytes = vec![];
        response.by_ref().take(limit + 1).read_to_end(&mut bytes)?;
        ensure!(
            !image || bytes.len() <= limit as usize,
            "Imagen demasiado grande"
        );
        return Ok((url, kind, bytes));
    }
    anyhow::bail!("Demasiadas redirecciones")
}
pub fn preview(value: &str) -> Result<Value> {
    let (url, kind, bytes) = get(Url::parse(value)?, false)?;
    let enc = kind
        .split("charset=")
        .nth(1)
        .and_then(|s| encoding_rs::Encoding::for_label(s.trim_matches('"').as_bytes()))
        .unwrap_or(encoding_rs::UTF_8);
    let html = Html::parse_document(&enc.decode(&bytes).0);
    let mut tags = std::collections::HashMap::new();
    let mut base = url;
    for el in html.select(&Selector::parse("head meta, head base").unwrap()) {
        if let Some(href) = el.attr("href") {
            if let Ok(next) = base.join(href) {
                base = next;
            }
        }
        if let (Some(name), Some(text)) = (
            el.attr("property").or_else(|| el.attr("name")),
            el.attr("content"),
        ) {
            tags.entry(name.to_lowercase()).or_insert(text.trim());
        }
    }
    let mut result = json!({"title":tags.get("og:title"),"description":tags.get("og:description"),"site":tags.get("og:site_name")});
    if let Some(src) = ["og:image:secure_url", "og:image", "og:image:url"]
        .iter()
        .find_map(|k| tags.get(*k))
    {
        if let Ok(target) = base.join(src) {
            if let Ok((_, mime, bytes)) = get(target, true) {
                result["image"] =
                    json!({"encoded":STANDARD.encode(bytes),"mime":mime.split(';').next()});
            }
        }
    }
    Ok(result)
}
