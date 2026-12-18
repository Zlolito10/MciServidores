# Dónde editar cada pantalla de MCI Servidores

Abre en tu editor la carpeta que contiene [package.json](../package.json). Hay **16 páginas** en [frontend/src/pages](../frontend/src/pages/). Cada fila de las tablas lleva al archivo editable y te da una frase exacta para localizar la parte que quieres cambiar con `Ctrl + F`.

## Tu primer cambio

1. Abre una terminal en la raíz del proyecto. La primera vez ejecuta `npm run preparar` para instalar las dependencias del sitio y las de Functions. Usa Node.js 24.11 o posterior para las herramientas del proyecto.
2. Ejecuta `npm run editar` y deja la terminal abierta. Entra en [la vista local del login](http://127.0.0.1:5250/login).
3. Abre [Login.jsx](../frontend/src/pages/Login.jsx), busca `Continuar con Google` y cambia únicamente el texto entre comillas por `Entrar con Google`. Conserva las comillas y las llaves.
4. Guarda con `Ctrl + S`. Cuando termine de compilar, actualiza el navegador. Para deshacer la prueba, recupera el texto anterior y guarda de nuevo.

La vista local es de solo lectura. Puedes revisar el acceso, la ayuda y el registro. Las páginas internas requieren sesión y los permisos correspondientes. Guardar y compilar deja la página publicada intacta.

## Acceso y registro

| Quiero modificar | Ruta | Archivo editable | Busca |
| --- | --- | --- | --- |
| Acceso por Google o usuario, mensajes de error y redirección | `/login` | [Login.jsx](../frontend/src/pages/Login.jsx) | `Continuar con Google` |
| Creación de cuenta y validación del nombre | `/register` | [Register.jsx](../frontend/src/pages/Register.jsx) | `Crear cuenta` |
| Pantalla de espera y conversación con el administrador | `/pending-assignment` | [PendingAssignment.jsx](../frontend/src/pages/PendingAssignment.jsx) | `Estamos validando tu cuenta.` |

**La recuperación está dentro de `/login`.** El botón «¿Olvidaste tu contraseña?» se dibuja en [AccountLayout.jsx](../frontend/src/components/AccountLayout.jsx). El mensaje privado, los enlaces de contacto y los pasos para introducir el código se editan en [AccessHelp.jsx](../frontend/src/components/AccessHelp.jsx). La validación con Firebase está en [username-recovery.js](../frontend/src/services/username-recovery.js). Para emitir un código, consulta [Recuperar acceso](RECUPERAR-ACCESO.md).

## Panel y gestión

| Quiero modificar | Ruta | Archivo editable | Busca |
| --- | --- | --- | --- |
| Inicio, próximos servicios, comentarios y marcación de asistencia | `/dashboard` | [Dashboard.jsx](../frontend/src/pages/Dashboard.jsx) | `Próximos Eventos` |
| Historial personal, entradas, salidas y faltas | `/dashboard/my-history` | [ServiceHistory.jsx](../frontend/src/pages/ServiceHistory.jsx) | `Historial de Servicios` |
| Listado, filtros, creación y edición de eventos | `/dashboard/events` | [Events.jsx](../frontend/src/pages/Events.jsx) | `Editar Evento` |
| Asignaciones, repertorio y archivos de un evento | `/dashboard/events/:id` | [EventDetails.jsx](../frontend/src/pages/EventDetails.jsx) | `Biblioteca de Materiales` |
| Ministerios, descripción, imagen y roles del equipo | `/dashboard/areas` | [ServiceAreas.jsx](../frontend/src/pages/ServiceAreas.jsx) | `Nombre del Ministerio` |
| Listado de servidores, filtros y ficha de edición | `/dashboard/volunteers` | [Volunteers.jsx](../frontend/src/pages/Volunteers.jsx) | `Editar Servidor` |
| Solicitudes de incorporación, chat y asignación de ministerios | `/dashboard/requests` | [PendingRequests.jsx](../frontend/src/pages/PendingRequests.jsx) | `Solicitudes Pendientes` |
| Reportes y filtros de asistencia por persona o evento | `/dashboard/attendance` | [Attendance.jsx](../frontend/src/pages/Attendance.jsx) | `Reporte de Asistencias` |
| Asistencia de los martes, justificaciones y feriados | `/dashboard/tuesday-teaching` | [TuesdayTeaching.jsx](../frontend/src/pages/TuesdayTeaching.jsx) | `Fecha del martes` |
| U de la Vida, cursos, secciones, miembros y clases | `/dashboard/udlv` | [Udlv.jsx](../frontend/src/pages/Udlv.jsx) | `U de la Vida` |
| Catálogo de roles y permisos | `/dashboard/roles` | [Roles.jsx](../frontend/src/pages/Roles.jsx) | `Gestión de Roles` |
| Perfil, foto, contraseña y preferencias de notificación | `/dashboard/settings` | [Settings.jsx](../frontend/src/pages/Settings.jsx) | `Personaliza tu cuenta y preferencias` |
| Historial administrativo, actividad y lecturas | `/dashboard/app-history` | [AppHistory.jsx](../frontend/src/pages/AppHistory.jsx) | `Historial de la aplicación` |

En la ruta de detalle, `:id` representa el identificador de un evento. Abre el evento desde el listado para obtener su dirección. El historial administrativo requiere el rol `master_admin` y el modo de API de servidor llamado BFF, que está desactivado en la configuración estándar.

## Si el cambio aparece en varias pantallas

| Elemento compartido | Dónde se edita | Qué comprobar |
| --- | --- | --- |
| Menú, encabezado, logo lateral y cierre de sesión | [DashboardLayout.jsx](../frontend/src/app/DashboardLayout.jsx) | Cambia el texto de `label` para renombrar una opción. Preserva `path` y `permission` si la ruta y los permisos siguen iguales. |
| Enlaces y rutas | [App.jsx](../frontend/src/app/App.jsx) y [ProtectedRoute.jsx](../frontend/src/app/ProtectedRoute.jsx) | La raíz `/` dirige al panel. La protección de rutas envía al login a quien no tiene sesión y a la espera a quien necesita asignación. |
| Logo, campos y botones de acceso | [AccountLayout.jsx](../frontend/src/components/AccountLayout.jsx) y [account.css](../frontend/styles/account.css) | `.mci-mark` define el logo plano, `--mci-blue` el color de los botones y enlaces. Revisa también el registro y la ayuda. |
| Contornos, tipografía e imágenes | [relieve.svg](../frontend/public/images/relieve.svg), [fuentes](../frontend/public/fonts/) y [recursos del login](LOGIN-ASSETS.md) | Para una imagen nueva del proyecto completo, guarda el archivo en `frontend/public/images/` y usa una ruta como `/images/portada.webp`. |
| Tarjetas de eventos | [EventsGrid.jsx](../frontend/src/components/EventsGrid.jsx) y [app.css](../frontend/styles/app.css) | Busca `.mci-event-card` al final del CSS. El panel y la página de eventos comparten las tarjetas. Comprueba el tema oscuro. |
| Ventanas, avisos y listas de selección | [Modal.jsx](../frontend/src/components/Modal.jsx), [AppDialogProvider.jsx](../frontend/src/dialogs/AppDialogProvider.jsx) y [SelectPicker.jsx](../frontend/src/components/SelectPicker.jsx) | Para cambiar un título puntual, busca primero el texto en la página que abre la ventana. |
| Chat de solicitudes | [useOptimizedChat.js](../frontend/src/hooks/useOptimizedChat.js) | Comprueba la vista de quien espera y la de quien revisa la solicitud. |
| Cámara y fotos | [CameraModal.jsx](../frontend/src/components/CameraModal.jsx), [useCamera.js](../frontend/src/hooks/useCamera.js), [OptimizedImage.jsx](../frontend/src/components/OptimizedImage.jsx) y [PrivateImage.jsx](../frontend/src/components/PrivateImage.jsx) | El primer archivo dibuja la cámara. El segundo la abre y libera. Los otros dos controlan la visualización de imágenes. |

**Ejemplo con Eventos.** Si quieres cambiar el título del formulario «Nuevo Evento», empieza por [Events.jsx](../frontend/src/pages/Events.jsx). Si quieres cambiar el aspecto de una tarjeta en todas partes, abre [EventsGrid.jsx](../frontend/src/components/EventsGrid.jsx). Si quieres cambiar solo la sección de materiales al abrir un evento, empieza por [EventDetails.jsx](../frontend/src/pages/EventDetails.jsx).

## Datos, permisos y PWA

- **Sesión y datos compartidos.** [AuthProvider.jsx](../frontend/src/auth/AuthProvider.jsx) mantiene la sesión y el perfil. [GlobalDataProvider.jsx](../frontend/src/data/GlobalDataProvider.jsx) carga los datos compartidos. [client.js](../frontend/src/firebase/client.js) inicia los servicios Firebase.
- **Consultas y asignaciones.** [bounded-event-queries.js](../frontend/src/services/bounded-event-queries.js) limita las consultas de eventos. [assignment-client.js](../frontend/src/services/assignment-client.js) y [assignment-privacy.js](../frontend/src/services/assignment-privacy.js) gestionan el acceso a las asignaciones.
- **Permisos.** La visibilidad del menú y la autorización de datos se gestionan por separado. Para cambios de acceso, revisa las [reglas de Firestore](../firestore.rules), las [reglas de Storage](../storage.rules) y el [backend](../functions/src/index.ts). Las reglas locales tienen cambios respecto a las publicadas.
- **Notificaciones.** [useNotifications.js](../frontend/src/hooks/useNotifications.js) controla las preferencias y permisos del navegador. [notification-client.js](../frontend/src/services/notification-client.js) realiza solicitudes. [firebase-messaging-logic.js](../frontend/public/firebase-messaging-logic.js) recibe avisos en segundo plano y maneja los clics.
- **Arranque y actualización.** [index.html](../frontend/index.html) contiene la pantalla «Aplicando actualización». [main.jsx](../frontend/src/main.jsx) comprueba versiones y arranca la aplicación. [firebase-messaging-sw.js](../frontend/public/firebase-messaging-sw.js) controla la caché de la PWA. [build-service-worker.mjs](../scripts/build-service-worker.mjs) prepara sus archivos al compilar el proyecto completo.

## Qué archivos conservar

El frontend se reconstruyó a partir de los archivos publicados. Algunos nombres de variables siguen abreviados porque faltan los JSX y TSX originales. Consulta [cómo se reconstruyó](../frontend/RECONSTRUCTION.md).

- Edita `frontend/src/`, `frontend/styles/` y `frontend/public/`. Mantén intactos `recovered/hosting/` y `recovered/readable-assets/` para conservar las copias verificables. Las carpetas `dist*` se vuelven a generar al compilar.
- Para cambiar un estilo de una sola página, usa una clase exclusiva en su JSX y define la regla en [app.css](../frontend/styles/app.css). La hoja recuperada ya contiene clases compiladas. El proceso actual no genera automáticamente clases nuevas de Tailwind.
- El [paquete aislado del login](LOGIN-PWA.md) incluye solo las vistas de acceso y los recursos admitidos por su compilador. Una modificación de Eventos, Ministerios o el panel se revisa en la compilación completa. El comando de edición local y las pruebas no publican en Firebase.
