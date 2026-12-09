# Conservar la carpeta actual con OAuth del usuario elegido

Se eligió conservar `Respaldo MCI` mediante OAuth de usuario. El código permite preparar y comprobar ese acceso localmente, sin desplegar ni leer/borrar objetos de Storage de producción. La comprobación IAM de la cuenta de servicio queda como diagnóstico histórico; esta opción no necesita concederle un rol nuevo.

## Consentimiento local con el cliente existente

El cliente web recuperado tiene autorizado el origen `http://localhost:5000`. El bootstrap usa el modelo **GIS authorization code con popup** en ese origen y canjea el código con `redirect_uri` igual al origen. No añade un callback a la configuración OAuth ni crea otro cliente. Este comportamiento está documentado en [GIS Code Model](https://developers.google.com/identity/oauth2/web/guides/use-code-model) y [CodeClientConfig](https://developers.google.com/identity/oauth2/web/reference/js-reference).

Para cargar GIS sobre HTTP localhost, únicamente el documento local usa `Referrer-Policy: no-referrer-when-downgrade`, tanto en cabecera como en meta, siguiendo la [configuración oficial de Google](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid). El servidor rechaza URLs con query antes de servir ese documento; códigos, scopes y tokens no forman parte de su URL. Las respuestas API y sus peticiones fetch conservan `no-referrer`.

El popup GIS no expone parámetros PKCE personalizados. El código no inventa esa opción: comprueba Host, dirección loopback, Origin exacto, cookie HttpOnly/SameSite, encabezado personalizado y CSRF, además de un intento aleatorio de un uso que caduca a los cinco minutos. El servidor solo escucha en `127.0.0.1`; la sesión completa dura quince minutos.

Si Google no responde, la interfaz muestra orientación tras quince segundos sin afirmar que la ventana se abrió o falló. Al caducar el intento según el plazo del servidor, permite preparar uno nuevo; nunca reabre un popup automáticamente. Los errores oficiales de ventana cerrada o bloqueada requieren preparación nueva. Un callback aceptado cancela los temporizadores antes del intercambio de código, y los callbacks/errores tardíos no pueden alterar otro intento. Cuatro pruebas con reloj falso verifican esos casos sin navegador ni consentimiento real.

El scope solicitado es `openid email https://www.googleapis.com/auth/drive.file`, con `include_granted_scopes:false`. El servidor verifica firma/audiencia del ID token, identidad esperada y correo verificado, audiencia/caducidad/scopes del access token y presencia del refresh token offline. Rechaza scopes de Drive más amplios inesperados; no hace fallback automático a acceso completo.

`drive.file` necesita que el usuario comparta con esta aplicación la carpeta preexistente mediante Google Picker. Pegar un ID o tener acceso en otro conector no proporciona ese permiso a este cliente. La interfaz solo acepta la selección de la carpeta configurada y el backend vuelve a comprobarla antes de guardar. Google recomienda [drive.file con Picker](https://developers.google.com/workspace/drive/api/guides/api-specific-auth).

Para que esa selección funcione deben estar disponibles Drive API, Picker API y una API key pública admitida por Picker para el proyecto del cliente. La utilidad no habilita APIs ni cambia restricciones de claves automáticamente.

La lectura inicial encontró ambas APIs deshabilitadas y la clave web limitada a otras APIs. Después de la autorización explícita del usuario se habilitaron `drive.googleapis.com` y `picker.googleapis.com` y se añadió únicamente `picker.googleapis.com` a los destinos permitidos de la misma clave. Las lecturas CLI posteriores devolvieron ambas APIs `ENABLED`; una comparación independiente de snapshots redactados confirmó los 26 objetos de destinos previos íntegros, incluidos sus métodos, y un único destino nuevo (27 en total). Las demás restricciones de la clave permanecieron iguales. La evidencia está en `recovery/drive-oauth-cloud-validation.json`; esta revisión no leyó credenciales ni realizó mutaciones Cloud. No se cambió el cliente OAuth, IAM ni Hosting. Habilitar las APIs no demuestra por sí solo consentimiento, credenciales offline ni una subida real. La comprobación de la consola encontró el estado OAuth «En producción»; no se publicaron ni modificaron sus pantallas de consentimiento.

## Archivos privados y ejecución

El archivo de configuración combina el cliente web existente con el origen observado, correo esperado, ID de carpeta, número de proyecto, API key pública y ruta privada de salida. Se prepara únicamente en `recovery/private/`, que Git ignora; no se piden secretos por chat. El bootstrap admite `--config` con ese archivo o JSON por stdin. No acepta secretos en argumentos individuales.

```bash
node scripts/drive-oauth-bootstrap.mjs --config recovery/private/drive-oauth/bootstrap.private.json
```

El comando imprime únicamente la página local. El usuario inicia Google, elige la carpeta y confirma guardar desde tres acciones explícitas. El refresh token se guarda cifrado con DPAPI CurrentUser en Windows. En otros sistemas se admite un archivo privado de modo `0600`. La ruta debe permanecer físicamente dentro de `recovery/private/`, estar ignorada por Git y no contener symlinks. No se sobrescriben credenciales anteriores. El access token de Picker solo viaja a la aplicación local mediante POST autenticado y permanece en memoria del navegador/SDK: no se inserta en HTML, DOM, almacenamiento web, logs ni reportes.

## Prueba de archivo real

Después del consentimiento y de guardar el archivo protegido:

```bash
node scripts/test-drive-owner-archive.mjs --credentials recovery/private/drive-oauth/owner.dpapi.json --execute-real-write
```

Sin `--execute-real-write` es un dry run que no lee credenciales ni llama a Google. Con la opción explícita utiliza las mismas funciones `createArchiveDriveClient` y `archiveOldEventFiles`, pero el bucket y archivo de origen son objetos sintéticos en memoria: no se inicializa Firebase Storage.

La prueba crea un único TXT sintético con nombre y marcador propios de la ejecución. Antes de escribir guarda un intento privado con ID desconocido: si Google crea el archivo pero se pierde la respuesta, el informe señala que puede quedar un artefacto. Comprueba tamaño/MD5 de subida y descarga los bytes para contrastar SHA-256. Solo elimina el archivo recién creado cuando ID, nombre, padre, marcador y hashes coinciden. Una discrepancia conserva el artefacto y bloquea el borrado; sus datos de localización quedan únicamente en `recovery/private/drive-oauth/probe-artifact.private.json`. El resultado público `recovery/drive-owner-validation.json` no contiene IDs privados, identidad del usuario, contenido ni credenciales.

Las pruebas locales cubren el preflight OAuth, la interfaz, DPAPI y las protecciones del archivo de prueba con datos sintéticos. La comprobación de acceso real exige que el propietario conceda el permiso y que la prueba complete la subida, descarga, comprobación de integridad y retirada del TXT. Guardar el archivo protegido configura únicamente este equipo.

## Verificar la configuración propuesta para Functions

La función programada `cleanupOldFiles` mantiene su primera generación y la región `us-central1`. En modo OAuth su declaración de despliegue vincula dos secretos solo a esa función, `MCI_DRIVE_OAUTH_CLIENT_SECRET` y `MCI_DRIVE_OAUTH_REFRESH_TOKEN`. El ID de cliente, el correo esperado, la carpeta, la clave web pública de Firebase y `MCI_DRIVE_AUTH_MODE=oauth` van en el archivo local ignorado `functions/.env.mcimachala-servidor`. Los valores sensibles deben permanecer en Secret Manager. [Configuración segura de Functions de primera generación](https://firebase.google.com/docs/functions/1st-gen/config-env-1st#secret_parameters).

Una comprobación de metadatos distingue la configuración propuesta de la función publicada. Desde una sesión existente de Google Cloud en la máquina que contiene el repositorio:

```powershell
gcloud auth print-access-token --quiet | node scripts/check-drive-runtime.mjs --token-stdin
```

La entrada se transmite por una tubería directamente al proceso que consulta Google. No la imprimas ni la copies al chat. El comprobador valida las declaraciones del backend compilado, lee la identidad de la función actual y el estado de ambas versiones `latest`. Si existen y están habilitadas, consulta el permiso de lectura de la cuenta de ejecución con Policy Troubleshooter. El informe `recovery/production-runtime-validation.json` contiene indicadores sin payloads secretos ni identidades. Si la API de diagnóstico no está disponible o su resultado es ambiguo, conserva el estado bloqueado. [Metadatos de versiones](https://docs.cloud.google.com/secret-manager/docs/view-secret-version), [diagnóstico IAM](https://docs.cloud.google.com/policy-intelligence/docs/reference/policytroubleshooter/rest/v3/iam/troubleshoot).

Cuando el propietario haya otorgado OAuth y la prueba de Drive haya pasado, el aprovisionamiento autorizado debe transferir solo las dos entradas del archivo protegido a sus respectivos secretos. La cuenta de ejecución debe tener acceso a esos secretos concretos. No se necesitan una clave de cuenta de servicio, acceso a todo el proyecto ni una copia desencriptada en disco. Para confirmar que los valores funcionan se sigue usando la prueba de archivo real con la misma concesión del propietario. El diagnóstico de metadatos por sí solo no comprueba el contenido de una versión ni ejecuta la función. [Alcance del rol de acceso a secretos](https://docs.cloud.google.com/secret-manager/docs/access-control).
