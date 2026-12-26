use anyhow::{ensure, Context, Result};
use reqwest::{redirect::Policy, Client, RequestBuilder};
use serde_json::{json, Value};
use std::{sync::Mutex, time::Duration};
use tokio::task::AbortHandle;

const BASE: &str = "http://127.0.0.1:11434";
const SYSTEM: &str = r#"Sos el asistente de Trama. Diseñá un tablero útil y concreto para el pedido, en el idioma del usuario. Respondé solo con JSON según el esquema. Si hay un borrador anterior, incorporá los cambios y devolvé el tablero completo.
Usá de 2 a 6 secciones con títulos breves, cada una con 2 a 4 tarjetas variadas. Incluí al menos dos tipos distintos en el tablero. Elegí los tipos que sirven al proyecto. Evitá repetir contenido. Cada tarjeta lleva un título y una lista de textos en items:
nota: uno o dos párrafos breves con datos concretos o ideas.
tareas: acciones específicas, una por elemento, sin numeración.
ficha: pares "Campo: valor" para itinerarios, presupuestos o especificaciones.
fecha: primero una fecha ISO AAAA-MM-DD y luego un detalle, solo si el usuario indicó una fecha.
paleta: de 3 a 6 colores #RRGGBB únicamente si el usuario pide una paleta o diseño.
enlace: una URL https proporcionada por el usuario.
Cada tarjeta tiene un solo tipo. Ejemplo de una sección:
{"title":"Preparación","cards":[{"type":"tareas","title":"Antes de salir","items":["Revisar el equipo","Cargar las baterías"]},{"type":"ficha","title":"Equipo","items":["Cámara: por confirmar","Audio: micrófono"]}]}.
Usá contenido específico del pedido y nombres descriptivos. No incluyas el nombre del tipo en los textos.
No inventes reservas, enlaces, fechas ni precios actuales. Marcá los supuestos y estimaciones. Para viajes sin fechas usá días relativos. En vez de preguntas, entregá una primera propuesta editable."#;

fn schema() -> Value {
    json!({
        "type":"object", "required":["title","description","sections"],
        "properties":{
            "title":{"type":"string"}, "description":{"type":"string"},
            "sections":{"type":"array","minItems":2,"maxItems":6,"items":{
                "type":"object","required":["title","cards"],"properties":{
                    "title":{"type":"string"},
                    "cards":{"type":"array","minItems":2,"maxItems":6,"items":{
                        "type":"object","required":["type","title","items"],"properties":{
                            "type":{"type":"string","enum":["nota","tareas","ficha","fecha","paleta","enlace"]},
                            "title":{"type":"string"},
                            "items":{"type":"array","minItems":1,"maxItems":10,"items":{"type":"string"}}
                        }
                    }}
                }
            }}
        }
    })
}

fn client() -> Result<Client> {
    Ok(Client::builder()
        .no_proxy()
        .redirect(Policy::none())
        .connect_timeout(Duration::from_secs(3))
        .build()?)
}

async fn request(builder: RequestBuilder) -> Result<Value> {
    let mut response = builder.send().await.map_err(|err| {
        if err.is_timeout() {
            anyhow::anyhow!(
                "Ollama tardó demasiado. Probá con un modelo más chico o un pedido más corto."
            )
        } else {
            anyhow::anyhow!("No se pudo conectar con Ollama en esta PC. Abrilo y volvé a intentar.")
        }
    })?;
    ensure!(
        response.status().is_success(),
        "Ollama no pudo completar el pedido. Revisá el modelo y la memoria disponible."
    );
    let mut body = Vec::new();
    while let Some(bytes) = response
        .chunk()
        .await
        .context("Se interrumpió la respuesta local.")?
    {
        ensure!(
            body.len() + bytes.len() <= 2_000_000,
            "La respuesta local es demasiado extensa."
        );
        body.extend_from_slice(&bytes);
    }
    serde_json::from_slice(&body).context("Respuesta inválida de Ollama.")
}

fn local_models(tags: &Value) -> Vec<&str> {
    tags["models"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|item| item["remote_model"].is_null() && item["remote_host"].is_null())
        .filter_map(|item| item["name"].as_str())
        .filter(|name| {
            let name = name.to_ascii_lowercase();
            !name.is_empty() && !name.contains(":cloud") && !name.ends_with("-cloud")
        })
        .collect()
}

pub async fn models() -> Result<Value> {
    let tags = request(
        client()?
            .get(format!("{BASE}/api/tags"))
            .timeout(Duration::from_secs(6)),
    )
    .await?;
    Ok(json!(local_models(&tags)))
}

async fn generate(data: Value) -> Result<Value> {
    let model = data["model"].as_str().context("Elegí un modelo.")?;
    let prompt = data["prompt"].as_str().context("Falta el pedido.")?.trim();
    ensure!(
        !prompt.is_empty() && prompt.chars().count() <= 3000,
        "Revisá el largo del pedido."
    );
    ensure!(
        models()
            .await?
            .as_array()
            .is_some_and(|names| names.iter().any(|name| name == model)),
        "Elegí un modelo instalado localmente."
    );
    let http = client()?;
    let info = request(
        http.post(format!("{BASE}/api/show"))
            .timeout(Duration::from_secs(12))
            .header("Content-Type", "application/json")
            .body(json!({"model":model}).to_string()),
    )
    .await?;
    ensure!(
        info["remote_host"].is_null()
            && info["remote_model"].is_null()
            && info["model_info"].is_object(),
        "Este modelo no está disponible para generación local."
    );
    if let Some(features) = info["capabilities"].as_array() {
        ensure!(
            features.iter().any(|item| item == "completion"),
            "Elegí un modelo que genere texto."
        );
    }
    let mut messages = vec![json!({"role":"system","content":SYSTEM})];
    if let Some(draft) = data["draft"].as_str() {
        ensure!(draft.len() <= 48000, "El borrador es demasiado extenso.");
        messages.push(json!({"role":"user","content":format!("Borrador anterior: {draft}")}));
    }
    messages.push(json!({"role":"user","content":prompt}));
    let mut payload = json!({
        "model":model, "messages":messages, "stream":false, "format":schema(),
        "keep_alive":"2m", "options":{"temperature":0.35,"num_predict":4096,"num_ctx":12288}
    });
    if model.contains("gpt-oss") {
        payload["think"] = json!("low");
    } else if model.contains("gemma4") || model.contains("qwen3") {
        payload["think"] = json!(false);
    }
    let response = request(
        http.post(format!("{BASE}/api/chat"))
            .timeout(Duration::from_secs(240))
            .header("Content-Type", "application/json")
            .body(payload.to_string()),
    )
    .await?;
    let text = response["message"]["content"]
        .as_str()
        .context("El modelo no devolvió un tablero.")?;
    serde_json::from_str(text)
        .context("El modelo devolvió un borrador incompleto. Probá con menos secciones.")
}

// Dropping the in-flight HTTP future closes the local generation stream.
static JOB: Mutex<Option<(String, AbortHandle)>> = Mutex::new(None);

pub async fn plan(data: Value) -> Result<Value> {
    let id = data["id"]
        .as_str()
        .context("Falta el identificador.")?
        .to_owned();
    let task = {
        let mut job = JOB.lock().unwrap();
        ensure!(job.is_none(), "Ya se está generando un tablero.");
        let task = tokio::spawn(generate(data));
        *job = Some((id.clone(), task.abort_handle()));
        task
    };
    let result = task.await;
    let mut job = JOB.lock().unwrap();
    if job.as_ref().is_some_and(|(key, _)| key == &id) {
        job.take();
    }
    result.context("Se canceló la generación.")?
}

pub fn cancel(id: &str) {
    let mut job = JOB.lock().unwrap();
    if job.as_ref().is_some_and(|(key, _)| key == id) {
        if let Some((_, handle)) = job.take() {
            handle.abort();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[ignore = "Requires a running Ollama instance and TRAMA_TEST_MODEL"]
    fn generate_local_board() -> Result<()> {
        let model = std::env::var("TRAMA_TEST_MODEL")?;
        let result = tauri::async_runtime::block_on(plan(json!({
            "model":model,"id":"test-board",
            "prompt":"Armá un tablero de viaje de 10 días a Japón con itinerario, tareas y presupuesto en yenes."
        })))?;
        let sections = result["sections"].as_array().context("Sin secciones")?;
        assert!(sections.len() >= 2);
        let types: std::collections::HashSet<_> = sections
            .iter()
            .flat_map(|section| section["cards"].as_array().unwrap())
            .filter_map(|card| card["type"].as_str())
            .collect();
        assert!(types.len() >= 2);
        println!("BOARD_JSON={result}");
        let adjusted = tauri::async_runtime::block_on(plan(json!({
            "model":model,"id":"test-adjustment","draft":result.to_string(),
            "prompt":"Agregá una lista de tareas para preparar el equipaje y conservá el itinerario."
        })))?;
        ensure!(adjusted["sections"]
            .as_array()
            .is_some_and(|items| items.len() >= 2));
        println!("ADJUSTED_JSON={adjusted}");
        Ok(())
    }

    #[test]
    fn only_installed_local_models_are_offered() {
        let tags = json!({"models":[{"name":"gemma4:12b"},{"name":"a:cloud"},
            {"name":"a:20b-cloud"},{"name":"alias","remote_model":"remote"},
            {"name":"external","remote_host":"https://example.org"}]});
        assert_eq!(local_models(&tags), vec!["gemma4:12b"]);
    }
}
