//! Portable Windows releases. Only native code chooses URLs, paths and binaries.
use crate::store::Store;
use anyhow::{bail, ensure, Context, Result};
use base64::{engine::general_purpose::STANDARD, Engine};
use reqwest::{blocking::Client, redirect};
use ring::signature::{UnparsedPublicKey, ECDSA_P256_SHA256_FIXED};
use semver::Version;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    env, fs,
    io::{self, Read, Write},
    path::{Path, PathBuf},
    process::{Child, Command},
    sync::Mutex,
    thread,
    time::{Duration, Instant},
};
use tempfile::{NamedTempFile, TempPath};
use uuid::Uuid;

pub const CURRENT: &str = env!("CARGO_PKG_VERSION");
const REPOSITORY: &str = "FabryLora/trama";
const PUBLIC_KEY: &str = include_str!("../update-key.txt");
const LIMIT: u64 = 128 * 1024 * 1024;
const HELPER: &str = "--trama-apply";
const STARTED: &str = "--trama-restarted";

#[derive(Default)]
pub struct Updates {
    candidate: Option<Release>,
    verified: Option<TempPath>,
}

struct Release {
    version: String,
    size: u64,
    digest: String,
    signature: String,
}

fn http() -> Result<Client> {
    Ok(Client::builder()
        .user_agent(concat!("Trama-Windows/", env!("CARGO_PKG_VERSION")))
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(180))
        .redirect(redirect::Policy::custom(|attempt| {
            let url = attempt.url();
            if attempt.previous().len() < 5
                && url.scheme() == "https"
                && matches!(
                    url.host_str(),
                    Some(
                        "github.com"
                            | "api.github.com"
                            | "release-assets.githubusercontent.com"
                            | "objects.githubusercontent.com"
                    )
                )
            {
                attempt.follow()
            } else {
                attempt.stop()
            }
        }))
        .build()?)
}

fn stable(version: &str) -> Result<Version> {
    let v = Version::parse(version).context("Versión inválida")?;
    ensure!(
        v.pre.is_empty() && v.build.is_empty(),
        "Se requiere una versión estable"
    );
    Ok(v)
}

fn file_name(version: &str) -> String {
    format!("Trama-Windows-{version}.exe")
}

pub fn release_notes(version: &str) -> Result<String> {
    stable(version)?;
    Ok(format!(
        "https://github.com/{REPOSITORY}/releases/tag/v{version}"
    ))
}

fn download_url(version: &str) -> String {
    format!(
        "https://github.com/{REPOSITORY}/releases/download/v{version}/{}",
        file_name(version)
    )
}

fn check_signature(version: &str, digest: &str, signature: &str) -> Result<()> {
    verify_signature(PUBLIC_KEY, version, digest, signature)
}

fn verify_signature(pinned_key: &str, version: &str, digest: &str, signature: &str) -> Result<()> {
    let key = STANDARD.decode(pinned_key.trim())?;
    let sig = STANDARD
        .decode(signature.trim())
        .context("La firma es inválida")?;
    let payload = format!("{}\n{digest}", file_name(version));
    UnparsedPublicKey::new(&ECDSA_P256_SHA256_FIXED, key)
        .verify(payload.as_bytes(), &sig)
        .map_err(|_| {
            anyhow::anyhow!("La firma de la actualización no coincide. Se canceló la instalación.")
        })
}

fn hash(path: &Path) -> Result<String> {
    let mut input = fs::File::open(path)?;
    let mut hash = Sha256::new();
    io::copy(&mut input, &mut hash)?;
    Ok(format!("{:x}", hash.finalize()))
}

fn candidate(data: &Value) -> Result<Option<Release>> {
    ensure!(
        data["draft"] == false && data["prerelease"] == false,
        "Publicación no estable"
    );
    let version = data["tag_name"]
        .as_str()
        .and_then(|tag| tag.strip_prefix('v'))
        .context("Etiqueta inválida")?;
    if stable(version)? <= stable(CURRENT)? {
        return Ok(None);
    }
    let name = file_name(version);
    let url = download_url(version);
    let assets = data["assets"]
        .as_array()
        .context("Publicación incompleta")?;
    let asset = |name: &str, url: &str| {
        assets
            .iter()
            .find(|asset| {
                asset["name"] == name
                    && asset["state"] == "uploaded"
                    && asset["browser_download_url"] == url
            })
            .context("GitHub todavía no tiene todos los archivos de esta versión. Probá más tarde.")
    };
    let exe = asset(&name, &url)?;
    asset(&format!("{name}.sig"), &format!("{url}.sig"))?;
    let size = exe["size"]
        .as_u64()
        .filter(|n| (1..=LIMIT).contains(n))
        .context("Tamaño de actualización inválido")?;
    let digest = exe["digest"]
        .as_str()
        .and_then(|d| d.strip_prefix("sha256:"))
        .filter(|s| s.len() == 64 && s.bytes().all(|c| c.is_ascii_hexdigit()))
        .context("Falta la verificación de GitHub")?;
    Ok(Some(Release {
        version: version.to_owned(),
        size,
        digest: digest.to_ascii_lowercase(),
        signature: String::new(),
    }))
}

fn fetch_text(client: &Client, url: &str, limit: u64) -> Result<String> {
    let mut s = String::new();
    let response = client
        .get(url)
        .timeout(Duration::from_secs(18))
        .send()
        .context("No se pudo contactar con GitHub. Revisá tu conexión.")?;
    ensure!(
        response.status().is_success(),
        "GitHub respondió con el estado {}. Volvé a intentar más tarde.",
        response.status().as_u16()
    );
    response
        .take(limit + 1)
        .read_to_string(&mut s)
        .context("Respuesta incompleta de GitHub")?;
    ensure!(s.len() as u64 <= limit, "Respuesta demasiado grande");
    Ok(s)
}

fn verify_file(path: &Path, release: &Release) -> Result<()> {
    ensure!(
        fs::metadata(path)?.len() == release.size && hash(path)? == release.digest,
        "La descarga está incompleta o dañada. Volvé a descargarla."
    );
    check_signature(&release.version, &release.digest, &release.signature)
}

fn stage(
    mut body: impl Read,
    release: &Release,
    dir: &Path,
    mut progress: impl FnMut(u64),
) -> Result<TempPath> {
    ensure!((1..=LIMIT).contains(&release.size), "Tamaño inválido");
    let mut file = tempfile::Builder::new().prefix(".trama-").suffix(".tmp").tempfile_in(dir)
        .context("Trama necesita permiso de escritura en la carpeta del ejecutable. Mové el .exe a una carpeta de tu usuario e intentá otra vez.")?;
    let mut buffer = [0; 65536];
    let (mut written, mut last) = (0u64, 0u64);
    loop {
        let n = body
            .read(&mut buffer)
            .context("Se interrumpió la descarga. Volvé a intentarlo.")?;
        if n == 0 {
            break;
        }
        written += n as u64;
        ensure!(
            written <= release.size,
            "El tamaño de la descarga no coincide"
        );
        file.write_all(&buffer[..n])
            .context("No se pudo guardar la descarga. Revisá el espacio disponible.")?;
        let percent = written * 100 / release.size;
        if percent > last {
            progress(percent);
            last = percent;
        }
    }
    file.as_file().sync_all()?;
    let path = file.into_temp_path();
    verify_file(&path, release)?;
    Ok(path)
}

impl Updates {
    pub fn check(&mut self) -> Result<Value> {
        let client = http()?;
        let url = format!("https://api.github.com/repos/{REPOSITORY}/releases/latest");
        let metadata = fetch_text(&client, &url, 2_000_000)?;
        let Some(mut release) = candidate(&serde_json::from_str(&metadata)?)? else {
            self.candidate = None;
            self.verified = None;
            return Ok(Value::Null);
        };
        release.signature = fetch_text(
            &client,
            &format!("{}.sig", download_url(&release.version)),
            512,
        )?;
        check_signature(&release.version, &release.digest, &release.signature)?;
        let result = json!({"version":release.version,"size":release.size});
        self.verified = None;
        self.candidate = Some(release);
        Ok(result)
    }

    pub fn download(&mut self, version: &str, progress: impl FnMut(u64)) -> Result<()> {
        let release = self
            .candidate
            .as_ref()
            .filter(|r| r.version == version)
            .context("Buscá actualizaciones otra vez.")?;
        let exe = env::current_exe()?;
        let dir = exe.parent().context("No se encontró la carpeta de Trama")?;
        let response = http()?
            .get(download_url(version))
            .send()
            .and_then(|res| res.error_for_status())
            .context("No se pudo descargar Trama desde GitHub. Volvé a intentarlo.")?;
        self.verified = Some(stage(response, release, dir, progress)?);
        Ok(())
    }

    pub fn install(&mut self, version: &str, store: &Store) -> Result<()> {
        let release = self
            .candidate
            .as_ref()
            .filter(|r| r.version == version)
            .context("Volvé a buscar la actualización.")?;
        let path = self
            .verified
            .as_ref()
            .context("Descargá la versión antes de instalar.")?;
        verify_file(path, release)?;
        let staged = self
            .verified
            .take()
            .context("No hay una descarga verificada.")?
            .keep()?;
        if let Err(error) = launch_helper(store, &staged, release) {
            self.verified = Some(TempPath::try_from_path(staged)?);
            return Err(error);
        }
        Ok(())
    }
}

pub type UpdateState = Mutex<Updates>;

fn backup_dir(root: &Path, id: Uuid) -> PathBuf {
    root.join("backups").join(format!("update-{id}"))
}

// The helper is a copy of the running version. It doubles as the local fallback.
fn launch_helper(store: &Store, path: &Path, release: &Release) -> Result<()> {
    let dir = backup_dir(&store.root, Uuid::new_v4());
    fs::create_dir(&dir).context("No se pudo crear la carpeta de respaldo.")?;
    store
        .backup_for_update(&dir)
        .context("Falló la verificación del respaldo. La actualización se canceló.")?;
    let exe = env::current_exe()?;
    let helper = dir.join("Trama.exe");
    fs::copy(&exe, &helper).context("No se pudo respaldar la versión actual.")?;
    ensure!(
        hash(&helper)? == hash(&exe)?,
        "La copia del ejecutable está incompleta"
    );
    let mut child = Command::new(&helper)
        .arg(HELPER)
        .arg(std::process::id().to_string())
        .arg(path.file_name().context("Falta la descarga")?)
        .arg(&release.version)
        .arg(&release.signature)
        .spawn()
        .context("Windows no pudo preparar el reinicio.")?;
    let start = Instant::now();
    while start.elapsed() < Duration::from_secs(20) {
        if dir.join("waiting").is_file() {
            return Ok(());
        }
        ensure!(
            child.try_wait()?.is_none(),
            "Windows no pudo iniciar el actualizador."
        );
        thread::sleep(Duration::from_millis(80));
    }
    bail!("El actualizador tardó demasiado. Volvé a intentarlo.")
}

pub fn startup_token() -> Option<Uuid> {
    let mut args = env::args_os().skip(1);
    if args.next()?.to_str()? != STARTED {
        return None;
    }
    args.next()?.to_str()?.parse().ok()
}

pub fn confirm_start(root: &Path) -> Result<()> {
    if let Some(token) = startup_token() {
        let dir = backup_dir(root, token);
        if dir.join("waiting").is_file() {
            fs::write(dir.join("ready"), b"ok")?;
        }
    }
    Ok(())
}

pub fn run_helper() -> bool {
    if env::args_os().nth(1).as_deref() != Some(std::ffi::OsStr::new(HELPER)) {
        return false;
    }
    if let Err(err) = apply_update() {
        if let Some(profile) = env::var_os("TRAMA_TEST_PROFILE") {
            let _ = fs::write(
                PathBuf::from(profile).join("update-error.txt"),
                err.to_string(),
            );
            return true;
        }
        use windows_sys::Win32::UI::WindowsAndMessaging::{MessageBoxW, MB_ICONERROR};
        let message = format!("No se pudo completar la actualización. {err}")
            .encode_utf16()
            .chain([0])
            .collect::<Vec<_>>();
        // Both pointers are null-terminated and live until MessageBoxW returns.
        unsafe {
            MessageBoxW(
                std::ptr::null_mut(),
                message.as_ptr(),
                windows_sys::w!("Trama"),
                MB_ICONERROR,
            );
        }
    }
    true
}

// Obtain the destination directly from the process that is still running Trama.
// Neither a command-line argument nor the frontend can supply a replacement path.
fn parent_process(pid: u32) -> Result<(std::os::windows::io::OwnedHandle, PathBuf)> {
    use std::os::windows::{ffi::OsStringExt, io::FromRawHandle};
    use windows_sys::Win32::System::Threading::*;
    let mut buf = vec![0u16; 32768];
    let mut len = buf.len() as u32;
    // OpenProcess returns an owned handle on success. The buffer has len UTF-16 units.
    unsafe {
        let raw = OpenProcess(
            PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SYNCHRONIZE,
            0,
            pid,
        );
        ensure!(!raw.is_null(), "Trama ya se cerró.");
        let handle = std::os::windows::io::OwnedHandle::from_raw_handle(raw);
        ensure!(
            QueryFullProcessImageNameW(raw, 0, buf.as_mut_ptr(), &mut len) != 0,
            "No se pudo localizar Trama."
        );
        Ok((
            handle,
            PathBuf::from(std::ffi::OsString::from_wide(&buf[..len as usize])),
        ))
    }
}

fn apply_update() -> Result<()> {
    use std::os::windows::io::AsRawHandle;
    use windows_sys::Win32::{Foundation::WAIT_OBJECT_0, System::Threading::WaitForSingleObject};
    let args: Vec<_> = env::args().skip(2).collect();
    ensure!(args.len() == 4, "Faltan datos de la actualización.");
    let (parent, target) = parent_process(args[0].parse()?)?;
    let helper = env::current_exe()?;
    let dir = helper.parent().context("Falta el respaldo")?;
    let id = dir
        .file_name()
        .and_then(|s| s.to_str())
        .and_then(|s| s.strip_prefix("update-"))
        .and_then(|s| Uuid::parse_str(s).ok())
        .context("Carpeta de actualización inválida")?;
    ensure!(
        helper == dir.join("Trama.exe")
            && dir.join("trama.sqlite3").is_file()
            && target != helper
            && hash(&helper)? == hash(&target)?,
        "La versión de origen cambió."
    );
    let folder = target.parent().context("Falta la carpeta de Trama")?;
    ensure!(
        args[1].starts_with(".trama-")
            && args[1].ends_with(".tmp")
            && args[1]
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'-' | b'.' | b'_')),
        "Archivo temporal inválido."
    );
    let path = folder.join(&args[1]);
    let version = stable(&args[2])?;
    ensure!(version > stable(CURRENT)?, "La versión debe ser más nueva.");
    let digest = hash(&path)?;
    check_signature(&args[2], &digest, &args[3])?;
    fs::write(dir.join("waiting"), b"ok")?;
    // The parent closes only after the helper has verified the candidate and acquired this handle.
    ensure!(
        unsafe { WaitForSingleObject(parent.as_raw_handle(), 60_000) } == WAIT_OBJECT_0,
        "No se pudo cerrar la versión anterior."
    );
    let staged = TempPath::try_from_path(path)?;
    let result = replace_and_start(&target, &staged, &digest, &helper, dir, id);
    if result.is_err() {
        // Only retry the old executable after restoration has been verified.
        if hash(&target).is_ok_and(|value| Some(value) == hash(&helper).ok()) {
            let _ = Command::new(&target).arg("--trama-rollback").spawn();
        }
    }
    result
}

fn replace_and_start(
    target: &Path,
    staged: &Path,
    expected: &str,
    helper: &Path,
    dir: &Path,
    id: Uuid,
) -> Result<()> {
    ensure!(
        hash(target)? == hash(helper)?,
        "El archivo original cambió."
    );
    ensure!(hash(staged)? == expected, "La descarga cambió.");
    let start = Instant::now();
    while let Err(err) = fs::rename(staged, target) {
        if start.elapsed() > Duration::from_secs(8) {
            return Err(err).context("Windows bloqueó el reemplazo del ejecutable.");
        }
        thread::sleep(Duration::from_millis(150));
    }
    let result = start_version(target, dir, id, expected);
    if let Err(error) = result {
        // Never overwrite an unrelated file if someone changed the destination.
        ensure!(
            hash(target)? == expected,
            "Cambió el archivo de destino. La versión anterior está en el respaldo."
        );
        let mut previous = NamedTempFile::new_in(target.parent().unwrap())?;
        io::copy(&mut fs::File::open(helper)?, &mut previous)?;
        previous.as_file().sync_all()?;
        ensure!(
            hash(previous.path())? == hash(helper)?,
            "La restauración del ejecutable falló."
        );
        previous.persist(target)?;
        bail!("Se restauró la versión anterior. {error}")
    }
    Ok(())
}

fn start_version(target: &Path, dir: &Path, id: Uuid, expected: &str) -> Result<()> {
    ensure!(
        hash(target)? == expected,
        "No se pudo validar el archivo instalado."
    );
    let mut child: Child = Command::new(target)
        .arg(STARTED)
        .arg(id.to_string())
        .spawn()
        .context("Windows no pudo abrir la nueva versión.")?;
    let start = Instant::now();
    while start.elapsed() < Duration::from_secs(90) {
        if dir.join("ready").is_file() {
            return Ok(());
        }
        if child.try_wait()?.is_some() {
            ensure!(
                dir.join("ready").is_file(),
                "La nueva versión se cerró antes de abrir los tableros."
            );
            break;
        }
        thread::sleep(Duration::from_millis(250));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use ring::{
        rand::SystemRandom,
        signature::{EcdsaKeyPair, KeyPair, ECDSA_P256_SHA256_FIXED_SIGNING},
    };

    fn release() -> Value {
        let version = "99.1.0";
        let name = file_name(version);
        let url = download_url(version);
        json!({"tag_name": "v99.1.0","draft":false, "prerelease":false,
        "assets":[
            {"name":name,"size":77,"digest":format!("sha256:{}", "ab".repeat(32)), "browser_download_url":url, "state":"uploaded"},
            {"name":format!("{name}.sig"),"browser_download_url":format!("{url}.sig"),"state":"uploaded"}
        ]})
    }

    #[test]
    fn only_new_stable_versions_from_the_expected_release() -> Result<()> {
        let valid = release();
        assert_eq!(candidate(&valid)?.unwrap().version, "99.1.0");
        assert!(stable("2.10.0")? > stable("2.9.0")?);
        for tag in ["v0.1.0".to_owned(), format!("v{CURRENT}")] {
            assert!(
                candidate(&json!({"tag_name":tag,"draft":false,"prerelease":false}))?.is_none()
            );
        }
        for tag in [
            "v2.0.0-beta.1",
            "v100.0.0+custom",
            "v../../../other",
            "v1",
            "v03.2.1",
        ] {
            let mut data = valid.clone();
            data["tag_name"] = json!(tag);
            assert!(candidate(&data).is_err());
        }
        for key in ["draft", "prerelease"] {
            let mut data = valid.clone();
            data[key] = json!(true);
            assert!(candidate(&data).is_err());
        }
        for size in [0, LIMIT + 1] {
            let mut data = valid.clone();
            data["assets"][0]["size"] = json!(size);
            assert!(candidate(&data).is_err());
        }
        for key in ["digest", "browser_download_url", "name"] {
            let mut data = valid.clone();
            data["assets"][0][key] = json!("https://example.org/payload");
            assert!(candidate(&data).is_err());
        }
        let mut unsigned = valid;
        unsigned["assets"].as_array_mut().unwrap().pop();
        assert!(candidate(&unsigned).is_err());
        Ok(())
    }

    #[test]
    fn signature_covers_version_and_contents() -> Result<()> {
        let bytes = STANDARD.decode(PUBLIC_KEY.trim())?;
        assert_eq!(bytes.len(), 65);
        let rand = SystemRandom::new();
        let pkcs8 = EcdsaKeyPair::generate_pkcs8(&ECDSA_P256_SHA256_FIXED_SIGNING, &rand).unwrap();
        let pair =
            EcdsaKeyPair::from_pkcs8(&ECDSA_P256_SHA256_FIXED_SIGNING, pkcs8.as_ref(), &rand)
                .unwrap();
        let hash = "a1".repeat(32);
        let sig = pair
            .sign(
                &rand,
                format!("Trama-Windows-99.1.0.exe\n{hash}").as_bytes(),
            )
            .unwrap();
        let encoded = STANDARD.encode(sig.as_ref());
        let key = STANDARD.encode(pair.public_key().as_ref());
        verify_signature(&key, "99.1.0", &hash, &encoded)?;
        assert!(check_signature("99.1.0", &hash, &encoded).is_err());
        assert!(verify_signature(&key, "99.1.1", &hash, &encoded).is_err());
        assert!(verify_signature(&key, "99.1.0", &"11".repeat(32), &encoded).is_err());
        Ok(())
    }

    #[test]
    fn partial_tampered_or_unsigned_updates_leave_the_original_untouched() -> Result<()> {
        let temp = tempfile::tempdir()?;
        let original = temp.path().join("Trama.exe");
        fs::write(&original, b"original")?;
        let mut offer = candidate(&release())?.unwrap();
        offer.size = 6;
        offer.digest = format!("{:x}", Sha256::digest(b"sample"));
        for data in [b"short".as_slice(), b"too long", b"change", b"sample"] {
            assert!(stage(data, &offer, temp.path(), |_| {}).is_err());
            assert_eq!(fs::read(&original)?, b"original");
            assert_eq!(fs::read_dir(temp.path())?.count(), 1);
        }
        Ok(())
    }

    #[test]
    fn rollback_restores_the_verified_previous_file_on_launch_failure() -> Result<()> {
        let tmp = tempfile::tempdir()?;
        let original = tmp.path().join("Trama.exe");
        let helper = tmp.path().join("previous.exe");
        let staged = tmp.path().join("incoming.tmp");
        fs::write(&original, b"previous")?;
        fs::copy(&original, &helper)?;
        fs::write(&staged, b"invalid executable")?;
        let result = replace_and_start(
            &original,
            &staged,
            &hash(&staged)?,
            &helper,
            tmp.path(),
            Uuid::new_v4(),
        );
        assert!(result.is_err());
        assert!(!staged.exists());
        assert_eq!(fs::read(&original)?, b"previous");
        Ok(())
    }
}
