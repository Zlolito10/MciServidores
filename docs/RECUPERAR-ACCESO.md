# Recuperación con nombre de usuario

El login usa un alias interno de Firebase Auth que termina en `@church.app`. No se envía correo a esa dirección. El titular pide ayuda por privado y un operador con acceso a Firebase verifica su identidad antes de emitir un código. La app no permite cambiar una contraseña con solo escribir un nombre de usuario.

## Para el titular

1. Pulsa **¿Olvidaste tu contraseña?**, escribe tu usuario y elige **Preparar mensaje**.
2. Revisa el texto. **Copiar mensaje** solo lo copia. Envíalo en privado a un administrador conocido de MCI Machala. Nunca envíes tu contraseña ni un código.
3. Tras confirmar tu identidad, recibe el código por un canal privado. En el login de MCI, pulsa **Ya tengo un código**, comprueba el usuario y pega el código.
4. Escribe y confirma la nueva contraseña. Inicia sesión de nuevo. Si el código caducó o ya se usó, solicita otro al administrador.

Si ya tienes una sesión abierta, puedes probar **Configuración → Seguridad → Cambiar contraseña**. Para el acceso con Google, usa la [recuperación de Google](https://accounts.google.com/signin/recovery).

## Para el operador autorizado

Se requiere Node.js 24.11 o posterior, las dependencias de `functions` instaladas y credenciales predeterminadas de la aplicación (ADC) que permitan consultar el usuario y generar el enlace de restablecimiento de Firebase Auth en `mcimachala-servidor`. El rol de administrador del panel por sí solo no concede esos permisos. El emisor se ejecuta fuera del sitio y no se distribuye en Hosting.

1. Comprueba la identidad en persona o por un canal privado vinculado previamente al titular. Confirma el usuario exacto. No uses como única prueba el perfil que escribió, el conocimiento del nombre ni un teléfono o correo nuevo. Si hay dudas, detén la solicitud.
2. Desde la raíz del proyecto, en una terminal privada compatible con ANSI y sin grabación, ejecuta `node scripts/issue-login-code.mjs`. No pases argumentos ni redirijas la salida.
3. Escribe el nombre de usuario y repítelo para confirmar la verificación. Pulsa Entrar con el campo vacío para cancelar. El emisor comprueba que la cuenta esté habilitada y tenga el proveedor de contraseña.
4. Entrega el código exclusivamente al titular por el medio verificado. No lo incluyas en registros, capturas, tickets ni grupos. Pulsa Entrar para ocultarlo. La pantalla se limpia al cabo de 60 segundos. Firebase controla la validez del código independientemente de ese plazo.

Si el proceso falla, comprueba los permisos de ADC, la cuenta y la terminal. No remitas datos sensibles para pedir asistencia. Si se pierde la conexión al guardar la contraseña, prueba iniciar sesión con la nueva contraseña antes de solicitar otro código.

## Alcance de la revisión

La vista local permite revisar el mensaje y las validaciones. El envío de códigos a Firebase se limita a los dos dominios oficiales del proyecto. No se ha emitido un código real para esta revisión. Las pruebas con datos ficticios se ejecutan con `node --test tests/issue-login-code.test.mjs tests/username-recovery.test.mjs tests/access-help.test.mjs`.

El emisor usa [generatePasswordResetLink de Firebase Admin](https://firebase.google.com/docs/auth/admin/email-action-links#generate_password_reset_email_link). El formulario utiliza [la API de Firebase Auth](https://firebase.google.com/docs/reference/rest/auth#section-verify-password-reset-code) para comprobar primero el código y el alias y después guardar la contraseña. El diseño sigue la [guía de recuperación de OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html).
