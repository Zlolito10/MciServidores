# Editar MCI Servidores por partes

Abre [MciServidores.code-workspace](MciServidores.code-workspace) en Visual Studio Code o abre esta carpeta en tu editor. El espacio de trabajo oculta las carpetas generadas y evita que las copias históricas aparezcan al buscar texto. Puedes leerlas en el explorador de archivos.

## Elige qué quieres cambiar

| Quiero cambiar… | Empieza por aquí |
| --- | --- |
| Una pantalla, un texto o un botón | [Mapa de las 16 pantallas, con rutas y frases para buscar](docs/MAPA-PANTALLAS.md) |
| El acceso y la recuperación por usuario | [Login.jsx](frontend/src/pages/Login.jsx), [formulario compartido](frontend/src/components/AccountLayout.jsx), [estilos](frontend/styles/account.css) y [flujo de recuperación](docs/RECUPERAR-ACCESO.md) |
| Los eventos | [Events.jsx](frontend/src/pages/Events.jsx) y [tarjetas](frontend/src/components/EventsGrid.jsx) |
| Menús, rutas y protecciones | [Aplicación](frontend/src/app/), [sesión](frontend/src/auth/) y [componentes](frontend/src/components/) |
| Imágenes, tipografías y colores | [Recursos propios](frontend/public/), [estilos](frontend/styles/) y [archivos del acceso](docs/LOGIN-ASSETS.md) |
| Consultas, permisos y lógica del servidor | [Mapa de las 30 funciones, rutas, permisos y pruebas](docs/MAPA-BACKEND.md) |
| Acceso a documentos y archivos | [Reglas de Firestore](firestore.rules), [índices](firestore.indexes.json) y [reglas de Storage](storage.rules) |
| Actualización de la PWA | [Construcción del service worker](scripts/build-service-worker.mjs), [mensajería](frontend/public/firebase-messaging-sw.js) y [actualización aislada del acceso](docs/LOGIN-PWA.md) |

## Ver los cambios sin publicar

1. Si recibiste un ZIP, extráelo completo. En la carpeta que contiene este documento abre una terminal. Necesitas Git y Node.js 24.11 o posterior con npm. Para las pruebas completas también necesitas Python 3.
2. En una copia recién extraída ejecuta `npm run preparar`. Instala las dependencias de ambas partes según sus archivos de bloqueo. Si falta la carpeta `.git`, crea un repositorio local sin remoto para que funcionen los controles de archivos privados. La descarga de paquetes requiere conexión. Functions especifica Node 22 en Firebase y npm puede avisar de esa diferencia al instalar con Node 24.
3. Ejecuta `npm run editar`. Abre [el login local](http://127.0.0.1:5250/login) y deja la terminal abierta. Prueba a cambiar el texto «Continuar con Google» en [Login.jsx](frontend/src/pages/Login.jsx). Guarda, espera el mensaje de compilación y actualiza la página. Para salir pulsa `Ctrl+C`.
4. Para compilar también el backend y comprobar el conjunto ejecuta `npm run probar`. Ejecuta la validación del paquete, las pruebas de Node y las de Python. Si solo cambiaste el servidor, `npm run build:backend` comprueba TypeScript.

En VS Code también puedes abrir **Terminal → Ejecutar tarea** y elegir una de las tres tareas MCI.

La vista de edición compila todo el frontend y vigila los cambios en `frontend/`. Usa el modo de revisión de solo lectura, sin emuladores. Permite revisar el acceso y el registro. Bloquea las escrituras, el inicio con Google y los service workers. Solo permite las consultas anónimas de estado previstas por el servidor de revisión. Las secciones privadas requieren sesión y permisos reales para una prueba funcional.

## Qué se conserva

El frontend [se reconstruyó en JSX](frontend/RECONSTRUCTION.md) a partir de lo publicado. Los JSX/TSX originales no estaban disponibles. [Functions](functions/src/) contiene el backend TypeScript recuperado y sus cambios posteriores. Las copias históricas en [recovered/](recovered/) sirven para la verificación y la compilación. Consérvalas intactas. Edita las fuentes y vuelve a compilar, ya que el proceso reemplaza `dist-*/` y `functions/lib/`.

El proyecto incluye código, recursos, configuración y pruebas. Las credenciales privadas, los datos de usuarios y los permisos de las cuentas externas quedan fuera. [La plantilla del backend](functions/.env.example) describe la configuración local. Guarda cualquier valor privado fuera de Git.

Estos comandos trabajan en tu equipo. Publicar en Firebase es un paso independiente. El [README técnico](README.md) detalla las comprobaciones pendientes y la diferencia entre el paquete completo y la actualización exclusiva del login.
