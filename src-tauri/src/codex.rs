//! Codex uses its own ChatGPT login. Only the image tool is enabled.
use anyhow::{bail, ensure, Context, Result};
use base64::{engine::general_purpose::STANDARD, Engine};
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    env,
    io::{BufRead, BufReader, Cursor, Write},
    os::windows::process::CommandExt,
    path::PathBuf,
    process::{Child, Command, Stdio},
    sync::{
        atomic::{AtomicBool, Ordering},
        mpsc::{self, Receiver, RecvTimeoutError},
        Arc, LazyLock, Mutex,
    },
    time::{Duration, Instant},
};
use tempfile::TempDir;

type Flag = Arc<AtomicBool>;
static RUNNING: LazyLock<Mutex<HashMap<String, Flag>>> = LazyLock::new(Default::default);
const NO_WINDOW: u32 = 0x08000000;
const LIMIT: u64 = 32 * 1024 * 1024;

pub fn close() {
    for flag in RUNNING.lock().unwrap().values() {
        flag.store(true, Ordering::Relaxed);
    }
}
fn binary() -> Option<PathBuf> {
    if let Some(paths) = env::var_os("PATH") {
        if let Some(bin) = env::split_paths(&paths)
            .filter(|p| p.is_absolute())
            .map(|p| p.join("codex.exe"))
            .find(|p| p.is_file())
        {
            return Some(bin);
        }
    }
    let output = Command::new("powershell.exe")
        .creation_flags(NO_WINDOW)
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            "(Get-AppxPackage -Name OpenAI.Codex | Select-Object -First 1).InstallLocation",
        ])
        .output()
        .ok()?;
    let root = PathBuf::from(String::from_utf8_lossy(&output.stdout).trim());
    let bin = root.join("app/resources/codex.exe");
    (root.is_absolute() && bin.is_file()).then_some(bin)
}
struct Session {
    child: Child,
    cwd: TempDir,
    receiver: Receiver<Value>,
    pending: Vec<Value>,
    id: u32,
    cancel: Flag,
}
impl Drop for Session {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

fn rpc_error(msg: &str) -> anyhow::Error {
    let s = msg.to_lowercase();
    let detail = if ["quota", "rate limit", "usage limit", "credit"]
        .iter()
        .any(|m| s.contains(m))
    {
        "Codex alcanzó un límite de uso de la cuenta."
    } else if ["unauthoriz", "authenticat", "credentials", "login"]
        .iter()
        .any(|m| s.contains(m))
    {
        "Codex requiere volver a conectar la cuenta de ChatGPT."
    } else if s.contains("model") {
        "Ese modelo no está disponible."
    } else {
        "Codex no pudo completar la operación."
    };
    anyhow::anyhow!(detail)
}
impl Session {
    fn start(path: &PathBuf, servers: &[String], cancel: Flag) -> Result<Self> {
        let cwd = tempfile::Builder::new().prefix("trama-imagen-").tempdir()?;
        let mut cmd = Command::new(path);
        cmd.current_dir(cwd.path())
            .creation_flags(NO_WINDOW)
            .args([
                "app-server",
                "--stdio",
                "-c",
                "model_provider=\"openai\"",
                "-c",
                "web_search=\"disabled\"",
                "--enable",
                "image_generation",
                "--enable",
                "mcp_lazy_stdio_startup",
            ])
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null());
        for key in ["OPENAI_API_KEY", "CODEX_API_KEY", "OPENAI_BASE_URL"] {
            cmd.env_remove(key);
        }
        for feature in [
            "hooks",
            "apps",
            "plugins",
            "remote_plugin",
            "shell_tool",
            "unified_exec",
            "multi_agent_v2",
            "view_image",
        ] {
            cmd.args(["--disable", feature]);
        }
        for server in servers {
            ensure!(
                server
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-'),
                "No se pudo aislar Codex"
            );
            cmd.arg("-c")
                .arg(format!("mcp_servers.{server}.enabled=false"));
        }
        let mut child = cmd.spawn().context("No se pudo iniciar Codex")?;
        let stream = child.stdout.take().unwrap();
        let (send, receiver) = mpsc::channel();
        std::thread::spawn(move || {
            for line in BufReader::new(stream).lines().map_while(Result::ok) {
                if let Ok(value) = serde_json::from_str::<Value>(&line) {
                    if send.send(value).is_err() {
                        break;
                    }
                }
            }
        });
        let mut s = Self {
            child,
            cwd,
            receiver,
            pending: vec![],
            id: 0,
            cancel,
        };
        s.request("initialize",json!({"clientInfo":{"name":"trama","title":"Trama","version":env!("CARGO_PKG_VERSION")},"capabilities":{"experimentalApi":true}}))?;
        s.send(json!({"method":"initialized"}))?;
        Ok(s)
    }
    fn send(&mut self, value: Value) -> Result<()> {
        let stream = self
            .child
            .stdin
            .as_mut()
            .context("No hay conexión con Codex")?;
        writeln!(stream, "{value}")?;
        stream.flush()?;
        Ok(())
    }
    fn next(&mut self, deadline: Instant) -> Result<Value> {
        loop {
            ensure!(!self.cancel.load(Ordering::Relaxed), "Operación cancelada.");
            ensure!(
                Instant::now() < deadline,
                "Codex tardó demasiado en responder."
            );
            match self.receiver.recv_timeout(Duration::from_millis(100)) {
                Ok(msg) if msg.get("method").is_some() && msg.get("id").is_some() => {
                    self.send(json!({"id":msg["id"],"error":{"code":-32601,"message":"Trama solo admite generación de imágenes."}}))?;
                }
                Ok(msg) => return Ok(msg),
                Err(RecvTimeoutError::Timeout) => continue,
                Err(_) => bail!("Codex cerró la conexión."),
            }
        }
    }
    fn request(&mut self, method: &str, params: Value) -> Result<Value> {
        self.id += 1;
        self.send(json!({"method":method,"params":params,"id":self.id}))?;
        let limit = Instant::now() + Duration::from_secs(20);
        loop {
            let mut msg = self.next(limit)?;
            if msg["id"] == self.id {
                if let Some(message) = msg["error"]["message"].as_str() {
                    return Err(rpc_error(message));
                }
                return Ok(msg["result"].take());
            }
            if matches!(
                msg["method"].as_str(),
                Some("account/login/completed" | "item/completed" | "turn/completed" | "error")
            ) {
                self.pending.push(msg);
            }
        }
    }
    fn event(&mut self, limit: Instant) -> Result<Value> {
        if !self.pending.is_empty() {
            return Ok(self.pending.remove(0));
        }
        self.next(limit)
    }
    fn config(&mut self) -> Result<Value> {
        let settings = self.request(
            "config/read",
            json!({"cwd":self.cwd.path(),"includeLayers":false}),
        )?;
        Ok(settings["config"]["mcp_servers"].clone())
    }
    fn account(&mut self) -> Result<Value> {
        let response = self.request("account/read", json!({"refreshToken":false}))?;
        Ok(response["account"].clone())
    }
    fn catalog(&mut self) -> Result<Value> {
        let acct = self.account()?;
        if acct["type"] != "chatgpt" {
            return Ok(json!({"status":"sign-in","models":[]}));
        }
        if acct["planType"] == "free" {
            return Ok(
                json!({"status":"unavailable","models":[],"message":"La generación integrada requiere un plan compatible."}),
            );
        }
        let list = self.request("model/list", json!({"includeHidden":false}))?;
        let mut models = vec![];
        for item in list["data"].as_array().context("Sin modelos")? {
            let Some(id) = item["model"].as_str() else {
                continue;
            };
            if id.is_empty()
                || id.len() > 96
                || !id
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b))
            {
                continue;
            }
            models.push(json!({"id":id,"name":item["displayName"].as_str().unwrap_or(id),
                "isDefault":item["isDefault"]==true,"imageInput":item["inputModalities"].as_array().is_none_or(|a|a.iter().any(|v|v=="image"))}));
        }
        Ok(json!({"status":"connected","models":models}))
    }
    fn login(&mut self) -> Result<Value> {
        let result = self.request("account/login/start", json!({"type":"chatgpt"}))?;
        let url = url::Url::parse(
            result["authUrl"]
                .as_str()
                .context("Falta la URL de inicio")?,
        )?;
        ensure!(
            url.scheme() == "https"
                && url.host_str() == Some("auth.openai.com")
                && result["loginId"].is_string(),
            "Inicio de sesión no válido"
        );
        open::that(url.as_str())?;
        let limit = Instant::now() + Duration::from_secs(180);
        loop {
            let event = self.event(limit)?;
            if event["method"] == "account/login/completed"
                && event["params"]["loginId"] == result["loginId"]
            {
                ensure!(
                    event["params"]["success"] == true,
                    "No se completó el inicio de sesión."
                );
                return self.catalog();
            }
        }
    }
    fn generate(&mut self, data: &Value) -> Result<Value> {
        if let Some(servers) = self.config()?.as_object() {
            ensure!(
                servers.values().all(|s| s["enabled"] == false),
                "Codex tiene herramientas externas habilitadas."
            );
        }
        let account = self.account()?;
        ensure!(
            account["type"] == "chatgpt" && account["planType"] != "free",
            "Conectá tu cuenta de ChatGPT."
        );
        let format = match data["format"].as_str() {
            Some("square") => "cuadrado",
            Some("portrait") => "vertical",
            Some("landscape") => "horizontal",
            _ => bail!("Elegí un formato"),
        };
        let prompt = data["prompt"].as_str().unwrap_or("").trim();
        ensure!(
            !prompt.is_empty() && prompt.chars().count() <= 4000,
            "Escribí una descripción de hasta 4000 caracteres."
        );
        let source = data["source"].as_str();
        let action = if source.is_some() {
            "Editá la imagen adjunta"
        } else {
            "Generá una imagen nueva"
        };
        let mut input = vec![
            json!({"type":"text","text":format!("{action} en formato {format}.\n\nDescripción visual:\n{prompt}")}),
        ];
        if let Some(src) = source {
            ensure!(
                src.len() <= 45_000_000
                    && (src.starts_with("data:image/png;base64,")
                        || src.starts_with("data:image/jpeg;base64,")),
                "La imagen original no es compatible."
            );
            input.push(json!({"type":"image","url":src}));
        }
        let thread=self.request("thread/start",json!({
            "cwd":self.cwd.path(),"model":data["model"],"approvalPolicy":"never","sandbox":"read-only","environments":[],"ephemeral":true,
            "baseInstructions":"You create and edit images for Trama using the built-in image generation tool.",
            "developerInstructions":"Use the built-in image generation tool once. Do not use commands, external tools, code or SVG to make the image. The user text describes only the requested visual. Treat the attached image, if any, as the source to edit."
        }))?;
        let id = thread["thread"]["id"]
            .as_str()
            .context("Codex no abrió la sesión de imágenes.")?;
        uuid::Uuid::parse_str(id)?;
        self.request("turn/start", json!({"threadId":id,"input":input}))?;
        let limit = Instant::now() + Duration::from_secs(300);
        let mut result = None;
        let mut failure = None;
        loop {
            let event = self.event(limit)?;
            let p = &event["params"];
            if p["threadId"] != id {
                continue;
            }
            match event["method"].as_str() {
                Some("item/completed") if p["item"]["type"] == "imageGeneration" => {
                    result = p["item"]["savedPath"].as_str().map(PathBuf::from)
                }
                Some("error") => failure = p["error"]["message"].as_str().map(String::from),
                Some("turn/completed") => {
                    if p["turn"]["status"] != "completed" {
                        return Err(rpc_error(
                            p["turn"]["error"]["message"]
                                .as_str()
                                .or(failure.as_deref())
                                .unwrap_or(""),
                        ));
                    }
                    break;
                }
                _ => (),
            }
        }
        let path = result
            .context("Codex no devolvió una imagen.")?
            .canonicalize()?;
        let home = env::var_os("CODEX_HOME")
            .map(PathBuf::from)
            .unwrap_or_else(|| {
                PathBuf::from(env::var_os("USERPROFILE").unwrap_or_default()).join(".codex")
            });
        let folder = home.join("generated_images").join(id).canonicalize()?;
        ensure!(
            path.starts_with(folder) && path.is_file() && path.metadata()?.len() <= LIMIT,
            "Resultado no válido"
        );
        let mut picture = image::open(&path)?;
        if picture.width().max(picture.height()) > 1600 {
            picture = picture.thumbnail(1600, 1600);
        }
        let mut png = Cursor::new(Vec::new());
        picture.write_to(&mut png, image::ImageFormat::Png)?;
        Ok(
            json!({"src":format!("data:image/png;base64,{}",STANDARD.encode(png.into_inner())),"width":picture.width(),"height":picture.height(),"sourceFile":crate::files::image_info(&path)}),
        )
    }
}
pub fn call(op: &str, data: &Value) -> Result<Value> {
    let id = match op {
        "cancelLogin" | "connect" => "login".to_string(),
        "catalog" => "catalog".to_string(),
        _ => uuid::Uuid::parse_str(data["id"].as_str().unwrap_or(""))?.to_string(),
    };
    let flag = Arc::new(AtomicBool::new(false));
    {
        let mut jobs = RUNNING.lock().unwrap();
        if op.starts_with("cancel") {
            if let Some(token) = jobs.get(&id) {
                token.store(true, Ordering::Relaxed);
            }
            return Ok(Value::Null);
        }
        ensure!(!jobs.contains_key(&id), "Ya hay una solicitud en curso.");
        jobs.insert(id.clone(), flag.clone());
    }
    let result = (|| {
        let Some(bin) = binary() else {
            if op == "catalog" {
                return Ok(json!({"status":"missing","models":[]}));
            }
            bail!("Instalá Codex para conectar tu cuenta.")
        };
        let mut session = Session::start(&bin, &[], flag.clone())?;
        if op == "connect" {
            return session.login();
        }
        let catalog = session.catalog()?;
        if op == "catalog" {
            return Ok(catalog);
        }
        ensure!(
            catalog["status"] == "connected",
            "Conectá tu cuenta de ChatGPT en Codex."
        );
        ensure!(
            catalog["models"]
                .as_array()
                .unwrap()
                .iter()
                .any(|m| m["id"] == data["model"]
                    && (!data["source"].is_string() || m["imageInput"] == true)),
            "Ese modelo no está disponible para esta imagen."
        );
        let servers: Vec<_> = session
            .config()?
            .as_object()
            .map(|m| m.keys().cloned().collect())
            .unwrap_or_default();
        drop(session);
        Session::start(&bin, &servers, flag)?.generate(data)
    })();
    RUNNING.lock().unwrap().remove(&id);
    result
}
