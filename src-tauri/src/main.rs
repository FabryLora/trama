#![windows_subsystem = "windows"]
mod assistant;
mod codex;
mod files;
mod mcp;
mod preview;
mod store;
mod update;
use anyhow::{ensure, Context, Result};
use serde_json::{json, Value};
use std::{fs, io::Write, path::PathBuf};
use store::Store;
use tauri::{Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};

fn process(window: WebviewWindow, op: String, data: Value) -> Result<Value> {
    let store = window.state::<Store>();
    let arg = |key: &str| data[key].as_str().context("Parámetro inválido");
    match op.as_str() {
        "init" => {
            let prefs = fs::read(store.root.join("preferences-import.json"))
                .ok()
                .and_then(|s| serde_json::from_slice::<Value>(&s).ok());
            Ok(
                json!({"root":store.root,"prefs":prefs,"version":update::CURRENT,
                "profile":std::env::var_os("TRAMA_TEST_PROFILE").is_some(),"updated":update::startup_token().is_some()}),
            )
        }
        "releaseNotes" => {
            open::that(update::release_notes(arg("version")?)?)?;
            Ok(Value::Null)
        }
        "updateReady" => {
            update::confirm_start(&store.root)?;
            Ok(Value::Null)
        }
        "updateCheck" | "updateDownload" | "updateApply" => {
            let updates = window.state::<update::UpdateState>();
            let mut updater = updates
                .try_lock()
                .map_err(|_| anyhow::anyhow!("Hay una actualización en curso."))?;
            match op.as_str() {
                "updateCheck" => updater.check(),
                "updateDownload" => {
                    updater.download(arg("version")?, |percent| {
                        let _ = window.eval(&format!("window.tramaUpdateProgress?.({percent})"));
                    })?;
                    Ok(Value::Null)
                }
                _ => {
                    updater.install(arg("version")?, &store)?;
                    codex::close();
                    window.destroy()?;
                    Ok(Value::Null)
                }
            }
        }
        "mcpCommand" => {
            let path = std::env::current_exe()?;
            Ok(json!(path.to_string_lossy()))
        }
        "mcpOpen" | "mcpNext" | "mcpReply" | "mcpClose" => {
            window.state::<mcp::Bridge>().call(&op, &data)
        }
        "load" => Ok(store.load(data["backup"] == true)?.unwrap_or_default()),
        "save" => {
            store.save(
                serde_json::from_value(data["patch"].clone())?,
                data["restore"] == true,
            )?;
            Ok(Value::Null)
        }
        "store" => Ok(json!(store.put(arg("src")?)?)),
        "embed" => Ok(json!(store.embed(arg("src")?)?)),
        "pick" => files::pick(&window, &store, &data),
        "chooseFolder" => files::choose_folder(&window),
        "openFolder" => files::open_folder(std::path::Path::new(arg("path")?)),
        "locate" => files::locate(&data),
        "export" | "import" | "saveImage" => files::transfer(&window, &store, &op, &data),
        "copy" => {
            let value = arg("text")?;
            ensure!(value.len() <= 24_000_000, "Texto demasiado largo");
            arboard::Clipboard::new()?.set_text(value.to_owned())?;
            Ok(Value::Null)
        }
        "link" => {
            let url = url::Url::parse(arg("url")?)?;
            ensure!(matches!(url.scheme(), "http" | "https"), "URL inválida");
            open::that(url.as_str())?;
            Ok(Value::Null)
        }
        "preview" => Ok(preview::preview(arg("url")?).unwrap_or_default()),
        "theme" => {
            let theme = match data["theme"].as_str() {
                Some("dark") => Some(tauri::Theme::Dark),
                Some("light") => Some(tauri::Theme::Light),
                _ => None,
            };
            window.set_theme(theme)?;
            Ok(Value::Null)
        }
        "finish" => {
            codex::close();
            window.destroy()?;
            Ok(Value::Null)
        }
        "cancelPlan" => {
            assistant::cancel(arg("id")?);
            Ok(Value::Null)
        }
        "catalog" | "connect" | "generate" | "cancel" | "cancelLogin" => codex::call(&op, &data),
        _ => anyhow::bail!("Operación desconocida"),
    }
}
#[tauri::command]
async fn call(window: WebviewWindow, op: String, data: Value) -> Result<Value, String> {
    if op == "localModels" {
        return assistant::models().await.map_err(|err| err.to_string());
    }
    if op == "askBoard" {
        return assistant::ask(data).await.map_err(|err| err.to_string());
    }
    if op == "planBoard" {
        return assistant::plan(data).await.map_err(|err| err.to_string());
    }
    tauri::async_runtime::spawn_blocking(move || {
        process(window, op, data).map_err(|e| format!("{e:#}"))
    })
    .await
    .map_err(|e| e.to_string())?
}
#[tauri::command]
fn media_chunk(store: tauri::State<Store>, request: tauri::ipc::Request<'_>) -> Result<(), String> {
    let run = || -> Result<()> {
        let name = request
            .headers()
            .get("x-trama-media")
            .context("Falta el identificador")?
            .to_str()?;
        let key = format!("media/{name}");
        ensure!(store::valid_file(&key), "Nombre inválido");
        let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
            anyhow::bail!("Faltan datos")
        };
        let tmp = store.root.join("media").join(format!("{name}.partial"));
        let mut f = fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(&tmp)?;
        f.write_all(bytes)?;
        if request.headers().contains_key("x-trama-final") {
            f.sync_all()?;
            drop(f);
            let dest = store.root.join(key);
            ensure!(!dest.try_exists()?, "Archivo existente");
            fs::rename(tmp, dest)?;
        }
        Ok(())
    };
    run().map_err(|e| e.to_string())
}
fn main() {
    if std::env::args_os().nth(1).as_deref() == Some(std::ffi::OsStr::new("--mcp")) {
        mcp::stdio();
        return;
    }
    if update::run_helper() {
        return;
    }
    let test = std::env::var_os("TRAMA_TEST_PROFILE").map(PathBuf::from);
    let hidden = test.is_some() && std::env::var_os("TRAMA_TEST_HIDDEN").is_some();
    let mut builder = tauri::Builder::default();
    if test.is_none() {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }));
    }
    builder
        .invoke_handler(tauri::generate_handler![call, media_chunk])
        .setup(move |app| {
            let legacy = if let Some(dir) = &test {
                dir.join("legacy")
            } else {
                app.path().data_dir()?.join("Trama")
            };
            let root = test.clone().unwrap_or(app.path().app_data_dir()?);
            let store = Store::new(root.clone(), legacy)?;
            for dir in ["blobs", "media"] {
                app.asset_protocol_scope().allow_directory(root.join(dir), false)?;
            }
            app.manage(mcp::Bridge::new(root.clone()));
            app.manage(store);
            app.manage(update::UpdateState::default());
            let w = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("Trama")
                .inner_size(1440., 940.)
                .min_inner_size(820., 600.)
                .disable_drag_drop_handler()
                .data_directory(root.join("WebView"))
                .visible(!hidden)
                .on_navigation(|url| matches!(url.host_str(), Some("tauri.localhost")) || url.scheme() == "about")
                .on_new_window(|_, _| tauri::webview::NewWindowResponse::Deny)
                .build()?;
            files::watch_file_drops(&w)?;
            let window = w.clone();
            w.on_window_event(move |event| {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = window.eval(
                        "window.tramaClose ? window.tramaClose() : window.__TAURI__.core.invoke('call',{op:'finish',data:{}})"
                    );
                }
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("No se pudo iniciar Trama");
    codex::close();
}
