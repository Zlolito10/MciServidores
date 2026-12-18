# Acceso Relieve y actualización de la PWA

## Qué se comprobó

La publicación de referencia en `mcimachala-servidor` es `1756839bc79b6921`, versión visible 5.1.18. Se compararon los 47 archivos públicos por SHA-256 y las 49 entradas de Hosting, incluidas dos rutas reservadas de Firebase. Coinciden la configuración de Hosting y los cinco índices compuestos de Firestore. Las 30 funciones activas coinciden con el inventario por nombre, región, generación y runtime. Esta comparación no certifica el contenido de cada función.

Las reglas locales de Firestore y Storage difieren de las activas. El paquete de acceso no contiene reglas, funciones, índices, migraciones, usuarios ni datos privados. El proyecto completo conserva sus comprobaciones independientes en [PRODUCTION-RELEASE.md](PRODUCTION-RELEASE.md).

## Cómo se prepara

Desde la raíz con Node 24.11 o posterior y las dependencias instaladas, ejecuta los siguientes comandos.

```sh
node scripts/build-login-release.mjs
node scripts/build-login-release.mjs --check-login
node scripts/build-login-release.mjs --check-rollback
node --test tests/login-module.test.mjs tests/login-worker.test.mjs tests/login-release.test.mjs
```

Se generan dos paquetes completos de Hosting, cada uno con su configuración exclusiva. El verificador vuelve a construir cada paquete en una carpeta temporal y comprueba todos los archivos, las rutas, las cabeceras y sus contenidos. Se mantienen intactos `firebase.json`, `firebase.production.json` y el proceso de publicación del proyecto completo.

| Paquete | Carpeta | Configuración | Contenido |
| --- | --- | --- | --- |
| 5.1.19 | `dist-login` | `firebase.login.json` | Acceso, registro, recuperación y actualización de la PWA |
| 5.1.20 | `dist-rollback` | `firebase.rollback.json` | HTML y aplicación originales con worker de recuperación |

La reconstrucción editable procede de JavaScript publicado. Los JSX originales no están disponibles. El compilador de esta entrega acota la sustitución a las dos vistas de acceso del módulo original e incluye sus componentes auxiliares. Usa las instancias de React, Auth, Firestore y el enrutador de la aplicación publicada. La versión del módulo y sus dependencias están fijadas por hash. Una publicación distinta exige volver a comparar antes de reutilizar esta adaptación.

Los archivos originales se mantienen en sus URL para las pestañas abiertas. El grafo con el login nuevo usa un directorio identificado por contenido para evitar mezclar módulos entre versiones. Los demás módulos conservan el código original, con las referencias de precarga dirigidas a la misma versión. Se mantienen el manifiesto, los iconos, la ruta de arranque, el alcance de la PWA y las rutas de la API. El worker nuevo incluye la lógica de notificaciones reconstruida porque la publicación anterior devuelve HTML en esa URL. No cambia destinatarios ni genera avisos de prueba.

## Comprobación en el navegador

`node scripts/preview-login-pwa.mjs` abre un servidor exclusivamente en la interfaz local. Entra en [el login](http://127.0.0.1:5241/login) y después en [la comprobación de versión](http://127.0.0.1:5241/__/revision). La página de diagnóstico solo existe en el servidor local. Permite consultar la versión del worker, solicitar una actualización y comprobar cuántos archivos guardó.

Para alternar en el mismo origen local, el archivo opcional `recovery/private/login-audit/preview.txt` admite `login` o `rollback`. Si falta, se usa `login`. La vista bloquea escrituras y conexiones externas del navegador. Solo permite comprobaciones anónimas de lectura de Firebase por el servidor. No introducir contraseñas ni códigos reales aquí.

En la prueba local, el cambio al acceso nuevo activó el worker 5.1.19 con 15 archivos. La reversión activó 5.1.20 con 12 archivos y mostró el login anterior. Al volver a servir 5.1.19 y recargar, se activó el worker nuevo sin desinstalar la PWA. La prueba no representa todos los teléfonos ni una instalación histórica con el worker de producción.

## Antes de cualquier publicación

1. Actualizar la evidencia de Hosting con una cuenta autorizada. El siguiente ejemplo usa la sesión local de la CLI y guarda metadatos privados en un directorio ignorado por Git. Si `firebase-tools` no está en las dependencias locales, indicar su carpeta con `--firebase-tools`.

   ```sh
   node scripts/recover-firebase.mjs --account EMAIL --project mcimachala-servidor --only hosting --out recovery/private/login-audit
   node scripts/build-login-release.mjs --compare-live
   ```

2. Comprobar que la versión activa y la configuración siguen coincidiendo. Ante cualquier diferencia, detener la publicación y revisar el cambio. El control previo de Hosting vuelve a comparar los archivos públicos cuando la CLI proporciona el proyecto.
3. Revisar el acceso con una cuenta de prueba autorizada y comprobar que el operador dispone de ADC y los permisos para [emitir un código](RECUPERAR-ACCESO.md). Las pruebas automáticas usan datos ficticios. La sesión de la CLI de Firebase por sí sola no acredita que ADC esté configurado.
4. Una vez autorizado, limitar la entrega a Hosting, el proyecto `mcimachala-servidor` y el archivo `firebase.login.json`. Tras publicar, comprobar el login, la carga de la PWA instalada y las rutas de la API, sin modificar la base de datos.
5. Para revertir, verificar que la publicación que se va a retirar sigue siendo la de Relieve y usar el paquete 5.1.20 validado. La versión anterior sin corrección del worker tiene una dependencia ausente. Mantener ambos juegos de archivos permite terminar de cargar pestañas que ya estaban abiertas.

Firebase también permite [restaurar una publicación anterior de Hosting](https://firebase.google.com/docs/hosting/manage-hosting-resources#rollback). El navegador controla cuándo detecta un worker nuevo. La instalación y el control de las páginas son etapas distintas del [ciclo de vida del service worker](https://web.dev/articles/service-worker-lifecycle).
