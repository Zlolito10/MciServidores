import { r as React } from "../vendor/vendor-react-BwINE3B3.js";
import {
  U as UserIcon,
  a as LockIcon,
  E as EyeOffIcon,
  b as EyeIcon,
  L as LoaderCircleIcon,
} from "../vendor/vendor-ui-CnvYSvQL.js";

export function AccountLayout({ children, compact = false }) {
  return (
    <main className={compact ? "mci-account mci-compact" : "mci-account"}>
      <div className="mci-contours" aria-hidden="true" />
      <header className="mci-brand">
        <span className="mci-mark" role="img" aria-label="MCI" />
        <strong>Servidores</strong>
        <span className="mci-city">Machala</span>
      </header>
      <div className="mci-account-body">{children}</div>
    </main>
  );
}

export function UsernameField({ inputRef, error, ...props }) {
  return (
    <div className="mci-field">
      <label htmlFor="mci-username">Usuario</label>
      <div className="mci-input">
        <UserIcon size={19} aria-hidden="true" />
        <input
          ref={inputRef}
          id="mci-username"
          name="username"
          type="text"
          autoComplete="username"
          spellCheck={false}
          autoCapitalize="none"
          autoCorrect="off"
          placeholder="nombre.apellido"
          required
          aria-invalid={!!error}
          aria-describedby={error ? "mci-username-error" : undefined}
          {...props}
        />
      </div>
      {error && (
        <p id="mci-username-error" role="alert" className="mci-error">
          {error}
        </p>
      )}
    </div>
  );
}

export function PasswordField({
  onHelp,
  helpRef,
  inputRef,
  newAccount = false,
  id = "mci-password",
  label = "Contraseña",
  visibilityLabel = label.toLowerCase(),
  name = "password",
  ...props
}) {
  const [visible, setVisible] = React.useState(false);
  const [capsLock, setCapsLock] = React.useState(false);
  const detectCaps = (event) => setCapsLock(event.getModifierState("CapsLock"));
  return (
    <div className="mci-field">
      <div className="mci-field-heading">
        <label htmlFor={id}>{label}</label>
        {onHelp && (
          <button
            ref={helpRef}
            className="mci-text-link"
            type="button"
            onClick={onHelp}
            disabled={props.readOnly}
          >
            ¿Olvidaste tu contraseña?
          </button>
        )}
      </div>
      <div className="mci-input">
        <LockIcon size={19} aria-hidden="true" />
        <input
          ref={inputRef}
          id={id}
          name={name}
          type={visible ? "text" : "password"}
          autoComplete={newAccount ? "new-password" : "current-password"}
          placeholder={newAccount ? "Mínimo 6 caracteres" : "••••••••"}
          minLength={newAccount ? 6 : undefined}
          autoCapitalize="none"
          spellCheck={false}
          autoCorrect="off"
          required
          onKeyDown={detectCaps}
          onKeyUp={detectCaps}
          onBlur={() => setCapsLock(false)}
          {...props}
        />
        <button
          type="button"
          className="mci-eye"
          aria-controls={id}
          aria-label={(visible ? "Ocultar " : "Mostrar ") + visibilityLabel}
          disabled={props.readOnly}
          onClick={() => setVisible(!visible)}
        >
          {visible ? (
            <EyeOffIcon size={20} aria-hidden="true" />
          ) : (
            <EyeIcon size={20} aria-hidden="true" />
          )}
        </button>
      </div>
      {capsLock && (
        <p className="mci-caps" role="status">
          Bloq Mayús está activado.
        </p>
      )}
    </div>
  );
}

export function SubmitButton({ busy, pending, children, onClick }) {
  return (
    <button
      className="mci-action mci-primary"
      type="submit"
      disabled={busy}
      onClick={onClick}
    >
      {pending || children}
      {pending && (
        <LoaderCircleIcon
          size={19}
          className="mci-loading"
          aria-hidden="true"
        />
      )}
    </button>
  );
}
