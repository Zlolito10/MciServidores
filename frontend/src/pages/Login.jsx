// Rebuilt login UI. The authentication contracts come from the recovered application.
import { loadModule as S } from "../services/module-loader.js";
import {
  r as React,
  u as useNavigate,
  c as useLocation,
  L as Link,
} from "../vendor/vendor-react-BwINE3B3.js";
import {
  L as LoaderCircleIcon,
  A as ArrowRightIcon,
} from "../vendor/vendor-ui-CnvYSvQL.js";
import {
  AccountLayout,
  UsernameField,
  PasswordField,
  SubmitButton,
} from "../components/AccountLayout.jsx";
import { useAuth } from "../auth/AuthProvider.jsx";
import {
  isBffEnabled,
  isStrictBffAuth,
  bffFetch,
  Y,
  isHybridAuthEnabled,
} from "../app/runtime.jsx";
import { authReady, firebaseAuth, googleProvider } from "../firebase/client.js";

function GoogleLogo() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
        fill="#4285F4"
      />
      <path
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        fill="#34A853"
      />
      <path
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
        fill="#FBBC05"
      />
      <path
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
        fill="#EA4335"
      />
    </svg>
  );
}

function AccessHelp({ onBack }) {
  const heading = React.useRef(null);
  React.useEffect(() => {
    heading.current?.focus();
  }, []);
  return (
    <section className="mci-help" aria-labelledby="access-title">
      <button className="mci-text-link" type="button" onClick={onBack}>
        <ArrowRightIcon size={18} aria-hidden="true" /> Volver al inicio de
        sesión
      </button>
      <h1 id="access-title" ref={heading} tabIndex={-1}>
        Recupera tu acceso
      </h1>
      <h2>Si tienes una sesión abierta</h2>
      <p>
        En ese dispositivo, abre <strong>Configuración</strong>, entra en{" "}
        <strong>Seguridad</strong> y elige <strong>Cambiar contraseña</strong>.
      </p>
      <h2>Si ingresas con tu usuario</h2>
      <p>
        Pide ayuda al administrador principal de MCI Machala. Puedes contactar a
        la iglesia por mensaje privado en{" "}
        <a
          href="https://www.facebook.com/MCIMachala/"
          target="_blank"
          rel="noopener noreferrer"
        >
          Facebook
        </a>{" "}
        o{" "}
        <a
          href="https://www.instagram.com/mcimachala/"
          target="_blank"
          rel="noopener noreferrer"
        >
          Instagram
        </a>
        . Nunca compartas tu contraseña ni códigos de verificación.
      </p>
      <h2>Si ingresas con Google</h2>
      <p>
        Sigue los pasos de Google para{" "}
        <a
          href="https://support.google.com/accounts/answer/7682439?hl=es"
          target="_blank"
          rel="noopener noreferrer"
        >
          recuperar tu cuenta
        </a>
        .
      </p>
    </section>
  );
}

const LoginPage = () => {
  const [username, setUsername] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [usernameError, setUsernameError] = React.useState("");
  const [error, setError] = React.useState("");
  const [isSubmitting, setSubmitting] = React.useState(false);
  const [isGoogleSubmitting, setGoogleSubmitting] = React.useState(false);
  const busy = isSubmitting || isGoogleSubmitting;
  const route = useNavigate();
  const location = useLocation();
  const { user, userProfile, refreshUserProfile } = useAuth();
  const [infoMessage, setInfoMessage] = React.useState(
    location.state?.message || "",
  );
  const [helpOpen, setHelpOpen] = React.useState(false);
  const usernameRef = React.useRef(null);
  const passwordRef = React.useRef(null);
  const helpRef = React.useRef(null);
  const googleRef = React.useRef(null);
  const returnFocus = React.useRef(null);
  const navigating = React.useRef(false);
  const navigate = React.useCallback(
    (fallback) => {
      if (navigating.current) return;
      navigating.current = true;
      const from = location.state?.from;
      const internal =
        typeof from?.pathname === "string" &&
        /^\/dashboard(?:\/[\w.-]+)*\/?$/.test(from.pathname) &&
        !from.pathname.split("/").some((part) => part === "." || part === "..");
      route(
        internal
          ? { pathname: from.pathname, search: from.search, hash: from.hash }
          : fallback,
        { replace: true },
      );
    },
    [location.state, route],
  );

  React.useEffect(() => {
    if (!busy && !error && (isBffEnabled() ? userProfile : user))
      navigate("/dashboard");
  }, [user, userProfile, navigate, busy, error]);

  React.useEffect(() => {
    if (!helpOpen && !busy && returnFocus.current) {
      const target = usernameError ? usernameRef : returnFocus.current;
      target.current?.focus();
      returnFocus.current = null;
    }
  }, [helpOpen, busy, error, usernameError]);

  const handlePasswordLogin = async (event) => {
    event.preventDefault();
    if (busy) return;
    setError("");
    setInfoMessage("");
    const normalized = username.trim().toLowerCase();
    if (!normalized || /[\s@]/.test(normalized)) {
      setUsernameError("Usa tu nombre de usuario sin espacios ni @.");
      usernameRef.current?.focus();
      return;
    }
    setUsernameError("");
    setSubmitting(true);
    try {
      if (isBffEnabled() && isStrictBffAuth()) {
        const session = await bffFetch("/api/passwordLogin", {
          method: "POST",
          json: { username: normalized, password },
        });
        Y(typeof session?.csrfToken === "string" ? session.csrfToken : null);
        if (!(await bffFetch("/api/me"))?.ok) {
          setError(
            "No se pudo iniciar la sesión. Permite las cookies del sitio y vuelve a intentarlo.",
          );
          return;
        }
        await refreshUserProfile();
      } else {
        await authReady;
        const { signInWithEmailAndPassword } = await S(async () => {
          const { a9 } = await import("../vendor/vendor-firebase-BjYbfC3F.js");
          return a9;
        }, []);
        const result = await signInWithEmailAndPassword(
          firebaseAuth,
          normalized + "@church.app",
          password,
        );
        if (isBffEnabled() || isHybridAuthEnabled()) {
          try {
            const idToken = await result.user.getIdToken();
            const session = await bffFetch("/api/sessionLogin", {
              method: "POST",
              json: { idToken },
            });
            Y(
              typeof session?.csrfToken === "string" ? session.csrfToken : null,
            );
            await refreshUserProfile();
          } catch {
            // Hybrid Auth can continue with the Firebase session. BFF requires its own session.
            if (isBffEnabled()) {
              setError(
                "No se pudo abrir la sesión. Revisa tu conexión y vuelve a intentarlo.",
              );
              return;
            }
          }
        }
      }
      navigate("/dashboard");
    } catch (failure) {
      const code = failure?.code;
      if (
        [
          "auth/invalid-credential",
          "auth/invalid-email",
          "auth/wrong-password",
          "auth/user-not-found",
        ].includes(code) ||
        failure?.status === 401
      ) {
        setError("Revisa tu usuario y contraseña e inténtalo de nuevo.");
      } else if (code === "auth/too-many-requests" || failure?.status === 429) {
        setError(
          "Demasiados intentos. Espera unos minutos antes de volver a intentar.",
        );
      } else if (code === "auth/network-request-failed") {
        setError("Revisa tu conexión a internet y vuelve a intentarlo.");
      } else {
        setError("No se pudo iniciar sesión. Vuelve a intentarlo.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    if (busy) return;
    setGoogleSubmitting(true);
    setError("");
    setInfoMessage("");
    try {
      if (isBffEnabled() && isStrictBffAuth()) {
        setError("Ingresa con tu usuario y contraseña.");
        return;
      }
      await authReady;
      googleProvider.setCustomParameters({ prompt: "select_account" });
      const { signInWithPopup } = await S(async () => {
        const { a9 } = await import("../vendor/vendor-firebase-BjYbfC3F.js");
        return a9;
      }, []);
      const result = await signInWithPopup(firebaseAuth, googleProvider);
      if (isBffEnabled()) {
        try {
          const idToken = await result.user.getIdToken();
          const session = await bffFetch("/api/sessionLogin", {
            method: "POST",
            json: { idToken },
          });
          Y(typeof session?.csrfToken === "string" ? session.csrfToken : null);
          if (!(await bffFetch("/api/me"))?.ok)
            throw new Error("SESSION_REQUIRED");
          await refreshUserProfile();
        } catch {
          setError(
            "No se pudo crear la sesión (cookie). Permite las cookies del sitio y vuelve a intentarlo.",
          );
          return;
        }
      }
      navigate("/dashboard");
    } catch (failure) {
      switch (failure?.code) {
        case "auth/popup-closed-by-user":
        case "auth/cancelled-popup-request":
          setError("Inicio de sesión cancelado. Inténtalo de nuevo.");
          break;
        case "auth/popup-blocked":
          setError(
            "El navegador bloqueó la ventana de Google. Permite las ventanas emergentes para este sitio.",
          );
          break;
        case "auth/operation-not-supported-in-this-environment":
          setError(
            "Este entorno no soporta popups de Google. Abre MCI en el navegador para iniciar sesión.",
          );
          break;
        default:
          setError(
            "No se pudo conectar con Google. Revisa tu conexión y vuelve a intentarlo.",
          );
      }
    } finally {
      setGoogleSubmitting(false);
    }
  };

  const closeHelp = () => {
    returnFocus.current = helpRef;
    setHelpOpen(false);
  };
  return (
    <AccountLayout compact={helpOpen}>
      {helpOpen ? (
        <div
          onKeyDown={(event) => {
            if (event.key === "Escape") closeHelp();
          }}
        >
          <AccessHelp onBack={closeHelp} />
        </div>
      ) : (
        <>
          <h1 className="sr-only" id="mci-login-title">
            Iniciar sesión
          </h1>
          <form
            method="post"
            aria-labelledby="mci-login-title"
            aria-busy={busy}
            onSubmit={(event) => {
              returnFocus.current = passwordRef;
              return handlePasswordLogin(event);
            }}
          >
            {!(isBffEnabled() && isStrictBffAuth()) && (
              <>
                <button
                  ref={googleRef}
                  type="button"
                  className="mci-action mci-google"
                  disabled={busy}
                  onClick={() => {
                    returnFocus.current = googleRef;
                    setUsernameError("");
                    return handleGoogleLogin();
                  }}
                >
                  {isGoogleSubmitting ? (
                    <LoaderCircleIcon
                      className="mci-loading"
                      size={20}
                      aria-hidden="true"
                    />
                  ) : (
                    <GoogleLogo />
                  )}
                  {isGoogleSubmitting
                    ? "Conectando con Google…"
                    : "Continuar con Google"}
                </button>
                <div className="mci-or" aria-hidden="true">
                  o con tu usuario
                </div>
              </>
            )}
            <UsernameField
              inputRef={usernameRef}
              value={username}
              error={usernameError}
              readOnly={busy}
              onChange={(event) => {
                setUsername(event.target.value);
                setUsernameError("");
                setError("");
              }}
            />
            <PasswordField
              helpRef={helpRef}
              inputRef={passwordRef}
              value={password}
              readOnly={busy}
              onHelp={() => {
                setHelpOpen(true);
                setPassword("");
                setError("");
              }}
              onChange={(event) => {
                setPassword(event.target.value);
                setError("");
              }}
            />
            {infoMessage && (
              <p className="mci-note" role="status">
                {infoMessage}
              </p>
            )}
            {error && (
              <p className="mci-error" role="alert">
                {error}
              </p>
            )}
            <SubmitButton
              busy={busy}
              pending={isSubmitting && "Iniciando sesión…"}
            >
              Iniciar sesión
            </SubmitButton>
          </form>
          <p className="mci-switch">
            ¿No tienes cuenta? <Link to="/register">Regístrate</Link>
          </p>
        </>
      )}
    </AccountLayout>
  );
};
export { LoginPage };
