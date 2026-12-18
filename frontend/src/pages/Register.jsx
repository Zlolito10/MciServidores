// Updated presentation of the reconstructed registration flow.
import { loadModule } from "../services/module-loader.js";
import {
  r as React,
  u as useNavigate,
  L as Link,
} from "../vendor/vendor-react-BwINE3B3.js";
import { U as UserIcon } from "../vendor/vendor-ui-CnvYSvQL.js";
import { A as doc, B as setDoc } from "../vendor/vendor-firebase-BjYbfC3F.js";
import { useAuth } from "../auth/AuthProvider.jsx";
import { authReady, firebaseAuth, firestoreDb } from "../firebase/client.js";
import {
  AccountLayout,
  UsernameField,
  PasswordField,
  SubmitButton,
} from "../components/AccountLayout.jsx";

const RegisterPage = () => {
  const [fullName, setFullName] = React.useState("");
  const [username, setUsername] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState("");
  const [isSubmitting, setSubmitting] = React.useState(false);
  const navigate = useNavigate();
  const { user } = useAuth();
  React.useEffect(() => {
    if (user && !isSubmitting && !error)
      navigate("/dashboard", { replace: true });
  }, [user, navigate, isSubmitting, error]);

  const handleRegister = async (event) => {
    event.preventDefault();
    if (isSubmitting) return;
    const name = fullName.trim();
    const account = username.trim().toLowerCase();
    if (!name) {
      setError("Escribe tu nombre y apellido.");
      event.currentTarget.elements.namedItem("name").focus();
      return;
    }
    if (!account || /[\s@]/.test(account)) {
      setError("Usa tu nombre de usuario sin espacios ni @.");
      event.currentTarget.elements.namedItem("username").focus();
      return;
    }
    setError("");
    setSubmitting(true);
    try {
      await authReady;
      const email = account + "@church.app";
      const { createUserWithEmailAndPassword } = await loadModule(async () => {
        const { a9 } = await import("../vendor/vendor-firebase-BjYbfC3F.js");
        return a9;
      });
      const { user: created } = await createUserWithEmailAndPassword(
        firebaseAuth,
        email,
        password,
      );
      await setDoc(doc(firestoreDb, "users", created.uid), {
        uid: created.uid,
        name,
        email,
        username: account,
        role: "user",
        createdAt: new Date(),
      });
      navigate("/dashboard", { replace: true });
    } catch (failure) {
      const messages = {
        "auth/email-already-in-use": "Este usuario ya está registrado.",
        "auth/weak-password": "La contraseña debe tener al menos 6 caracteres.",
        "auth/invalid-email":
          "Revisa el nombre de usuario. Prueba con nombre.apellido.",
        "auth/too-many-requests": "Demasiados intentos. Intenta más tarde.",
      };
      setError(
        messages[failure?.code] ||
          "No se pudo completar el registro. Vuelve a intentarlo.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AccountLayout compact>
      <h1>Crear cuenta</h1>
      <form method="post" onSubmit={handleRegister} aria-busy={isSubmitting}>
        <div className="mci-field">
          <label htmlFor="mci-full-name">Nombre completo</label>
          <div className="mci-input">
            <UserIcon size={19} aria-hidden="true" />
            <input
              type="text"
              id="mci-full-name"
              name="name"
              autoComplete="name"
              placeholder="Tu nombre y apellido"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              required
              readOnly={isSubmitting}
            />
          </div>
        </div>
        <UsernameField
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          readOnly={isSubmitting}
        />
        <PasswordField
          newAccount
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          readOnly={isSubmitting}
        />
        {error && (
          <p role="alert" className="mci-error">
            {error}
          </p>
        )}
        <SubmitButton
          busy={isSubmitting}
          pending={isSubmitting && "Creando cuenta…"}
        >
          Crear cuenta
        </SubmitButton>
      </form>
      <p className="mci-switch">
        ¿Ya tienes cuenta? <Link to="/login">Inicia sesión</Link>
      </p>
    </AccountLayout>
  );
};
export { RegisterPage };
