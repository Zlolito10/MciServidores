# Firebase App Check

El candidato incluye el proveedor web reCAPTCHA Enterprise. Usa el mismo registro de aplicaciones que Auth, Firestore, Storage y Functions, de modo que esos clientes pueden usar la atestación del SDK. La compilación normal y los emuladores mantienen App Check apagado.

El diagnóstico de solo lectura del proyecto, guardado en `recovery/app-check-cloud-readiness.json`, muestra que falta configurar la clave del proveedor. La validación local demuestra que el SDK entrega un token sintético a la aplicación Firebase existente y que el middleware distingue tokens válidos, ausentes, inválidos y de otra aplicación. La aceptación de un token real se comprueba cuando exista el registro en Firebase y esté disponible un entorno web autorizado para pruebas.

## Preparar y validar

1. Habilita reCAPTCHA Enterprise en el proyecto y registra la aplicación web existente en Firebase App Check con una clave de tipo sitio web basada en puntuación. Autoriza los dominios donde se probará y operará la aplicación. Mantén la exigencia de tokens desactivada en Firebase mientras reúnes métricas.
2. Pasa la clave pública del sitio mediante `MCI_APP_CHECK_SITE_KEY` en el entorno del build. La clave se incorpora al JavaScript distribuido y puede verse en el navegador. Ejecuta `node scripts/build-frontend.mjs --production-services --app-check --out-dir dist-app-check-review` para generar una variante de revisión. El artefacto informa el proveedor y el estado en `mci-release.json`. Los hooks de release siguen sujetos al procedimiento de producción habitual.
3. Prueba el artefacto en un entorno autorizado de revisión con el dominio registrado. Verifica Auth, Firestore, subidas y descargas de Storage, Functions callable y las operaciones HTTP indicadas abajo. Comprueba la petición y las métricas de Firebase, incluyendo el navegador y la PWA instalada. Evita capturar el valor de la cabecera en informes. La inicialización pública utiliza reCAPTCHA Enterprise, sin proveedor de depuración.
4. Para los endpoints HTTP, establece `MCI_APP_CHECK_MODE=monitor` y `MCI_APP_CHECK_WEB_APP_ID` con el identificador de la aplicación registrada en el entorno de Functions. En Cloud Logging, filtra por `mci_app_check`. El registro muestrea las clases de resultado y guarda únicamente el tipo de evento y su resultado. Comprueba en particular que el rewrite de Hosting preserve la cabecera y distingue los clientes anteriores a esta versión.
5. Tras revisar las métricas, cambia de forma gradual el estado de aplicación de App Check en Firebase para cada servicio compatible. Para el middleware HTTP usa `MCI_APP_CHECK_MODE=enforce` después de comprobar que los clientes actualizados pasan la prueba real. Conserva una ventana para que las PWA anteriores obtengan el nuevo build y comprueba cómo volver a `monitor` ante problemas. Los servicios de Firebase se controlan por separado en la consola.

Cuando valides el candidato de producción con App Check, establece `MCI_BUILD_APP_CHECK=1` junto a `MCI_APP_CHECK_SITE_KEY` en la sesión que ejecute `npm run release:verify`. `npm run release:prepare` acepta la misma selección. El informe de verificación se vincula al manifiesto del artefacto generado, por lo que recompilarlo con otra clave o con App Check apagado requiere volver a verificar. Los emuladores mantienen el modo apagado.

## Operaciones HTTP cubiertas

Las solicitudes `POST` de apertura de sesión, envío de notificaciones, registro del dispositivo de notificaciones y reacciones de comentarios envían `X-Firebase-AppCheck` al servidor del mismo origen. El backend valida el token con el SDK Admin y compara el ID de la aplicación. En modo exigido devuelve 401 ante una atestación ausente o inaceptable. Después de verificarla siguen vigentes los controles de autenticación, rol, CSRF y cuota que ya tenga la operación.

Las lecturas y descargas y las rutas de cierre de sesión y retirada del dispositivo quedan fuera del primer alcance HTTP, preservando la posibilidad de cerrar sesión y retirar el dispositivo si falla la atestación. El SDK de Firebase envía sus propios tokens para los servicios que lo soportan. La configuración de esta primera fase no habilita el consumo de tokens de uso limitado.

- [Configurar reCAPTCHA Enterprise para Firebase App Check](https://firebase.google.com/docs/app-check/web/recaptcha-enterprise-provider)
- [Enviar App Check desde el cliente web](https://firebase.google.com/docs/app-check/web/custom-resource)
- [Verificar App Check en un servidor propio](https://firebase.google.com/docs/app-check/custom-resource-backend)
