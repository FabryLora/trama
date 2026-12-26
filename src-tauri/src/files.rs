use crate::store::{atomic, stamp, valid_file, Store};
use anyhow::{ensure, Context, Result};
use serde_json::{json, Value};
use std::{
    fs,
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::Command,
    time::UNIX_EPOCH,
};
use tauri::{Manager, WebviewWindow};

// HTML drag and drop keeps the board tools working. WebView2 also lets us
// retrieve the path of a real file handed to the page by the user.
pub fn watch_file_drops(window: &WebviewWindow) -> Result<()> {
    use webview2_com::{
        CoTaskMemPWSTR,
        Microsoft::Web::WebView2::Win32::{
            ICoreWebView2File, ICoreWebView2WebMessageReceivedEventArgs2,
        },
        WebMessageReceivedEventHandler,
    };
    use windows_core::{Interface, HSTRING, PWSTR};
    // WebView2 COM objects are accessed only on the WebView's UI thread.
    window.with_webview(|webview| unsafe {
        let Ok(view) = webview.controller().CoreWebView2() else {
            return;
        };
        let mut token = 0;
        let handler = WebMessageReceivedEventHandler::create(Box::new(move |sender, args| {
            let (Some(sender), Some(args)) = (sender, args) else {
                return Ok(());
            };
            let Ok(extra) = args.cast::<ICoreWebView2WebMessageReceivedEventArgs2>() else {
                return Ok(());
            };
            let Ok(objects) = extra.AdditionalObjects() else {
                return Ok(());
            };
            let mut count = 0;
            objects.Count(&mut count)?;
            if count != 1 {
                return Ok(());
            }
            let mut source = PWSTR::null();
            args.Source(&mut source)?;
            if !CoTaskMemPWSTR::from(source)
                .to_string()
                .starts_with("http://tauri.localhost/")
            {
                return Ok(());
            }
            let mut message = PWSTR::null();
            args.TryGetWebMessageAsString(&mut message)?;
            let message = CoTaskMemPWSTR::from(message).to_string();
            let Some(id) = message
                .strip_prefix("trama-file:")
                .filter(|s| uuid::Uuid::parse_str(s).is_ok())
            else {
                return Ok(());
            };
            let file = objects.GetValueAtIndex(0)?.cast::<ICoreWebView2File>()?;
            let mut path = PWSTR::null();
            file.Path(&mut path)?;
            let path = PathBuf::from(CoTaskMemPWSTR::from(path).to_string());
            let response = json!({"tramaFile":id, "source": image_info(&path)});
            sender.PostWebMessageAsJson(&HSTRING::from(response.to_string()))
        }));
        let _ = view.add_WebMessageReceived(&handler, &mut token);
    })?;
    Ok(())
}

fn ext(path: &Path) -> String {
    path.extension()
        .unwrap_or_default()
        .to_string_lossy()
        .to_ascii_lowercase()
}
pub fn image_info(path: &Path) -> Option<Value> {
    if !path.is_absolute()
        || !matches!(
            ext(path).as_str(),
            "png" | "webp" | "gif" | "bmp" | "jpg" | "jpeg" | "avif"
        )
    {
        return None;
    }
    let file = fs::metadata(path).ok()?;
    if !file.is_file() {
        return None;
    }
    let modified = file
        .modified()
        .ok()?
        .duration_since(UNIX_EPOCH)
        .ok()?
        .as_secs_f64()
        * 1000.;
    Some(json!({"path":path,"size":file.len(),"modified":modified}))
}
fn safe_name(value: &str) -> String {
    let s: String = value
        .chars()
        .filter(|c| !c.is_control() && !r#"<>:"/\|?*"#.contains(*c))
        .take(95)
        .collect();
    let name = s.trim_matches(&[' ', '.'][..]);
    if name.is_empty() {
        "Trama".into()
    } else {
        name.to_owned()
    }
}
pub fn locate(data: &Value) -> Result<Value> {
    for file in data["files"].as_array().context("Faltan archivos")? {
        let Some(path) = file["path"].as_str().map(PathBuf::from) else {
            continue;
        };
        let Some(current) = image_info(&path) else {
            continue;
        };
        if current["size"] != file["size"]
            || (current["modified"].as_f64().unwrap()
                - file["modified"].as_f64().unwrap_or_default())
            .abs()
                > 0.01
        {
            continue;
        }
        if data["reveal"] == true {
            Command::new("explorer.exe")
                .arg(format!("/select,{}", path.display()))
                .creation_flags(0x08000000)
                .spawn()?;
        }
        return Ok(json!(true));
    }
    Ok(json!(false))
}
pub fn choose_folder(win: &WebviewWindow) -> Result<Value> {
    let Some(path) = rfd::FileDialog::new()
        .set_parent(win)
        .set_title("Vincular una carpeta de este equipo")
        .pick_folder()
    else {
        return Ok(Value::Null);
    };
    validate_folder(&path)?;
    Ok(json!(path))
}

fn validate_folder(path: &Path) -> Result<()> {
    use std::path::{Component, Prefix};
    let Some(Component::Prefix(prefix)) = path.components().next() else {
        anyhow::bail!("Elegí una carpeta local de Windows")
    };
    ensure!(
        matches!(prefix.kind(), Prefix::Disk(_)) && path.is_absolute() && path.is_dir(),
        "No se encontró la carpeta local. Volvé a vincularla."
    );
    Ok(())
}

#[test]
fn folder_links_accept_only_existing_local_directories() -> Result<()> {
    let temp = tempfile::tempdir()?;
    let folder = temp.path().join("Música y arte");
    fs::create_dir(&folder)?;
    validate_folder(&folder)?;
    let file = folder.join("test.txt");
    fs::write(&file, b"test")?;
    assert!(validate_folder(&file).is_err());
    assert!(validate_folder(Path::new(".")).is_err());
    assert!(validate_folder(Path::new(r"\\server\share")).is_err());
    assert!(validate_folder(Path::new("https://example.org")).is_err());
    Ok(())
}

pub fn open_folder(path: &Path) -> Result<Value> {
    validate_folder(path)?;
    Command::new("explorer.exe")
        .arg(path)
        .creation_flags(0x08000000)
        .spawn()?;
    Ok(Value::Null)
}

pub fn pick(win: &WebviewWindow, store: &Store, data: &Value) -> Result<Value> {
    let video = data["kind"] == "video";
    let audio = data["kind"] == "audio";
    let exts: &[&str] = if video {
        &["mp4", "m4v", "webm"]
    } else if audio {
        &["mp3", "m4a", "wav", "ogg", "flac"]
    } else if data["kind"] == "icon" {
        &[
            "png", "jpg", "jpeg", "webp", "gif", "bmp", "avif", "ico", "svg",
        ]
    } else if data["kind"] == "spritesheet" {
        &["png", "jpg", "jpeg", "webp", "bmp", "avif"]
    } else {
        &["png", "jpg", "jpeg", "webp", "gif", "bmp", "avif"]
    };
    let dialog = rfd::FileDialog::new().set_parent(win).add_filter(
        if video {
            "Videos"
        } else if audio {
            "Audio"
        } else {
            "Imágenes"
        },
        exts,
    );
    let files = if data["multiple"] == true {
        dialog.pick_files().unwrap_or_default()
    } else {
        dialog.pick_file().into_iter().collect()
    };
    let mut out = vec![];
    for path in files {
        let suffix = ext(&path);
        ensure!(exts.contains(&suffix.as_str()), "Extensión no admitida");
        let name = path
            .file_name()
            .context("Nombre de archivo no válido")?
            .to_string_lossy();
        if video || audio {
            let id = format!(
                "media/{}.{}",
                stamp(),
                if suffix == "m4v" { "mp4" } else { &suffix }
            );
            let tmp = tempfile::NamedTempFile::new_in(store.root.join("media"))?;
            fs::copy(path.as_path(), tmp.path())?;
            tmp.persist_noclobber(store.root.join(&id))?;
            out.push(json!({"name":name,"media":id}));
        } else {
            ensure!(
                fs::metadata(&path)?.len() <= 30 * 1024 * 1024,
                "Imagen de más de 30 MB"
            );
            win.asset_protocol_scope().allow_file(&path)?;
            let subtype = match suffix.as_str() {
                "jpg" => "jpeg",
                "ico" => "x-icon",
                "svg" => "svg+xml",
                other => other,
            };
            let source = if data["kind"] == "icon" {
                json!({"path": path})
            } else {
                image_info(&path).context("No se pudo leer el archivo")?
            };
            out.push(json!({"name": name, "source": source, "mime": format!("image/{subtype}")}));
        }
    }
    Ok(json!(out))
}

pub fn transfer(win: &WebviewWindow, store: &Store, op: &str, data: &Value) -> Result<Value> {
    let dialog = rfd::FileDialog::new().set_parent(win);
    if op == "saveImage" {
        let src = data["src"].as_str().context("Falta una imagen")?;
        let bytes = match src {
            "assets/costa.webp" => include_bytes!("../../src/assets/costa.webp").to_vec(),
            "assets/materiales.webp" => include_bytes!("../../src/assets/materiales.webp").to_vec(),
            _ => {
                ensure!(
                    valid_file(src) && src.starts_with("blobs/"),
                    "Formato desconocido"
                );
                fs::read(store.root.join(src))?
            }
        };
        let extension = src.rsplit('.').next().unwrap();
        let exts = if extension == "jpeg" {
            vec!["jpg", "jpeg"]
        } else {
            vec![extension]
        };
        let name = safe_name(data["title"].as_str().unwrap_or("Imagen"));
        let Some(path) = dialog
            .set_title("Guardar imagen")
            .set_directory(win.path().download_dir()?)
            .set_file_name(format!("{name}.{}", exts[0]))
            .add_filter("Imagen", &exts)
            .save_file()
        else {
            return Ok(Value::Null);
        };
        ensure!(exts.contains(&ext(&path).as_str()), "Extensión no válida");
        atomic(&path, &bytes)?;
        return Ok(image_info(&path).unwrap_or_default());
    }
    let dialog = dialog.add_filter("Tableros de Trama", &["json"]);
    if op == "export" {
        let name = safe_name(data["name"].as_str().unwrap_or("Trama"));
        let Some(path) = dialog
            .set_title("Exportar tablero de Trama")
            .set_directory(win.path().document_dir()?)
            .set_file_name(format!("{name}.trama.json"))
            .save_file()
        else {
            return Ok(json!(false));
        };
        ensure!(ext(&path) == "json", "El archivo debe ser JSON");
        atomic(
            &path,
            data["text"].as_str().context("Faltan datos")?.as_bytes(),
        )?;
        return Ok(json!(true));
    }
    let Some(path) = dialog.set_title("Importar tableros de Trama").pick_file() else {
        return Ok(Value::Null);
    };
    ensure!(
        fs::metadata(&path)?.len() <= 128 * 1024 * 1024,
        "El archivo supera los 128 MB"
    );
    Ok(Value::String(fs::read_to_string(path)?))
}
