# Publicación de cambios

Desde Trama 2.3.0, ejecutá `pwsh -NoProfile -File scripts/sign-release.ps1` después de la compilación final y antes de publicar cada versión. Usá el perfil de Windows que tiene la clave de firma original. Prepará un borrador de GitHub Releases, subí juntos el .exe y su firma `.exe.sig` y publicalo como versión estable cuando estén completos y coincidan sus hashes. Verificá ambos adjuntos públicos. Conservá la clave privada en el almacén de Windows. La clave pública del proyecto está en `src-tauri/update-key.txt`. Si falta la clave de firma, informá el bloqueo para preservar la cadena de confianza de las versiones instaladas.

En cada versión nueva de Trama, compilá el ejecutable de Windows con `npm run build` y adjuntá `dist/Trama-Windows-<versión>.exe` a una publicación pública de GitHub Releases con la etiqueta `v<versión>` sobre el commit verificado. Comprobá que la descarga pública coincida con el ejecutable generado e informá el enlace directo. Los binarios de distribución se publican como adjuntos de Releases y se excluyen del historial de Git.

El repositorio público de Trama es `FabryLora/trama`. Al terminar una tarea que cambie el proyecto, verificá los cambios, revisá los archivos que vas a incluir, creá el commit y publicalo en `origin/main`. Si el usuario pide otro flujo para esa tarea, seguí su indicación.

Incluí solo archivos del proyecto correspondientes a la tarea. Dejá fuera los tableros y sus exportaciones, los respaldos, las bases de datos locales, las credenciales, los medios de los usuarios, las dependencias instaladas y los binarios generados. Si el remoto cambió, conservá esos cambios y resolvé cualquier conflicto antes de publicar. Informá el enlace al commit publicado o el motivo concreto si el envío falla.
