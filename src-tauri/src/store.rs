use anyhow::{bail, ensure, Context, Result};
use base64::{engine::general_purpose::STANDARD, Engine};
use rusqlite::{params, Connection, OpenFlags};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    collections::BTreeMap,
    fs,
    io::Write,
    path::{Path, PathBuf},
    sync::Mutex,
};
use tempfile::NamedTempFile;

pub type Patch = Vec<(String, Value)>;

pub struct Store {
    pub root: PathBuf,
    pub legacy: PathBuf,
    session: Mutex<bool>,
}
pub fn atomic(path: &Path, bytes: &[u8]) -> Result<()> {
    let mut tmp = NamedTempFile::new_in(path.parent().context("Falta la carpeta")?)?;
    tmp.write_all(bytes)?;
    tmp.as_file().sync_all()?;
    tmp.persist(path)?;
    Ok(())
}
pub fn stamp() -> String {
    uuid::Uuid::new_v4().to_string()
}

fn split(mut data: Value) -> Result<Patch> {
    ensure!(data["version"] == 1, "Versión de datos no admitida");
    let mut items = vec![];
    for board in data["boards"]
        .as_array_mut()
        .context("Faltan los tableros")?
    {
        for card in board["cards"].as_array_mut().context("Faltan tarjetas")? {
            let id = card["id"]
                .as_str()
                .context("Tarjeta sin identificador")?
                .to_owned();
            items.push((format!("card:{id}"), card.take()));
            *card = json!(id);
        }
        let id = board["id"]
            .as_str()
            .context("Tablero sin identificador")?
            .to_owned();
        items.push((format!("board:{id}"), board.take()));
        *board = json!(id);
    }
    items.push(("root".into(), data));
    Ok(items)
}

fn merge(conn: &Connection) -> Result<Value> {
    let mut entries = BTreeMap::new();
    let mut stmt = conn.prepare("SELECT k, body FROM workspace")?;
    let mut rows = stmt.query([])?;
    while let Some(row) = rows.next()? {
        let key: String = row.get(0)?;
        let value: Value = serde_json::from_str(row.get_ref(1)?.as_str()?)?;
        entries.insert(key, value);
    }
    let mut root = entries
        .remove("root")
        .context("Falta el índice de tableros")?;
    for board in root["boards"].as_array_mut().context("Índice dañado")? {
        let id = board.as_str().context("ID de tablero no válido")?;
        *board = entries
            .remove(&format!("board:{id}"))
            .context("Falta un tablero")?;
        for card in board["cards"]
            .as_array_mut()
            .context("Índice de tarjetas dañado")?
        {
            let id = card.as_str().context("ID de tarjeta no válido")?;
            *card = entries
                .remove(&format!("card:{id}"))
                .context("Falta una tarjeta")?;
        }
    }
    ensure!(entries.is_empty(), "Hay registros sin vincular");
    Ok(root)
}

fn write(conn: &mut Connection, patch: Patch) -> Result<()> {
    let tx = conn.transaction()?;
    tx.execute_batch("CREATE TABLE IF NOT EXISTS workspace(k TEXT PRIMARY KEY, body TEXT NOT NULL) WITHOUT ROWID;")?;
    {
        let mut put = tx.prepare(
            "INSERT INTO workspace VALUES (?1, ?2) ON CONFLICT(k) DO UPDATE SET body=excluded.body",
        )?;
        let mut del = tx.prepare("DELETE FROM workspace WHERE k=?1")?;
        for (key, item) in patch {
            ensure!(
                key == "root" || key.starts_with("board:") || key.starts_with("card:"),
                "Clave no válida"
            );
            if item.is_null() {
                del.execute([key])?;
            } else {
                put.execute(params![key, serde_json::to_string(&item)?])?;
            }
        }
    }
    tx.commit()?;
    Ok(())
}

pub fn valid_file(key: &str) -> bool {
    let Some((dir, file)) = key.split_once('/') else {
        return false;
    };
    let Some((id, ext)) = file.split_once('.') else {
        return false;
    };
    match dir {
        "blobs" => {
            id.len() == 64
                && id.bytes().all(|b| b.is_ascii_hexdigit())
                && matches!(ext, "png" | "jpeg" | "gif" | "webp" | "avif" | "bmp")
        }
        "media" => {
            id.len() == 36
                && uuid::Uuid::parse_str(id).is_ok()
                && matches!(ext, "mp4" | "webm" | "mp3" | "m4a" | "ogg" | "flac" | "wav")
        }
        _ => false,
    }
}

impl Store {
    pub fn new(root: PathBuf, legacy: PathBuf) -> Result<Self> {
        for dir in ["blobs", "media", "backups"] {
            fs::create_dir_all(root.join(dir))?;
        }
        Ok(Self {
            root,
            legacy,
            session: Mutex::new(false),
        })
    }
    pub fn put(&self, src: &str) -> Result<String> {
        let (head, payload) = src
            .split_once(";base64,")
            .context("Formato de archivo no admitido")?;
        let bytes = STANDARD.decode(payload)?;
        ensure!(!bytes.is_empty(), "Archivo vacío");
        let key = if let Some(ext) = head.strip_prefix("data:image/") {
            format!(
                "blobs/{:x}.{}",
                Sha256::digest(&bytes),
                ext.to_ascii_lowercase()
            )
        } else {
            let ext = match head {
                "data:video/mp4" => "mp4",
                "data:video/webm" => "webm",
                "data:audio/mpeg" => "mp3",
                "data:audio/mp4" => "m4a",
                "data:audio/wav" => "wav",
                "data:audio/ogg" => "ogg",
                "data:audio/flac" => "flac",
                _ => anyhow::bail!("Tipo incompatible"),
            };
            format!("media/{}.{}", stamp(), ext)
        };
        ensure!(valid_file(&key), "Formato de archivo no admitido");
        let file = self.root.join(&key);
        if file.try_exists()? {
            ensure!(
                fs::read(&file)? == bytes,
                "El archivo de medios no coincide"
            );
        } else {
            atomic(&file, &bytes)?;
        }
        Ok(key)
    }
    pub fn embed(&self, key: &str) -> Result<String> {
        ensure!(valid_file(key), "Referencia de archivo no válida");
        let ext = key.rsplit('.').next().unwrap();
        let (mime, ext) = match ext {
            "mp3" => ("audio", "mpeg"),
            "m4a" => ("audio", "mp4"),
            "wav" | "ogg" | "flac" => ("audio", ext),
            "mp4" | "webm" => ("video", ext),
            _ => ("image", ext),
        };
        let data = fs::read(self.root.join(key))?;
        Ok(format!(
            "data:{mime}/{ext};base64,{}",
            STANDARD.encode(data)
        ))
    }
    fn media(&self, card: &mut Value, reverse: bool) -> Result<()> {
        for field in ["/src", "/preview/image"] {
            let Some(value) = card.pointer_mut(field) else {
                continue;
            };
            let Some(src) = value.as_str() else { continue };
            if reverse {
                if src.starts_with("blobs/") {
                    *value = json!(self.embed(src)?);
                }
            } else if src.starts_with("data:image/") {
                *value = json!(self.put(src)?);
            } else if src.starts_with("media/") {
                ensure!(valid_file(src), "Referencia de video incorrecta");
                let source = self.legacy.join(src);
                let target = self.root.join(src);
                if !target.try_exists()? {
                    let tmp = NamedTempFile::new_in(self.root.join("media"))?;
                    fs::copy(&source, tmp.path())?;
                    tmp.as_file().sync_all()?;
                    tmp.persist_noclobber(&target)?;
                }
                ensure!(
                    digest(&source)? == digest(&target)?,
                    "No se pudo validar el video"
                );
            }
        }
        if let Some(slides) = card.get_mut("slides").and_then(Value::as_array_mut) {
            for slide in slides {
                self.media(slide, reverse)?;
            }
        }
        Ok(())
    }
    fn convert(&self, data: &mut Value, reverse: bool) -> Result<()> {
        for board in data["boards"]
            .as_array_mut()
            .context("Formato de tableros no válido")?
        {
            for card in board["cards"]
                .as_array_mut()
                .context("Tarjetas no válidas")?
            {
                self.media(card, reverse)?;
            }
        }
        Ok(())
    }
    pub fn db(&self) -> PathBuf {
        self.root.join("trama.sqlite3")
    }
    fn backup(&self) -> PathBuf {
        self.root.join("backups/previous.sqlite3")
    }
    fn open(path: &Path) -> Result<Value> {
        let conn = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_WRITE)?;
        let check: String = conn.query_row("PRAGMA quick_check", [], |row| row.get(0))?;
        ensure!(check == "ok", "Error de integridad en la base local");
        merge(&conn)
    }
    fn publish(&self, patch: Patch, restore: bool, original: Option<&[u8]>) -> Result<Value> {
        let tmp = NamedTempFile::new_in(&self.root)?;
        write(&mut Connection::open(tmp.path())?, patch)?;
        let data = Self::open(tmp.path())?;
        if let Some(source) = original {
            let mut check = data.clone();
            self.convert(&mut check, true)?;
            ensure!(
                check == serde_json::from_slice::<Value>(source)?,
                "Falló la comprobación de migración"
            );
            ensure!(
                fs::read(self.legacy.join("tableros.json"))? == source,
                "El espacio cambió durante la migración. Volvé a abrir Trama."
            );
        }
        if restore && self.db().try_exists()? {
            fs::copy(
                self.db(),
                self.root
                    .join(format!("backups/before-recovery-{}.sqlite3", stamp())),
            )?;
            tmp.persist(self.db())?;
        } else {
            tmp.persist_noclobber(self.db())?;
        }
        Ok(data)
    }
    pub fn load(&self, backup: bool) -> Result<Option<Value>> {
        let _lock = self.session.lock().unwrap();
        let db = if backup { self.backup() } else { self.db() };
        if db.try_exists()? {
            return Self::open(&db).map(Some);
        }
        if !backup && self.backup().try_exists()? {
            bail!("Falta la base activa");
        }
        let legacy = self.legacy.join(if backup {
            "tableros.json.bak"
        } else {
            "tableros.json"
        });
        if !legacy.try_exists()? {
            return Ok(None);
        }
        let bytes = fs::read(&legacy)?;
        let mut data: Value = serde_json::from_slice(&bytes)?;
        if !backup {
            let path = self.root.join(format!("backups/electron-{}.json", stamp()));
            atomic(&path, &bytes)?;
            ensure!(
                fs::read(path)? == bytes,
                "No se pudo comprobar la copia original"
            );
        }
        self.convert(&mut data, false)?;
        if backup {
            return Ok(Some(data));
        }
        let normalized = self.publish(split(data)?, false, Some(&bytes))?;
        self.publish_backup(&normalized)?;
        Ok(Some(normalized))
    }
    fn publish_backup(&self, data: &Value) -> Result<()> {
        let tmp = NamedTempFile::new_in(self.root.join("backups"))?;
        write(&mut Connection::open(tmp.path())?, split(data.clone())?)?;
        ensure!(
            Self::open(tmp.path())? == *data,
            "La copia no coincide con el original"
        );
        tmp.persist(self.backup())?;
        Ok(())
    }
    // Snapshot the committed database under the same lock as ordinary saves.
    // The media files are immutable and live outside the executable directory.
    pub fn backup_for_update(&self, folder: &Path) -> Result<()> {
        let _lock = self.session.lock().unwrap();
        let original = Self::open(&self.db())?;
        let conn = Connection::open_with_flags(self.db(), OpenFlags::SQLITE_OPEN_READ_ONLY)?;
        let temp = NamedTempFile::new_in(folder)?;
        conn.backup("main", temp.path(), None)?;
        temp.as_file().sync_all()?;
        ensure!(
            Self::open(temp.path())? == original,
            "El respaldo de actualización está incompleto"
        );
        temp.persist_noclobber(folder.join("trama.sqlite3"))?;
        Ok(())
    }
    pub fn save(&self, patch: Patch, restore: bool) -> Result<()> {
        let mut saved = self.session.lock().unwrap();
        if restore || !self.db().try_exists()? {
            let data = self.publish(patch, restore, None)?;
            if !self.backup().try_exists()? {
                self.publish_backup(&data)?;
            }
        } else {
            let mut conn =
                Connection::open_with_flags(self.db(), OpenFlags::SQLITE_OPEN_READ_WRITE)?;
            if !*saved {
                let tmp = NamedTempFile::new_in(self.root.join("backups"))?;
                conn.backup("main", tmp.path(), None)?;
                Self::open(tmp.path())?;
                tmp.persist(self.backup())?;
            }
            write(&mut conn, patch)?;
        }
        *saved = true;
        Ok(())
    }
    #[allow(dead_code)]
    pub fn verify(&self) -> Result<()> {
        let mut data = self.load(false)?.context("No hay datos para migrar")?;
        self.convert(&mut data, true)?;
        let source: Value = serde_json::from_slice(&fs::read(self.legacy.join("tableros.json"))?)?;
        ensure!(source == data, "La base no coincide con el origen");
        let boards = data["boards"].as_array().unwrap();
        let count = |key: &str| {
            boards
                .iter()
                .map(|b| b[key].as_array().map_or(0, Vec::len))
                .sum::<usize>()
        };
        println!(
            "OK: {} boards, {} cards, {} connections. Full round trip verified.",
            boards.len(),
            count("cards"),
            count("connections")
        );
        Ok(())
    }
}
fn digest(path: &Path) -> Result<Vec<u8>> {
    let mut file = fs::File::open(path)?;
    let mut hash = Sha256::new();
    std::io::copy(&mut file, &mut hash)?;
    Ok(hash.finalize().to_vec())
}

#[cfg(test)]
mod tests {
    use super::*;
    fn fixture() -> Value {
        let image = "data:image/png;base64,AQIDBA==";
        json!({"version":1,"active":"a","boards":[
            {"id":"a","title":"Frío","cards":[
                {"id":"n","type":"note","body":"🌊"},
                {"id":"i","type":"carousel","slides":[{"id":"s","src":image}]},
                {"id":"p","type":"link","preview":{"image":image}}],
            "connections":[{"from":"n","to":"i"}]},
            {"id":"b","parentId":"a","cards":[],"connections":[]}
        ]})
    }
    fn setup() -> Result<(tempfile::TempDir, Store)> {
        let tmp = tempfile::tempdir()?;
        let s = Store::new(tmp.path().join("db"), tmp.path().join("old"))?;
        fs::create_dir_all(&s.legacy)?;
        atomic(
            &s.legacy.join("tableros.json"),
            &serde_json::to_vec(&fixture())?,
        )?;
        Ok((tmp, s))
    }
    #[test]
    fn backup_captures_latest_changes_and_preserves_previous_session() -> Result<()> {
        let (_tmp, s) = setup()?;
        let old = s.load(false)?.unwrap();
        let folder = s.root.join("backups/before");
        fs::create_dir(&folder)?;
        let mut card = old["boards"][0]["cards"][0].clone();
        card["title"] = json!("Última edición");
        let mut root = old.clone();
        root["references"] = json!([["n", "i"]]);
        let mut patch = split(root)?;
        patch.retain(|(key, _)| key == "root");
        patch.push(("card:n".to_string(), card));
        s.save(patch, false)?;
        let latest = s.load(false)?.unwrap();
        s.backup_for_update(&folder)?;
        assert_eq!(Store::open(&folder.join("trama.sqlite3"))?, latest);
        assert_ne!(old, latest);
        assert_eq!(s.load(true)?.unwrap(), old);
        assert_eq!(fs::read_dir(s.root.join("blobs"))?.count(), 1);
        assert!(s.backup_for_update(&folder).is_err());
        assert_eq!(s.load(false)?.unwrap(), latest);
        Ok(())
    }
    #[test]
    fn round_trip_and_rollback() -> Result<()> {
        let (_tmp, s) = setup()?;
        s.verify()?;
        assert_eq!(fs::read_dir(s.root.join("blobs"))?.count(), 1);
        let data = s.load(false)?.unwrap();
        let mut card = data["boards"][0]["cards"][0].clone();
        card["body"] = json!("¡Hola!");
        let edit = ("card:n".to_string(), card.clone());
        assert!(s
            .save(vec![edit.clone(), ("invalid".into(), json!(true))], false)
            .is_err());
        assert_eq!(s.load(false)?.unwrap(), data);
        s.save(vec![edit], false)?;
        assert_eq!(s.load(false)?.unwrap()["boards"][0]["cards"][0], card);
        assert_eq!(s.load(true)?.unwrap(), data);
        assert_eq!(
            serde_json::from_slice::<Value>(&fs::read(s.legacy.join("tableros.json"))?)?,
            fixture()
        );
        Ok(())
    }
    #[test]
    fn failed_migration_never_publishes() -> Result<()> {
        let (_tmp, s) = setup()?;
        let mut bad = fixture();
        bad["boards"][0]["cards"][0]["id"] = json!("i");
        let raw = serde_json::to_vec(&bad)?;
        atomic(&s.legacy.join("tableros.json"), &raw)?;
        assert!(s.load(false).is_err());
        assert!(!s.db().exists());
        assert_eq!(fs::read(s.legacy.join("tableros.json"))?, raw);
        Ok(())
    }
    #[test]
    fn recovery_keeps_damaged_db_and_uses_previous_session() -> Result<()> {
        let (_tmp, s) = setup()?;
        let original = s.load(false)?.unwrap();
        atomic(&s.db(), b"damaged")?;
        assert!(s.load(false).is_err());
        s.save(split(s.load(true)?.unwrap())?, true)?;
        assert_eq!(s.load(false)?.unwrap(), original);
        assert!(fs::read_dir(s.root.join("backups"))?
            .flatten()
            .any(|entry| fs::read(entry.path()).unwrap() == b"damaged"));
        Ok(())
    }
    #[test]
    fn audio_round_trips_through_portable_exports() -> Result<()> {
        let temp = tempfile::tempdir()?;
        let store = Store::new(temp.path().into(), temp.path().into())?;
        for mime in [
            "audio/mpeg",
            "audio/mp4",
            "audio/wav",
            "audio/ogg",
            "audio/flac",
            "video/mp4",
            "video/webm",
        ] {
            let src = format!("data:{mime};base64,YWJj");
            let path = store.put(&src)?;
            assert!(valid_file(&path));
            assert_eq!(store.embed(&path)?, src);
        }
        assert!(store.put("data:audio/exe;base64,YWJj").is_err());
        Ok(())
    }

    #[test]
    fn media_references_are_scoped() {
        assert!(!valid_file("blobs/../../example.png"));
        assert!(!valid_file("media/../trama.sqlite3"));
        assert!(!valid_file("blobs/notes.json"));
    }
}
