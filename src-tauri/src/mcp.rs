//! Local MCP stdio adapter. The open webview owns all reads and previews.
//! A different per-user inbox is allocated on each explicit sharing grant.
use anyhow::{ensure, Context, Result};
use serde_json::{json, Value};
use std::{
    fs,
    io::{self, BufRead, Read, Write},
    path::{Path, PathBuf},
    sync::Mutex,
    time::{Duration, Instant},
};
use uuid::Uuid;

const LIMIT: u64 = 512 * 1024;
pub struct Bridge {
    root: PathBuf,
    session: Mutex<Option<tempfile::TempDir>>,
}

fn publish(path: &Path, bytes: &[u8]) -> Result<()> {
    let mut file = tempfile::NamedTempFile::new_in(path.parent().unwrap())?;
    file.write_all(bytes)?;
    file.persist(path)?;
    Ok(())
}

fn inbox(root: &Path) -> Result<PathBuf> {
    let key = fs::read_to_string(root.join("mcp-session"))
        .context("Abrí Trama y elegí Compartir por MCP en el menú del tablero.")?;
    let id = Uuid::parse_str(&key)?;
    let dir = root.join(format!("mcp-{id}"));
    ensure!(dir.is_dir(), "Volvé a compartir el tablero desde Trama.");
    Ok(dir)
}

impl Bridge {
    pub fn new(root: PathBuf) -> Self {
        Self {
            root,
            session: Mutex::new(None),
        }
    }

    pub fn call(&self, op: &str, data: &Value) -> Result<Value> {
        let mut session = self.session.lock().unwrap();
        let marker = self.root.join("mcp-session");
        if op == "mcpOpen" {
            let id = Uuid::new_v4().to_string();
            let dir = tempfile::Builder::new()
                .prefix(&format!("mcp-{id}"))
                .rand_bytes(0)
                .tempdir_in(&self.root)?;
            publish(&marker, id.as_bytes())?;
            *session = Some(dir);
        } else if op == "mcpClose" {
            if let Some(dir) = session.take() {
                if inbox(&self.root).ok().as_deref() == Some(dir.path()) {
                    let _ = fs::remove_file(marker);
                }
            }
        } else {
            let dir = session.as_ref().context("Sin compartir")?.path();
            if op == "mcpReply" {
                let id = Uuid::parse_str(data["id"].as_str().context("Falta id")?)?;
                publish(
                    &dir.join(format!("{id}.res")),
                    &serde_json::to_vec(&data["result"])?,
                )?;
            } else if op == "mcpNext" {
                for entry in fs::read_dir(dir)? {
                    let path = entry?.path();
                    if path.extension().and_then(|v| v.to_str()) != Some("req") {
                        continue;
                    }
                    let Ok(id) = Uuid::parse_str(&path.file_stem().unwrap().to_string_lossy())
                    else {
                        continue;
                    };
                    let mut bytes = Vec::new();
                    fs::File::open(&path)?
                        .take(LIMIT + 1)
                        .read_to_end(&mut bytes)?;
                    fs::remove_file(path)?;
                    if bytes.len() <= LIMIT as usize {
                        if let Ok(request) = serde_json::from_slice::<Value>(&bytes) {
                            return Ok(json!({"id":id.to_string(),"request":request}));
                        }
                    }
                }
            }
        }
        Ok(Value::Null)
    }
}

fn forward(root: &Path, params: &Value) -> Result<Value> {
    let dir = inbox(root)?;
    let id = Uuid::new_v4();
    let req = dir.join(format!("{id}.req"));
    let res = dir.join(format!("{id}.res"));
    let mut data = params.clone();
    ensure!(data.is_object(), "Parámetros inválidos.");
    data["expires"] = json!(
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)?
            .as_millis()
            + 12000
    );
    let bytes = serde_json::to_vec(&data)?;
    ensure!(
        bytes.len() <= LIMIT as usize,
        "Dividí el pedido en propuestas más pequeñas."
    );
    publish(&req, &bytes)?;
    let start = Instant::now();
    while start.elapsed() < Duration::from_secs(15) {
        if res.is_file() {
            let body = fs::read(&res)?;
            fs::remove_file(&res)?;
            return Ok(serde_json::from_slice(&body)?);
        }
        ensure!(dir.is_dir(), "Se dejó de compartir el tablero.");
        std::thread::sleep(Duration::from_millis(60));
    }
    let _ = fs::remove_file(req);
    anyhow::bail!("Trama tardó en responder. Revisá la ventana del tablero.")
}

fn reply(root: &Path, input: Value) -> Option<Value> {
    let id = input.get("id")?;
    let result = match input["method"].as_str()? {
        "initialize" => {
            let version = match input["params"]["protocolVersion"].as_str() {
                Some(v @ ("2024-11-05" | "2025-03-26" | "2025-06-18" | "2025-11-25")) => v,
                _ => "2025-06-18",
            };
            json!({"protocolVersion":version,"capabilities":{"tools":{}},
                "serverInfo":{"name":"trama","version":env!("CARGO_PKG_VERSION")}})
        }
        "ping" => json!({}),
        "tools/list" => serde_json::from_str(include_str!("../../src/mcp-tools.json")).unwrap(),
        "tools/call" => {
            let params = &input["params"];
            let result = match params["name"].as_str() {
                Some("trama_read_board" | "trama_preview_changes" | "trama_proposal_status") => {
                    forward(root, params).unwrap_or_else(|e| json!({"error":format!("{e:#}")}))
                }
                _ => json!({"error":"Herramienta desconocida"}),
            };
            json!({"content":[{"type":"text","text":result.to_string()}],"isError":result.get("error").is_some()})
        }
        _ => {
            return Some(
                json!({"jsonrpc":"2.0","id":id,"error":{"code":-32601,"message":"Método desconocido"}}),
            )
        }
    };
    Some(json!({"jsonrpc":"2.0","id":id,"result":result}))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stdio_discovers_tools_even_when_no_board_is_granted() {
        let base = tempfile::tempdir().unwrap();
        let call = |method: &str| reply(base.path(), json!({"id":3,"method":method})).unwrap();
        assert_eq!(
            call("tools/list")["result"]["tools"]
                .as_array()
                .unwrap()
                .len(),
            3
        );
        assert_eq!(call("ping")["result"], json!({}));
        assert_eq!(call("trama_apply")["error"]["code"], -32601);
        assert!(reply(base.path(), json!({"method":"notifications/initialized"})).is_none());
        assert!(forward(base.path(), &json!({"name":"trama_read_board"})).is_err());
    }

    #[test]
    fn closing_a_grant_removes_its_inbox_and_invalidates_old_requests() -> Result<()> {
        let base = tempfile::tempdir()?;
        let bridge = Bridge::new(base.path().to_owned());
        bridge.call("mcpOpen", &Value::Null)?;
        let first = inbox(base.path())?;
        let id = Uuid::new_v4();
        publish(
            &first.join(format!("{id}.req")),
            br#"{"name":"trama_read_board"}"#,
        )?;
        let packet = bridge.call("mcpNext", &Value::Null)?;
        assert_eq!(packet["request"]["name"], "trama_read_board");
        assert!(bridge.call("mcpNext", &Value::Null)?.is_null());
        bridge.call("mcpClose", &Value::Null)?;
        assert!(!first.exists());
        assert!(inbox(base.path()).is_err());
        bridge.call("mcpOpen", &Value::Null)?;
        assert_ne!(first, inbox(base.path())?);
        assert!(bridge.call("mcpReply", &json!({"id":"../test"})).is_err());
        Ok(())
    }
}

pub fn stdio() {
    let root = std::env::var_os("TRAMA_TEST_PROFILE")
        .map(PathBuf::from)
        .or_else(|| {
            std::env::var_os("APPDATA").map(|dir| PathBuf::from(dir).join("studio.trama.desktop"))
        });
    let Some(root) = root else { return };
    let mut input = io::stdin().lock();
    let mut output = io::stdout().lock();
    loop {
        let mut line = Vec::new();
        match input.by_ref().take(LIMIT + 1).read_until(b'\n', &mut line) {
            Ok(0) | Err(_) => break,
            _ if line.len() as u64 > LIMIT => break,
            _ => {}
        }
        let result = match serde_json::from_slice(&line) {
            Ok(value) => reply(&root, value),
            Err(_) => Some(
                json!({"jsonrpc":"2.0","id":null,"error":{"code":-32700,"message":"Parse error"}}),
            ),
        };
        if let Some(message) = result {
            if writeln!(output, "{message}")
                .and_then(|_| output.flush())
                .is_err()
            {
                break;
            }
        }
    }
}
