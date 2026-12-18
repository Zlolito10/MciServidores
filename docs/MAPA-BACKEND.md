# Cómo modificar el backend de MCI Servidores

El código editable está en [functions/src](../functions/src). El archivo [index.ts](../functions/src/index.ts) conecta las 30 funciones de Firebase con sus rutas y módulos. Al compilar, TypeScript genera `functions/lib/index.js`. Cualquier cambio manual en `lib` puede perderse en la siguiente compilación.

## Empezar por el cambio que quieres hacer

| Quiero cambiar… | Dónde empezar | Qué revisar después |
| --- | --- | --- |
| La hora del aviso de entrada | [Ventanas de recordatorio](../functions/src/index.ts#L4705) | `checkInStart` y `checkInEnd` delimitan el aviso entre 40 y 35 minutos antes del evento. Conserva una ventana compatible con la ejecución cada cinco minutos. |
| Los datos que ve un servidor sobre otro | [Campos de la lista de asignados](../functions/src/assignment-roster.ts#L4) | Revisa [qué recibe cada perfil](../functions/src/assignment-roster.ts#L38), las [reglas del listado](../firestore.rules#L304) y los documentos ya guardados. |
| La recuperación de acceso por usuario | [Cliente de recuperación](../frontend/src/services/username-recovery.js) | Sigue el [procedimiento de recuperación](RECUPERAR-ACCESO.md). El inicio de sesión con contraseña tiene [otro controlador](../functions/src/index.ts#L726). |
| Cuánto tiempo permanecen los archivos en Storage | [`archiveOldEventFiles`](../functions/src/cleanup.ts#L5) | El valor inicial de `maxAgeDays` es 14. La tarea puede borrar el original después de comprobar la copia en Drive. |
| Qué puede consultar un administrador | [Rutas del historial](../functions/src/admin-read-routes.ts#L27) | Comprueba el perfil requerido, los campos devueltos y los límites de lectura. |

Antes de editar una ruta, busca la llamada desde el frontend. La aplicación también consulta Firestore directamente. [`isBffEnabled`](../frontend/src/app/runtime.jsx#L370) comprueba si `VITE_ENABLE_BFF` vale `1`. Si la pantalla usa el SDK de Firebase, revisa su consulta y las reglas. Por ejemplo, las [consultas de eventos](../frontend/src/services/bounded-event-queries.js) y el [cliente de asignaciones](../frontend/src/services/assignment-client.js) tienen su propia lógica.

## Qué se recuperó y qué cambió

- El [código de referencia](../recovered/backend-snapshots/src/index.ts) proviene del ZIP de fuentes de segunda generación. Se conservaron también los [archivos de configuración y dependencias](../recovered/backend-snapshots). Usa esa carpeta para comparar versiones.
- El [inventario](../recovered/functions-inventory.json) registra 28 funciones de primera generación y dos de segunda en `us-central1`. Las fuentes encontradas en tres imágenes de primera generación coincidieron con las del ZIP. Faltan los 28 ZIP individuales de primera generación. El [registro de procedencia](../recovered/backend-source-provenance.json) identifica las muestras y las huellas de los archivos.
- La [versión de trabajo](../functions/src) incluye módulos separados para permisos, asistencia privada, avisos, Drive y seis consultas administrativas. También cambiaron las dependencias. Consulta los [cambios del backend](../functions/RECOVERY-CHANGES.md) y el [estado de recuperación](RECOVERY-STATUS.md).
- El mapa describe el contenido del repositorio. Las reglas y funciones activas en Firebase pueden diferir. Actualizar solo el login en Hosting deja intactas las funciones, las reglas y los índices.

## Las 30 funciones de Firebase

Cada enlace lleva a la implementación en GitHub. En el editor usa `Ctrl+G` con el número de línea del enlace o busca `exports.` seguido del nombre. Al principio de `index.ts` hay una declaración conjunta. La implementación aparece más abajo. Las dos funciones de segunda generación están marcadas como Gen2.

### Entradas HTTP, mantenimiento e imágenes

| Función | Cuándo se ejecuta y qué hace |
| --- | --- |
| [`api`](../functions/src/index.ts#L6041) | Recibe peticiones HTTP y las pasa a la aplicación Express compartida. |
| [`serverApi`](../functions/src/index.ts#L7271) | Recibe las rutas de Hosting y usa la misma aplicación Express. Aquí se ajustan sus recursos y tiempo de espera. |
| [`backfillPendingUsers`](../functions/src/index.ts#L6559) | Reconstruye la lista de usuarios pendientes mediante una petición de mantenimiento autorizada. |
| [`fixStorageCors`](../functions/src/index.ts#L7232) | Modifica la política de solicitudes entre orígenes del bucket de Storage. Afecta a todo el bucket. |
| [`onImageFinalizeGenerateThumb`](../functions/src/index.ts#L4342) | Gen2. Al finalizar una subida en Storage, genera miniaturas para las rutas admitidas de perfiles, eventos y plantillas. |
| [`backfillProfilePhotoThumbs`](../functions/src/index.ts#L3931) | Llamada administrativa para generar miniaturas de fotos de perfil existentes. |
| [`backfillEventThumbs`](../functions/src/index.ts#L4089) | Llamada administrativa para generar miniaturas de imágenes de eventos existentes. |
| [`migrateEventImagesFromDataUrl`](../functions/src/index.ts#L4259) | Llamada administrativa para migrar imágenes de eventos guardadas como URL de datos. |

### Eventos, asignaciones y asistencia

| Función | Cuándo se ejecuta y qué hace |
| --- | --- |
| [`attendanceSyncOnAssignmentWrite`](../functions/src/index.ts#L3818) | Al escribir una asignación, actualiza el marcador de sincronización de asistencia. |
| [`attendanceSyncOnEventWrite`](../functions/src/index.ts#L3826) | Al escribir un evento, actualiza el mismo [marcador](../functions/src/index.ts#L3803). |
| [`onEventWritten`](../functions/src/index.ts#L6105) | Examina cambios del evento y coordina actualización de datos, miniaturas y avisos. |
| [`onEventTemplateWritten`](../functions/src/index.ts#L6275) | Registra cambios de `event_templates` para que los clientes puedan refrescar las plantillas. |
| [`onAssignmentWritten`](../functions/src/index.ts#L6280) | Sincroniza la lista de asignados, marca cambios y gestiona el aviso al usuario. |
| [`onAttendanceWritten`](../functions/src/index.ts#L6677) | Al escribir en `attendance_records`, actualiza los indicadores de cambios y asistencia. |
| [`onCommandWritten`](../functions/src/index.ts#L6964) | Al crear un comando, comprueba permisos y procesa la réplica de repertorio, materiales o asignaciones, o la restauración del repertorio. |
| [`onEventDeleted`](../functions/src/index.ts#L7148) | Al borrar un evento, recorre por lotes las siete subcolecciones indicadas en `subcollections`. Revisa esa lista si añades una nueva. |

### Usuarios y organización

| Función | Cuándo se ejecuta y qué hace |
| --- | --- |
| [`onUserWritten`](../functions/src/index.ts#L6614) | Sincroniza el directorio, los pendientes y la caché cuando cambia un perfil de `users`. |
| [`onRoleWritten`](../functions/src/index.ts#L6657) | Al escribir en `roles`, registra cambios y actualiza la caché. |
| [`onServiceAreaWritten`](../functions/src/index.ts#L6667) | Al escribir en `service_areas`, registra cambios y actualiza la caché. |
| [`onMinistryDeleted`](../functions/src/index.ts#L7179) | Al borrar un área de servicio, limpia los roles asociados y las referencias en perfiles. |
| [`onUserDeleted`](../functions/src/index.ts#L7209) | Limpia las asignaciones al borrar el documento de `users` en Firestore. Eliminar solo la cuenta de Firebase Auth no activa esta función. |

### Notificaciones, contenido y tareas programadas

| Función | Cuándo se ejecuta y qué hace |
| --- | --- |
| [`onChangeMetaUpdated`](../functions/src/index.ts#L6050) | Gen2. Escucha `changes/meta`. El envío masivo está desactivado por su coste de lectura. Solo deja constancia en el registro. |
| [`onUserTokenWritten`](../functions/src/index.ts#L6602) | Cuando cambia `userTokens`, sincroniza las suscripciones a temas de Firebase Cloud Messaging (FCM). |
| [`onCommentWritten`](../functions/src/index.ts#L6683) | Registra cambios y gestiona avisos de nuevos comentarios. Filtra las actualizaciones que solo modifican reacciones. |
| [`onRepertoireWritten`](../functions/src/index.ts#L6750) | Actualiza indicadores del evento y repertorio y gestiona avisos al añadir canciones. |
| [`onMaterialWritten`](../functions/src/index.ts#L6852) | Actualiza indicadores y gestiona avisos cuando se añade material a un evento. |
| [`onNotificationWritten`](../functions/src/index.ts#L6956) | Actualiza el indicador de cambios de `notifications`. El envío se realiza por separado. |
| [`onChatMessageWritten`](../functions/src/index.ts#L7275) | Al crear un mensaje en `private_chats/{userId}/messages`, procesa el aviso correspondiente. |
| [`attendanceReminders`](../functions/src/index.ts#L4656) | Cada cinco minutos en `America/Guayaquil`, evalúa las ventanas de entrada, apertura de salida y salida final. |
| [`cleanupOldFiles`](../functions/src/index.ts#L7415) | Los domingos a las 03:00 de `America/Mexico_City`, archiva archivos antiguos de `events/` en Drive. Esta tarea usa una zona horaria distinta de la de los avisos. |

## Rutas de la aplicación Express

Hosting dirige `/api/**` y `/comments/**` a `serverApi` en [firebase.json](../firebase.json#L102), [firebase.production.json](../firebase.production.json#L142) y [firebase.login.json](../firebase.login.json#L157). Para modificar una respuesta HTTP, abre el controlador de la tabla. Los parámetros como `:eventId` representan identificadores variables.

| Sección | Rutas y controladores |
| --- | --- |
| Sesión | [Registro de rutas](../functions/src/index.ts#L928). [`sessionLoginHandler`](../functions/src/index.ts#L660), [`passwordLoginHandler`](../functions/src/index.ts#L726), [`sessionLogoutHandler`](../functions/src/index.ts#L809), [`/api/session/refresh`](../functions/src/index.ts#L820), [`meHandler`](../functions/src/index.ts#L840) y [`/api/customToken`](../functions/src/index.ts#L988). |
| Panel y sincronización | [`/api/dashboard`](../functions/src/index.ts#L2462), [`/api/changes/meta`](../functions/src/index.ts#L625) y [`touchChangeMeta`](../functions/src/index.ts#L523). |
| Eventos | [Lista](../functions/src/index.ts#L1129), [detalle](../functions/src/index.ts#L1255), [crear, editar y eliminar](../functions/src/index.ts#L2824), [imagen](../functions/src/index.ts#L1068) y [plantillas](../functions/src/index.ts#L2943). |
| Asignaciones | [`PUT` y `DELETE /api/events/:eventId/assignments/:assignmentId`](../functions/src/index.ts#L1363), [marcar asistencia](../functions/src/index.ts#L1448) y [subir evidencia](../functions/src/index.ts#L1578). |
| Informes de servicio | [`/api/service-history`](../functions/src/index.ts#L3598) usa [`userServiceHistory`](../functions/src/service-history.ts#L23). En `/api/attendance/` revisa [eventos](../functions/src/index.ts#L3611), [registros](../functions/src/index.ts#L3671) y [estadísticas por persona](../functions/src/index.ts#L3726). |
| Repertorio | [Consultar canciones](../functions/src/index.ts#L1313) y [crear, editar, reordenar o eliminar](../functions/src/index.ts#L1720). |
| Archivos | [Consultar materiales](../functions/src/index.ts#L1336), [editar materiales](../functions/src/index.ts#L1876), [subir](../functions/src/index.ts#L1964), [biblioteca](../functions/src/index.ts#L2107) y [descargas](../functions/src/index.ts#L5117). |
| Comentarios | [Recientes](../functions/src/index.ts#L2631), [publicar y borrar](../functions/src/index.ts#L2740), [reacciones](../functions/src/index.ts#L5374). |
| Perfiles | [Lista y preferencias](../functions/src/index.ts#L3187), [foto](../functions/src/index.ts#L3246), [contraseña](../functions/src/index.ts#L3327), [baja propia](../functions/src/index.ts#L3357), [administrar otro perfil](../functions/src/index.ts#L3547). |
| Organización | [`/api/roles`](../functions/src/index.ts#L3008) y [`/api/service_areas`](../functions/src/index.ts#L3117). |
| Dispositivos | En [`/api/notifications/`](../functions/src/index.ts#L3402) busca `token`, `register`, `token/remove` y `unregister`. |
| Envíos FCM | En `/api/notify/` revisa [user](../functions/src/index.ts#L5211), [users](../functions/src/index.ts#L5503), [repertoire](../functions/src/index.ts#L5667), [materials](../functions/src/index.ts#L5833), [all](../functions/src/index.ts#L5905) y [week](../functions/src/index.ts#L6040). |
| Réplicas y recuperación | [`/api/commands`](../functions/src/index.ts#L2802), [copias de asignaciones](../functions/src/index.ts#L2186) y [consulta histórica y restauración](../functions/src/index.ts#L2308). Las restauraciones escriben datos. Revisa [la guía de recuperación histórica](BACKEND-PITR.md) antes de usarlas. |
| Historial administrativo | [`registerAdminReadRoutes`](../functions/src/admin-read-routes.ts#L27) agrupa seis consultas de `/api/admin/` para `master_admin`. Incluye historial, metadatos y telemetría. [`firestore-reads`](../functions/src/admin-read-routes.ts#L92) devuelve `METRICS_NOT_COLLECTED` porque falta el medidor de lecturas facturables. |

**Hay dos rutas registradas dos veces.** Para `GET /api/events/:id/details` compara [la primera](../functions/src/index.ts#L1255) y [la segunda](../functions/src/index.ts#L2883). Para `DELETE /api/users/:id` compara [la primera](../functions/src/index.ts#L3585) y [la segunda](../functions/src/index.ts#L3779). Express las examina en orden. Si la primera responde sin llamar a `next()`, los cambios exclusivos de la segunda no se verán.

## Permisos, reglas e índices

El cliente que accede directamente a Firebase depende de las reglas. En una ruta que usa el SDK de administración, comprueba además la identidad y los permisos en el servidor.

| Capa | Archivos y puntos de edición |
| --- | --- |
| Peticiones HTTP | [Origen y middleware](../functions/src/index.ts#L93), [protección CSRF y sesión](../functions/src/index.ts#L191), [App Check](../functions/src/app-check.ts#L29), [límites de solicitudes](../functions/src/request-cost-guard.ts#L8) y [cuota de avisos](../functions/src/request-cost-guard.ts#L46). |
| Autorización del servidor | [Autenticación de peticiones](../functions/src/release-security.ts#L26), [alcance de asignaciones](../functions/src/release-security.ts#L93), [validación y toma de comandos](../functions/src/release-security.ts#L119). |
| Asignaciones privadas | [Sincronización de la lista](../functions/src/assignment-roster.ts#L43), [entrega de evidencias](../functions/src/assignment-roster.ts#L57) y [consulta histórica](../functions/src/historical-assignments.ts#L21). |
| Firestore, identidad y comunidad | [Perfiles](../firestore.rules#L121), [directorio](../firestore.rules#L152), [dispositivos](../firestore.rules#L190), [formación](../firestore.rules#L201), [enseñanza](../firestore.rules#L228), [comentarios](../firestore.rules#L239), [roles](../firestore.rules#L264) y [chat privado](../firestore.rules#L411). |
| Firestore, eventos | [Eventos](../firestore.rules#L270), [asignaciones y lista](../firestore.rules#L290), [repertorio y materiales](../firestore.rules#L310), [áreas, plantillas y biblioteca](../firestore.rules#L354), [consultas de grupo](../firestore.rules#L373) y [comandos](../firestore.rules#L390). |
| Storage | [Fotos de perfil](../storage.rules#L46), [eventos y plantillas](../storage.rules#L60), [ministerios](../storage.rules#L86), [archivos de eventos](../storage.rules#L99), [materiales](../storage.rules#L115), [evidencias de asistencia](../storage.rules#L125) y [regla final](../storage.rules#L138). |

En [firestore.indexes.json](../firestore.indexes.json) hay cinco índices compuestos. Si cambias el filtro u orden de una consulta, contrástalos con el ámbito y el orden de campos del índice.

| Ámbito | Campos en orden |
| --- | --- |
| Colecciones `udlv_courses`, `udlv_sections` y `udlv_classes` | `ministryId` ascendente y `createdAt` descendente. Cada colección tiene su propio índice. |
| Colección `app_telemetry_daily_routes` | `day` y `type` ascendentes, `bytes` descendente. |
| Grupo de colecciones `assignments` | `userId` ascendente y `eventDate` descendente. La sección `fieldOverrides` también define índices de un solo campo para `userId`. |

## Dependencias externas y configuración privada

Consulta los nombres de variables en [functions/.env.example](../functions/.env.example). Mantén las credenciales, códigos, tokens y datos de usuarios fuera del repositorio y de los archivos que compartas.

- **Autenticación y App Check.** El acceso REST usa `MCI_FIREBASE_WEB_API_KEY`. Revisa `MCI_ALLOWED_ORIGINS`, `MCI_APP_CHECK_MODE` y `MCI_APP_CHECK_WEB_APP_ID` junto con [la configuración de App Check](APP-CHECK.md).
- **Directorio y avisos.** Consulta [`syncUserDirectory`](../functions/src/user-directory.ts#L33), [`registerDeviceToken`](../functions/src/user-directory.ts#L55), [suscripciones a temas](../functions/src/notification-topics.ts#L14), [fechas y datos de avisos](../functions/src/notification-utils.ts) y [adaptadores de servicios](../functions/src/runtime-services.ts). La entrega real depende de los permisos del navegador, del registro del dispositivo y de FCM.
- **Drive.** [`prepareDriveArchive`](../functions/src/drive-archive.ts#L43) comprueba el destino y [`archiveFunctionRuntimeOptions`](../functions/src/backend-release.ts#L7) asocia los secretos de la tarea. Revisa `MCI_DRIVE_ARCHIVE_FOLDER_ID`, `MCI_DRIVE_AUTH_MODE` y las variables `MCI_DRIVE_OAUTH_*` con la [guía de autorización del propietario](DRIVE-OWNER-OAUTH.md). La tarea valida el identificador, tamaño y checksum de la copia y condiciona el borrado a la generación original de Storage.

## Comprobar una modificación sin publicar

Desde la raíz del proyecto, instala las dependencias si faltan y compila con el [script de Functions](../functions/package.json). La versión de Node declarada para las funciones en Firebase es 22.

```sh
npm ci
npm --prefix functions ci
npm --prefix functions run build
```

Después ejecuta las pruebas del área modificada. Estos ejemplos utilizan los módulos compilados y se pueden ejecutar sin levantar emuladores.

```sh
node --test tests/backend-adapters.test.mjs tests/backend-cost-security.test.mjs
node --test tests/backend-assignment-privacy.test.mjs tests/backend-historical-assignments.test.mjs
node --test tests/backend-notification-topics.test.mjs
node --test tests/backend-drive.test.mjs tests/backend-drive-oauth.test.mjs tests/backend-drive-preflight.test.mjs
```

Estas comprobaciones locales cubren lógica y contratos. Para confirmar la configuración activa de Firebase, la autorización del propietario de Drive y la recepción en un dispositivo real hacen falta verificaciones independientes. Consulta [pendientes de producción](PRODUCTION-GAPS.md) antes de preparar una publicación.
