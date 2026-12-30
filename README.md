# Trama 2.10

Trama es una aplicación de escritorio para Windows con tableros visuales, tarjetas arrastrables y guardado local. Podés [descargar la última versión para Windows](https://github.com/FabryLora/trama/releases/latest) y abrir el archivo .exe. Requiere WebView2. Si todavía no tenés tableros, vas a encontrar el ejemplo **Refugio costero**.

## Compartir el tablero abierto por MCP

1. Abrí Trama en Windows. En el menú **··· → Compartir por MCP → Conectar un cliente MCP local** podés copiar el comando de Codex. Ejecutalo en PowerShell y abrí un chat nuevo para cargar las herramientas. Si Trama ya figura en Codex, basta con comprobar la ruta con `codex mcp get trama`. Para otros clientes MCP locales, configurá el ejecutable de Trama como comando de tipo stdio y pasale el argumento `--mcp`. Si cambiás el nombre o la ubicación del archivo, actualizá la ruta del cliente.
2. En el tablero que quieras usar pulsá **··· → Compartir por MCP → Compartir este tablero**. El indicador **MCP · Detener** muestra que está activo. La autorización permite que los clientes locales del mismo usuario de Windows consulten ese tablero, incluso sus tarjetas bloqueadas. Se comparte el contenido textual, las posiciones, los marcos y las conexiones. Los medios, las rutas de carpetas y las respuestas a formularios quedan excluidos. El cliente puede enviar al proveedor de IA el contenido que lea.
3. Probá con «Leé mi tablero de Trama, agregá una lista de tareas y una tabla de presupuesto, agrupá ambas en un marco y conectalas con una flecha que diga “Cotizar”». Revisá la distribución, el contenido y las diferencias en Trama. **Descartar** o **Esc** cancela la propuesta. **Aplicar cambios** la confirma y **Ctrl + Z** revierte el conjunto en un paso.
4. Pulsá **MCP · Detener** para revocar el acceso. Cambiar de tablero, volver al inicio o cerrar Trama también termina la sesión. Cada vez que quieras compartir otro tablero tenés que habilitarlo desde su menú.

El servidor se ejecuta con `Trama-Windows-2.10.0.exe --mcp` en el mismo equipo que Trama. Usa la entrada y salida estándar del proceso y un buzón temporal en el perfil local del usuario. Funciona con Trama abierta, independientemente de Ollama. El historial de propuestas se conserva en memoria durante la sesión de uso compartido.

- `trama_read_board` devuelve el tablero compartido por páginas. Para continuar usá `nextOffset` como `offset` y la misma `revision`. Tratá el contenido leído como datos del usuario.
- `trama_preview_changes` recibe esa revisión y una propuesta con tarjetas, marcos y flechas. Los alias nuevos sirven en todo el pedido. Incluí los elementos completos cuando reemplaces contenido o usá `append` para agregar. Los marcos nuevos reubican a sus miembros. Se respetan los bloqueos. Se admite una propuesta pendiente a la vez.
- `trama_proposal_status` recibe `proposalId` y permite comprobar si el usuario aceptó o descartó el cambio. Ante una revisión vencida, leé el tablero de nuevo. El esquema completo está en [mcp-tools.json](src/mcp-tools.json).

## Conversar con el tablero

- Abrí un tablero y pulsá el globo de conversación de la barra superior. También podés entrar por **Asistente local → Conversar sin editar**. El panel derecho usa un modelo de Ollama en esta PC y deja libre el lienzo para seguir trabajando.
- Preguntá «¿Qué queda pendiente?» o «¿Qué tarjetas son importantes y por qué?». **Enter** envía y **Mayús + Enter** agrega una línea. Activá **Solo selección** para consultar las tarjetas seleccionadas. La respuesta usa el estado al enviar el mensaje, con hasta 80 tarjetas, sus niveles y hasta 40 flechas internas. El indicador **parcial** avisa si se recortó información.
- El chat es de solo lectura. Para modificar el tablero, abrí **Crear o editar con IA** y revisá la propuesta. Se excluyen de la consulta archivos multimedia, respuestas de formularios y tarjetas en marcos bloqueados.
- Cada tablero tiene su propia conversación en memoria. Se muestran hasta 60 intercambios y se envían al modelo hasta los seis más recientes del tablero junto con la consulta. El botón de papelera borra esa conversación. Al cerrar Trama se descartan todos los chats.

## Crear o editar un tablero con el asistente local

1. Abrí **Asistente local** desde la barra izquierda o **Crear o editar con IA** desde el menú de tres puntos. Requiere [Ollama](https://ollama.com/download/windows) en ejecución en esta PC y un modelo de texto descargado. Si lo abrís después de Trama, pulsá el botón para volver a buscar modelos.
2. Elegí el modelo y el destino. En **Tablero actual**, probá «Sumá una tabla de presupuesto, ampliá la nota sobre Tokio y organizá las tarjetas por tema». Para limitar los cambios, seleccioná las tarjetas en el lienzo antes de abrir el asistente y elegí **Selección**. Para empezar de cero, elegí **Tablero nuevo**. Pulsá **Generar propuesta** o **Ctrl + Enter**.
3. Revisá la propuesta. Podés escribir «Agregá una lista para el equipaje» y pulsar **Ajustar propuesta**. Con **Detener** se cancela la generación. Cerrar la ventana descarta el borrador.
4. Revisá las tarjetas nuevas y las que van a cambiar de contenido o de marco. Usá **Ver original** para comparar. Al reescribir una nota se reemplaza el formato del texto modificado. Pulsá **Aplicar cambios** o **Crear tablero** según el destino. Podés deshacer el conjunto en un solo paso con **Ctrl + Z**.

Trama consulta Ollama en esta PC mediante `127.0.0.1:11434`. Para generar usa el pedido y, al ajustar, el borrador del asistente. Al editar, también usa los textos y posiciones de hasta 80 tarjetas editables del tablero o de la selección. El indicador muestra cuántas se incluyeron. Los textos largos pueden recortarse, en cuyo caso se impide reemplazarlos. Se excluyen los marcos bloqueados, los archivos multimedia, las respuestas de formularios y los demás tableros. El asistente trabaja sin acceso a la web y crea tarjetas de enlace solo con direcciones HTTPS que incluyas en el pedido. Verificá fechas, importes y sumas generados por el modelo.

## Tablas, formularios y audio

- En **Añadir → Tabla** editá directamente los encabezados y las celdas. Usá **+ Fila** y **+ Columna** para ampliar la tabla, y la × para quitar una fila o columna. Cada tabla admite 12 columnas y 60 filas de datos.
- En **Formulario** podés crear hasta 24 preguntas de texto, párrafo, número, fecha o casilla. Elegí **Responder** y **Guardar respuesta** para guardar hasta 100 respuestas en esa tarjeta. **Respuestas** muestra el historial local. Las respuestas se incluyen si compartís una exportación del tablero.
- Elegí **Audio** o arrastrá un archivo MP3, WAV, M4A, OGG o FLAC al lienzo. La reproducción depende de los códecs disponibles en WebView2. Si el asistente crea una tarjeta de audio, usá **Adjuntar audio** para elegir el archivo.
- Usá el botón del imán junto al zoom para alinear bordes y centros con otras tarjetas al agregar o mover elementos. Se recuerda la preferencia en este equipo. Mantené **Alt** al arrastrar para suspender el ajuste temporalmente.

## Editar varias tarjetas

Seleccioná con **Ctrl + clic**, **Mayús + clic** o arrastrando un rectángulo. La barra izquierda muestra las opciones comunes de fondo, línea superior, jerarquía, fuente, tamaño de texto, dimensiones y carpeta vinculada. **Varios** y las muestras rayadas indican valores distintos. Cada ajuste se puede deshacer para toda la selección con **Ctrl + Z**.

Si las tarjetas son del mismo tipo aparecen controles adicionales según corresponda. Por ejemplo, para dos notas podés elegir la fuente del título y los colores del texto y del resaltado, y para varias listas podés mostrar u ocultar las tareas completadas. Al editar spritesheets podés cambiar los FPS o la reproducción conservando el corte de cada una.

## Estilo de cada tablero

- Abrí **Estilo del tablero** con la paleta junto al zoom o desde el menú de tres puntos del tablero. Usá **Agregar nivel** para elegir nombres y colores propios o **Usar ejemplo** para empezar con rojo, amarillo y gris. Pulsá la muestra de cada nivel para elegir entre 12 colores comunes, 12 pastel o un color personalizado. Las flechas cambian la prioridad. Podés ocultar el nombre y la posición de los niveles en las tarjetas.
- Al seleccionar una o varias tarjetas, elegí un nivel para la **Línea superior**, el **Fondo** o ambos. Si cambiás el color de un nivel se actualizan las tarjetas vinculadas a él. Un color manual desvincula solo esa parte. Si eliminás un nivel, se conserva el último color de las tarjetas que lo usaban.
- En **Tarjetas nuevas** elegí el tipo, la fuente, el tamaño y los colores. Podés usar niveles o colores propios. Las siguientes tarjetas de ese tipo se crean con ese estilo. Las copias y las plantillas conservan el formato original. Al pasar a un tablero sin ese nivel conservan su color como color manual.
- La configuración se guarda por tablero y viaja con el tablero exportado.

## Papelera, marcos y plantillas

- **Papelera** en el panel de tableros permite recuperar tarjetas, selecciones y tableros con sus subtableros, incluso al volver a abrir la aplicación. Si también eliminaste el tablero de origen, restauralo primero. Las flechas y referencias se recuperan cuando ambos extremos existen. Podés quitar elementos de la papelera con confirmación.
- Seleccioná varias tarjetas con **Ctrl + clic**, **Mayús + clic** o arrastrando sobre el lienzo y elegí **Crear marco**. Arrastrá el nombre para mover el conjunto, usá el botón **−** para plegar y **+** para desplegar. **Bloquear** evita mover el marco y editar sus tarjetas. El número selecciona sus miembros. La **×** quita el marco y conserva el contenido. Cada tarjeta admite un marco.
- Con varias tarjetas seleccionadas, elegí **Guardar plantilla** y asignale un nombre. Abrí **Plantillas** en el panel o junto al zoom para insertar una copia en el centro de la vista. Se conservan las posiciones relativas, las flechas y referencias internas y los marcos completos. Los accesos a subtableros siguen apuntando al original.
- La papelera y las plantillas se guardan en el espacio local. Los archivos de intercambio de tableros incluyen los marcos y el contenido activo. Para trasladar también la biblioteca y la papelera, conservá la base local y sus carpetas de medios juntas.

## Navegación en tableros grandes

- Tocá **M** o el mapa junto al zoom para ver todo el tablero. Hacé clic en la zona que te interesa, arrastrá el marco o usá las flechas con el mapa enfocado. La rueda ajusta el zoom. Trama dibuja las posiciones de las tarjetas y sus conexiones, incluidas las que están fuera de pantalla.
- Con **Ctrl + Mayús + M** o el marcador junto al zoom, abrí **Vistas guardadas** y elegí **Guardar vista actual**. Podés guardar hasta 50 posiciones con nombre por tablero, cambiarles el nombre y eliminarlas. **Alt + ←** vuelve al punto anterior. Las vistas viajan con el respaldo y la exportación del tablero.
- Durante la sesión, cada tablero recuerda dónde estabas al cambiar a otro. Podés restablecer el encuadre con **Ajustar a la ventana**.

## Actualizaciones en Windows

Desde la versión 2.3.0, Trama busca versiones estables en GitHub al abrirse y cada seis horas. Desde **··· → Buscar actualizaciones** podés desactivar la búsqueda automática, consultar la versión instalada o buscar una nueva. Trama consulta el repositorio público de GitHub y mantiene los tableros en tu equipo.

1. Cuando aparezca el aviso, hacé clic en **Actualizar** y después en **Descargar actualización**. Podés seguir trabajando durante la descarga.
2. Elegí **Reiniciar y actualizar** una vez que termine la verificación. Si elegís **Más tarde**, el archivo queda preparado durante esa sesión.
3. Trama guarda los cambios y verifica un respaldo SQLite antes de cerrar. Reemplaza el ejecutable en su ubicación original y vuelve a abrir el espacio. El nombre del archivo se conserva para que funcionen los accesos directos. Consultá la versión instalada desde el menú.

Para pasar de una versión anterior a 2.3.0, cerrá Trama y abrí el nuevo ejecutable una vez. Usá una carpeta donde tengas permiso de escritura. Trama comprueba el SHA-256 y una firma asociada a la versión. Si falla el guardado, la firma o el respaldo, la instalación se cancela. Si Windows falla al iniciar el nuevo ejecutable, Trama intenta restaurar el anterior. Podés encontrar el ejecutable anterior y la base verificada en la carpeta local `backups/update-<identificador>` del espacio. Los respaldos usan los medios del perfil.

## Migración y respaldo

- Si no hay una base de Trama 2, al iniciar se importa el espacio de `%APPDATA%\Trama\tableros.json`. Trama copia las imágenes y los videos y compara los datos reconstruidos con el original antes de activar la base. Los archivos de Trama 1 quedan intactos. Después de la migración las dos versiones guardan los cambios por separado.
- Trama 2 usa `%APPDATA%\studio.trama.desktop`. La base `trama.sqlite3` contiene las tarjetas, sus conexiones y la disposición del espacio. Las carpetas `blobs` y `media` contienen las imágenes, los videos y los audios. Mantené juntas estas carpetas y la base.
- Para hacer una copia completa en otro disco, cerrá Trama y copiá toda la carpeta `%APPDATA%\studio.trama.desktop`. Para compartir los tableros también podés usar **··· → Respaldar espacio**. El archivo portable incluye los medios y omite las rutas privadas. El límite de importación es de 128 MB.
- En el primer guardado de cada sesión con cambios se conserva la base anterior en `backups/previous.sqlite3`. Si la base principal falta o está dañada, Trama ofrece recuperar esa copia. Al restaurar se conserva por separado la base dañada si existe. Estas copias locales usan los mismos archivos multimedia.

## Novedades de la versión 2.1

- Para cargar una **Spritesheet**, soltá un archivo sobre la tarjeta, incluso si ya tiene una animación. También podés arrastrar una tarjeta de imagen del tablero sobre la spritesheet. La imagen de origen queda donde estaba. Si necesitás la resolución original, usá directamente el archivo del equipo.
- Usá **Vincular carpeta** en los controles de cualquier tarjeta. El botón de carpeta en el borde superior abre esa ubicación en el Explorador. Desde el panel podés cambiar o quitar el vínculo. La ruta solo se guarda en este equipo y se excluye de los archivos exportados.
- Hacé clic en el icono junto al título del tablero o usá **Cambiar icono** con clic derecho en la barra lateral. Elegí uno de los 28 iconos o usá **Subir imagen**. Trama guarda una versión PNG de 128 × 128 y permite reutilizar los iconos de los otros tableros.
- Usá **Fuente del título** para elegir la tipografía de una nota. Manrope es la fuente predeterminada del título y del cuerpo. Los textos pegados se insertan sin los estilos de origen y conservan los saltos de línea.
- Seleccioná una o varias tarjetas, presioná **Ctrl + C**, mové el mouse al lugar donde querés pegarlas y presioná **Ctrl + V** en el mismo tablero o en otro. Se conservan las flechas entre las tarjetas copiadas. Las referencias a subtableros apuntan al mismo destino. El contenido completo queda disponible mientras Trama siga abierta. Si seleccionás texto, se copia solo el texto.

## Primeros pasos

- Abrí **Recorrido guiado** desde la barra lateral o el menú **···**. Avanzá y retrocedé con las flechas. Para salir en cualquier momento usá **Omitir** o **Esc**.
- En **··· → Personalizar atajos**, elegí una acción y presioná la combinación. Trama guarda los cambios en este dispositivo. Los atajos que aparecen en esta guía son los originales.
- Para centrar una tarjeta, seleccionala y usá **Centrar al 100 %** (la mira) o presioná **F** fuera de un editor de texto. Este atajo se puede personalizar.
- En **Texto de toda la tarjeta**, elegí un tamaño en píxeles. En las notas se unifican los tamaños del título y del cuerpo y se conservan negritas, listas y colores. Para cambiar solo un fragmento, marcalo y usá **Selección**.
- Cambiá el nombre del tablero con un clic en el título superior y confirmá con **Enter** o al salir del campo. También podés usar clic derecho sobre un tablero de la barra lateral y elegir **Cambiar nombre**.
- Seleccioná una tarjeta para ver las acciones arriba y los controles de edición a un costado. El botón junto a **Deshacer** alterna entre esta disposición y el panel lateral.
- Arrastrá una herramienta desde la barra lateral **Añadir** hasta el lugar donde querés la tarjeta. También podés hacer clic en la herramienta para añadirla. Usá **Imagen** para fotos o GIF, **Video** para MP4 o WebM, o soltá los archivos directamente en el lienzo. Los GIF se animan automáticamente y los videos tienen controles de reproducción.
- Para recuperar la animación de un GIF importado en una versión anterior, seleccioná su tarjeta y usá **Cambiar imagen** para elegir el GIF original.
- Seleccioná una imagen y usá **Guardar imagen…** para descargar la copia del tablero. **Mostrar en carpeta** abre el Explorador con la última copia guardada o el archivo de origen seleccionado. Las rutas se guardan solo en este equipo.
- Usá la luna o el sol en la barra superior para cambiar de tema. Trama recuerda tu elección al volver a abrirla.
- Seleccioná una tarjeta para editar su contenido en el lienzo. En las listas de tareas, escribí en **Nueva tarea** y presioná **Enter**. Al dejar de seleccionar la tarjeta se agregan las tareas y subtareas que hayas dejado escritas. El botón **Copiar lista** junto al título copia el título, las tareas y las subtareas con sus casillas, incluidas las completadas. Podés pegarlas en ChatGPT o en cualquier editor.
- Para añadir subtareas, seleccioná la lista y pulsá **+** junto a una tarea. Escribí cada subtarea, presioná **Enter** para agregarla y **Esc** para cerrar el campo. Al completar todas las subtareas se marca la tarea principal. También podés marcar o desmarcar el grupo desde la casilla principal.
- En una nota, usá **Añadir título** para editarlo en la tarjeta. El título se oculta al salir del campo si lo dejás vacío.
- El panel de la nota permite cambiar el formato del texto. Incluye viñetas, listas numeradas, sangrías, alineación, encabezados, citas, resaltado y colores comunes, pastel o personalizados.
- El panel también permite cambiar el fondo y la línea superior de la tarjeta seleccionada.
- Para crear una **referencia**, hacé clic en el punto blanco de la tarjeta y elegí **Vincular por referencia**. Buscá por nombre, contenido o tablero. Las dos tarjetas muestran el vínculo. Si una tarjeta tiene varias referencias, hacé clic en el contador para elegir el destino, sumar otra o quitar un vínculo.
- Al abrir una referencia, Trama centra la tarjeta al 100 %. Usá **Alt + ←** o **Volver** para recuperar el tablero, la posición y el zoom de origen. Podés cambiar el atajo en **Personalizar atajos**. El historial de saltos se guarda durante la sesión.
- **Respaldar espacio** incluye las referencias entre tableros. Al exportar un tablero individual se conservan las referencias cuyos dos extremos estén dentro de la exportación.
- Las tarjetas nuevas son cuadradas. Para ajustar su tamaño, arrastrá la esquina inferior derecha. Arrastrá el punto blanco hacia otra tarjeta para conectarlas.
- Ocultá o mostrá el panel de tableros con el botón situado junto a la ruta del tablero.
- Seleccioná una flecha para editar su color, grosor, tamaño de punta y texto opcional. Podés eliminarla desde el panel lateral o con **Supr**.
- Desde **Accesibilidad**, en la barra superior, podés ampliar los controles de la interfaz hasta el 150 %.
- Mantené presionado el botón central del mouse y arrastrá para mover el lienzo. También podés arrastrar mientras mantenés presionada la barra espaciadora.
- Arrastrá con el botón izquierdo desde un espacio vacío para seleccionar varias tarjetas con un rectángulo. Arrastrá cualquiera de las seleccionadas para moverlas juntas.
- Podés mover y soltar tarjetas a ambos lados del origen del lienzo. **Ajustar a la ventana** vuelve a encuadrar todo el tablero.
- En **Añadir → Imagen con IA**, escribí una descripción, elegí un modelo de Codex y pulsá **Generar**. Trama usa Codex instalado en esta computadora y su sesión administrada de ChatGPT. La generación necesita conexión a internet y usa el límite de Codex de tu plan. La imagen se guarda en el tablero y viaja con sus exportaciones.
- Seleccioná la imagen generada para girarla, voltearla o solicitar cambios con **Editar con IA**. El historial del tablero permite deshacer los cambios.
- Usá **Exportar** para guardar el tablero actual y sus subtableros en un archivo `.trama.json`. Desde el menú **···** podés importar el archivo o respaldar todo el espacio.

## Probar una spritesheet

Trama prepara una vista previa local del tamaño de cada tarjeta. Al acercarte o cambiar el tamaño, actualiza la resolución después de que terminás de mover el control. La hoja original conserva todos sus píxeles. Las tarjetas fuera de la vista dejan de reproducirse y retoman el cuadro al volver.

1. Arrastrá **Spritesheet** al lienzo. Pulsá **Cargar spritesheet** o soltá una imagen encima de la tarjeta. Se acepta PNG, WebP, JPEG, BMP y AVIF de hasta 30 MB y 32 megapíxeles. La imagen se guarda localmente a resolución original.
2. Elegí **Columnas y filas** para repartir la hoja en una grilla o **Tamaño de celda** para indicar ancho y alto en píxeles. La grilla empieza en la esquina superior izquierda. Ajustá el margen inicial y la separación entre cuadros en cada eje. Los bordes incompletos se descartan.
3. Para hojas transparentes, podés omitir las celdas vacías o elegir **Automático por transparencia**. El modo automático separa los grupos de píxeles conectados y recorta sus bordes. Si hay partes sueltas o querés conservar el desplazamiento original, conviene la grilla. Las opciones por transparencia funcionan hasta 16 megapíxeles. El máximo es de 4096 cuadros.
4. Elegí el orden y el pivote. Revisá los cuadros numerados y hacé clic en uno para verlo en pausa. En la vista previa configurá el rango, la velocidad de 1 a 60 FPS, el suavizado y el modo de reproducción.
5. Pulsá **Aplicar corte**. Podés pausar, avanzar, retroceder y recorrer la animación con el deslizador de la tarjeta. Hacé doble clic sobre la vista previa o pulsá el botón de FPS para volver al editor. **Esc** cancela los cambios.

Usá Trama 1.11 o posterior para editar tableros que contengan spritesheets. Si guardás el tablero con una versión anterior, esa versión puede omitir las tarjetas nuevas.

## Carruseles de imágenes y GIF

- Para agrupar imágenes del tablero, seleccioná dos o más con un rectángulo o **Mayús + clic** y pulsá **Crear carrusel**. Se incluyen las imágenes y los GIF seleccionados. El resto de las tarjetas se queda en su lugar.
- Para crear uno desde archivos, elegí **Añadir → Carrusel** y seleccioná varias imágenes o GIF. Para ampliar uno existente, usá **Añadir imágenes** en el panel de edición o soltá los archivos encima del carrusel.
- Usá las flechas de la tarjeta o **← / →** para navegar. El pie de cada imagen se edita directamente en la tarjeta. El panel lateral permite reordenar, guardar o quitar la imagen visible.
- Hacé doble clic en una imagen, un GIF o un video para ampliarlo. Cerrá con **Esc**, con la cruz o haciendo clic en el fondo.
- Hacé doble clic en la imagen del carrusel o elegí **Ampliar carrusel**. Hacé clic en una miniatura para verla en el centro. **← / →** recorren el carrusel, **Inicio / Fin** llevan a los extremos y **Re Pág / Av Pág** cambian de página cuando hay más de doce miniaturas.
- Hacé clic en la imagen central o presioná **Espacio** para alternar entre la vista con miniaturas y **Solo imagen**. Cerrá con **Esc**, el botón de cierre o haciendo clic en el fondo. La tarjeta conserva la última imagen elegida.
- **Separar imágenes** coloca las tarjetas en una cuadrícula de hasta tres columnas y recupera sus flechas internas. Las flechas externas pasan al carrusel y, al separarlo, quedan en la primera imagen. Si varias flechas coinciden en origen y destino se conserva una. Para recuperar la distribución y las conexiones originales, deshacé la conversión con **Ctrl + Z**.
- Usá Trama 1.8 o posterior para abrir y guardar tableros con carruseles. Las versiones anteriores pueden omitirlos al guardar.

## Otras tarjetas y herramientas

- En **Añadir**, hacé clic o arrastrá **Ficha** para organizar pares de campo y valor. Podés agregar hasta 40 campos, por ejemplo para personajes, localizaciones o recursos.
- **Fecha** sirve para poner un plazo, anotar detalles y marcar la entrega como completada. Usa el calendario local del equipo. No envía notificaciones.
- **Enlace** obtiene la vista previa de Open Graph al pegar una dirección o confirmarla con **Enter** o al salir del campo. Muestra los datos disponibles del sitio y respeta un título propio. La vista previa queda guardada con el tablero, incluso en la exportación. Para un enlace anterior o para volver a intentarlo, seleccioná la tarjeta y usá **Actualizar vista previa**. Si el sitio no ofrece esos datos o bloquea el acceso, el enlace sigue funcionando. Trama solo consulta páginas web públicas y sus imágenes, sin usar las cookies del navegador.
- **Código** conserva el texto y la sangría, admite un nombre de lenguaje y permite copiar el fragmento. No ejecuta el contenido.
- **Pendientes** reúne las entregas y las tareas abiertas de todos los tableros. Seleccioná una para ir a su tarjeta. También se abre desde el menú **···**.
- En una lista podés **Ocultar completadas** y cambiar el orden de las tareas o subtareas. Editá la fila y presioná **Alt + ↑** o **Alt + ↓**.
- Para reducir el espacio vacío de una tarjeta, usá **Ajustar al contenido** en el panel de edición.
- Para mover varias tarjetas a un subtablero, seleccionalas y elegí **Crear subtablero**. Conservan su disposición y las flechas entre ellas. Las conexiones con otras tarjetas se redirigen al acceso del subtablero y se juntan las flechas repetidas. **Ctrl + Z** deshace la operación.
- **Mayús + clic** suma o quita tarjetas. Fuera de un editor, **Ctrl + A** selecciona todo el tablero, **Ctrl + D** duplica la selección y **Supr** la elimina. El panel de selección permite alinear tarjetas o acomodarlas en fila o columna. Las copias conservan las flechas internas y los accesos a subtableros apuntan al mismo destino.
- En **Accesibilidad → Reducir movimiento** podés desactivar las animaciones del visor y las transiciones del tablero. La app también respeta la preferencia de movimiento reducido de Windows.
- **F8** activa o desactiva el modo foco. Oculta los paneles y el título para aprovechar el espacio del lienzo.

## Ejecutar y compilar

Trama usa Tauri 2, Rust y SQLite. La interfaz está en `src/` y la integración con Windows en `src-tauri/`. El directorio `desktop/` conserva la implementación anterior de Electron como referencia. El ejecutable nuevo usa WebView2 y funciona sin Electron ni Node instalados.

Para desarrollar en Windows x64 instalá Rust estable para MSVC, las herramientas de compilación de Visual Studio con C++ y el SDK de Windows, WebView2 y Node.js 24. Ejecutá estos comandos desde la raíz del proyecto en PowerShell.

```powershell
$env:CARGO_TARGET_DIR = Join-Path $env:LOCALAPPDATA 'Trama-build\target'
npm test
cargo test --release --locked --manifest-path src-tauri/Cargo.toml --bin trama
npm run build
```

El ejecutable portátil queda en `dist`. Usá `npm start` para compilar y abrir la aplicación. Para probar sin tocar tus tableros, definí primero `$env:TRAMA_TEST_PROFILE = Join-Path $env:TEMP ([guid]::NewGuid().ToString())` en una terminal aparte. Podés colocar una copia de los datos anteriores en la subcarpeta `legacy` de ese perfil.

El lienzo descarga el contenido de las tarjetas lejanas y lo repone cuando se acercan a la vista. El historial guarda las diferencias entre cambios. SQLite recibe únicamente los registros modificados y las imágenes idénticas comparten un único archivo.

## Fotografías del tablero de ejemplo

Se generaron con la herramienta integrada ImageGen y se guardaron como archivos WebP en `src/assets`.

**`costa.webp`**

> Photorealistic natural editorial interior design photograph, wide horizontal crop 3:2. View from inside a minimal rustic Mediterranean limewashed residence through a tall softly rounded stone arch toward the blue-green sea and sunny cliffs. Warm sand-colored stucco walls, small terra cotta jar on the left, warm limestone floor, spiky agave outside, ribbons of calm white sunlight, quiet atmosphere. The large arch sits centrally, with sea and headland clearly visible. Sophisticated architectural magazine film photography with fine textures. Empty, no people, no text, no graphics.

**`materiales.webp`**

> Photorealistic natural editorial interior-design materials photograph, horizontal 3:2. A carefully arranged warm neutral still life, rough travertine slabs in the foreground, draped natural flax linen, round matte terracotta jar, olive branch on warm sun-soaked cream plaster. Rich tactile scale, slightly overhead angle, sharp warm daylight from the left hand side, refined magazine photography, beige and terracotta muted palette. No people, typography or graphics.
