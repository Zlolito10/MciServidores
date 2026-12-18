import { r as React } from "../vendor/vendor-react-BwINE3B3.js";
import {
  A as ArrowRightIcon,
  a as LockIcon,
} from "../vendor/vendor-ui-CnvYSvQL.js";
import { firebaseConfig, getWebAppCheckToken } from "../firebase/client.js";
import {
  recoveryRequest,
  recoveryUsername,
  passwordIssue,
  verifyRecovery,
} from "../services/username-recovery.js";
import {
  UsernameField,
  PasswordField,
  SubmitButton,
} from "./AccountLayout.jsx";

const errors = {
  invalid:
    "El usuario y el código no coinciden o el código caducó. Revisa los datos o pide otro código.",
  preview:
    "Esta vista previa no cambia contraseñas. Usa el código únicamente en la web de MCI.",
  weak: "Elige una contraseña más segura e inténtalo de nuevo.",
  limit:
    "Demasiados intentos. Espera unos minutos antes de intentarlo otra vez.",
  unavailable:
    "No se pudo completar la solicitud. Revisa tu conexión y vuelve a intentarlo.",
};

function PrivateRequest({ username }) {
  const message = recoveryRequest(username);
  const text = React.useRef(null);
  const [notice, setNotice] = React.useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      setNotice("Mensaje copiado. Pégalo en un chat privado con MCI.");
    } catch {
      text.current?.select();
      setNotice("Copia el texto seleccionado y envíalo por mensaje privado.");
    }
  }
  return (
    <>
      <p className="mci-instructions">
        Envía este mensaje en privado a un administrador de MCI Machala.
        Recibirás un código cuando confirme tu identidad.
      </p>
      <textarea
        ref={text}
        aria-label="Mensaje para el administrador"
        readOnly
        value={message}
      />
      <button className="mci-action mci-primary" type="button" onClick={copy}>
        Copiar mensaje
      </button>
      {notice && (
        <p className="mci-note" role="status">
          {notice}
        </p>
      )}
      <p className="mci-contacts">
        Contacta a MCI por{" "}
        <a
          href="https://www.facebook.com/MCIMachala/"
          target="_blank"
          rel="noopener noreferrer"
        >
          Facebook
        </a>
        {" o "}
        <a
          href="https://www.instagram.com/mcimachala/"
          target="_blank"
          rel="noopener noreferrer"
        >
          Instagram
        </a>
        .
      </p>
    </>
  );
}

export function AccessHelp({ initialUsername, onBack, onSuccess }) {
  const [step, setStep] = React.useState("request");
  const [username, setUsername] = React.useState(initialUsername);
  const [code, setCode] = React.useState("");
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [invalidName, setInvalidName] = React.useState(false);
  const heading = React.useRef(null);
  const userInput = React.useRef(null);
  const codeInput = React.useRef(null);
  const reset = React.useRef(null);
  const working = React.useRef(false);
  const name = recoveryUsername(username);
  const title = {
    request: "Recupera tu contraseña",
    message: "Pide tu código",
    code: "Verifica tu código",
    password: "Crea una contraseña",
  }[step];

  React.useEffect(() => {
    heading.current?.focus();
  }, [step]);

  function changeStep(next) {
    if (next !== "password") reset.current = null;
    setError("");
    setInvalidName(false);
    setCode("");
    setStep(next);
  }

  async function submit(event) {
    event.preventDefault();
    // Preparing a message and checking a code are in-page actions. Handle
    // activation even in the read-only preview where native submits are blocked.
    const form = event.currentTarget.form ?? event.currentTarget;
    if (working.current || !form.reportValidity()) return;
    setError("");
    if (!name) {
      setInvalidName(true);
      userInput.current?.focus();
      return;
    }
    if (step === "request") {
      setUsername(name);
      changeStep("message");
      return;
    }
    working.current = true;
    setBusy(true);
    try {
      if (step === "code") {
        reset.current = await verifyRecovery({
          username: name,
          code,
          config: firebaseConfig,
          getToken: getWebAppCheckToken,
          origin: window.location.origin,
        });
        changeStep("password");
      } else if (step === "password") {
        const password = form.elements.namedItem("newPassword").value;
        const repeat = form.elements.namedItem("repeatPassword").value;
        const issue = passwordIssue(password, repeat);
        if (issue) {
          setError(issue);
          form.elements.namedItem("repeatPassword").focus();
          return;
        }
        await reset.current(password, repeat);
        reset.current = null;
        form.reset();
        onSuccess(name);
      }
    } catch (failure) {
      if (failure?.code === "invalid") {
        changeStep("code");
        if (step === "code") codeInput.current?.focus();
      }
      setError(errors[failure?.code] || errors.unavailable);
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  return (
    <section
      className="mci-help"
      aria-labelledby="access-title"
      onKeyDown={(event) => {
        if (event.key === "Escape" && !busy) onBack();
      }}
    >
      <button
        className="mci-text-link"
        type="button"
        onClick={onBack}
        disabled={busy}
      >
        <ArrowRightIcon size={18} aria-hidden="true" /> Volver al inicio de
        sesión
      </button>
      <h1 id="access-title" tabIndex={-1} ref={heading}>
        {title}
      </h1>
      {step === "message" ? (
        <PrivateRequest username={name} />
      ) : (
        <form
          method="post"
          key={step}
          onSubmit={submit}
          aria-labelledby="access-title"
          aria-busy={busy}
        >
          <p className="mci-instructions">
            {step === "request" &&
              "Escribe tu usuario para preparar una solicitud de código al administrador de MCI."}
            {step === "code" &&
              "Pega el código de un solo uso que te entregó el administrador. No lo compartas."}
            {step === "password" && (
              <>
                Elige una contraseña nueva para <strong>{name}</strong>.
              </>
            )}
          </p>
          {step === "password" ? (
            <>
              <input
                type="hidden"
                name="username"
                autoComplete="username"
                value={name}
              />
              <PasswordField
                newAccount
                name="newPassword"
                label="Nueva contraseña"
                maxLength={128}
                readOnly={busy}
                onChange={() => setError("")}
              />
              <PasswordField
                newAccount
                id="mci-repeat"
                name="repeatPassword"
                label="Confirmar contraseña"
                visibilityLabel="confirmación de contraseña"
                maxLength={128}
                readOnly={busy}
                onChange={() => setError("")}
              />
            </>
          ) : (
            <UsernameField
              value={username}
              inputRef={userInput}
              maxLength={128}
              readOnly={busy}
              error={
                invalidName ? "Usa tu nombre de usuario sin espacios ni @." : ""
              }
              onChange={(event) => {
                setUsername(event.target.value);
                setInvalidName(false);
                setError("");
              }}
            />
          )}
          {step === "code" && (
            <div className="mci-field">
              <label htmlFor="mci-code">Código de recuperación</label>
              <div className="mci-input">
                <LockIcon size={19} aria-hidden="true" />
                <input
                  id="mci-code"
                  ref={codeInput}
                  type="password"
                  autoComplete="one-time-code"
                  placeholder="Pega aquí tu código"
                  spellCheck={false}
                  autoCapitalize="none"
                  autoCorrect="off"
                  value={code}
                  maxLength={300}
                  required
                  readOnly={busy}
                  onChange={(event) => {
                    setCode(event.target.value);
                    setError("");
                  }}
                />
              </div>
            </div>
          )}
          {error && (
            <p className="mci-error" role="alert">
              {error}
            </p>
          )}
          <SubmitButton
            busy={busy}
            onClick={step === "password" ? undefined : submit}
            pending={busy && (step === "code" ? "Verificando…" : "Guardando…")}
          >
            {step === "request"
              ? "Preparar mensaje"
              : step === "code"
                ? "Verificar código"
                : "Guardar contraseña"}
          </SubmitButton>
        </form>
      )}
      {step !== "password" && (
        <button
          className="mci-text-link mci-help-switch"
          type="button"
          disabled={busy}
          onClick={() => changeStep(step === "code" ? "request" : "code")}
        >
          {step === "code" ? "Necesito un código" : "Ya tengo un código"}
        </button>
      )}
      {step === "message" && (
        <button
          type="button"
          className="mci-text-link"
          onClick={() => changeStep("request")}
        >
          Corregir usuario
        </button>
      )}
      {step === "request" && (
        <details>
          <summary>Otras formas de recuperar el acceso</summary>
          <p>
            Si tienes una sesión abierta, entra en{" "}
            <strong>Configuración → Seguridad → Cambiar contraseña</strong> en
            ese dispositivo.
          </p>
          <p>
            Si usas Google,{" "}
            <a
              href="https://support.google.com/accounts/answer/7682439?hl=es"
              target="_blank"
              rel="noopener noreferrer"
            >
              recupera tu cuenta de Google
            </a>
            .
          </p>
        </details>
      )}
    </section>
  );
}
