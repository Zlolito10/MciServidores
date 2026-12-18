// The recovered Auth bundle omits the password reset helpers. Use Firebase's
// resetPassword API for both steps, without signing in or changing persistence.
export function recoveryUsername(value) {
  const name = typeof value === "string" ? value.trim().toLowerCase() : "";
  return name.length <= 128 && !/[\s@\p{Cc}\p{Cf}]/u.test(name) ? name : "";
}

export function recoveryRequest(name) {
  return (
    "Hola, necesito recuperar mi cuenta de MCI Servidores. Mi usuario es " +
    name +
    ". ¿Cómo puedo confirmar mi identidad para recibir un código?"
  );
}

function failure(code) {
  return Object.assign(new Error(code), { code });
}

export function passwordIssue(password, repeat) {
  if (password.length < 6 || password.length > 128)
    return "Usa entre 6 y 128 caracteres.";
  if (password !== repeat) return "Las contraseñas no coinciden.";
  return "";
}

export async function verifyRecovery({
  username,
  code,
  config,
  getToken,
  origin,
  request = fetch,
}) {
  const name = recoveryUsername(username);
  const oobCode = code.trim();
  if (!name || !/^[A-Za-z0-9_-]{20,256}$/.test(oobCode))
    throw failure("invalid");
  const project = "mcimachala-servidor";
  if (
    config?.projectId !== project ||
    !config.apiKey ||
    ![
      "https://" + project + ".web.app",
      "https://" + project + ".firebaseapp.com",
    ].includes(origin)
  ) {
    throw failure("preview");
  }
  const url =
    "https://identitytoolkit.googleapis.com/v1/accounts:resetPassword?key=" +
    encodeURIComponent(config.apiKey);

  async function reset(body) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const headers = { "Content-Type": "application/json" };
      if (getToken) {
        const proof = await Promise.race([
          getToken(),
          new Promise((_, reject) => {
            controller.signal.addEventListener(
              "abort",
              () => reject(failure("unavailable")),
              { once: true },
            );
          }),
        ]);
        if (!proof?.token) throw failure("unavailable");
        headers["X-Firebase-AppCheck"] = proof.token;
      }
      if (controller.signal.aborted) throw failure("unavailable");
      const response = await request(url, {
        method: "POST",
        credentials: "omit",
        cache: "no-store",
        redirect: "error",
        referrerPolicy: "strict-origin",
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      const data = await response.json();
      if (!response.ok) {
        const reason = data?.error?.message?.split(" ")[0];
        if (response.status === 429 || reason === "TOO_MANY_ATTEMPTS_TRY_LATER")
          throw failure("limit");
        if (
          reason === "WEAK_PASSWORD" ||
          reason === "PASSWORD_DOES_NOT_MEET_REQUIREMENTS"
        )
          throw failure("weak");
        if (
          [
            "INVALID_OOB_CODE",
            "EXPIRED_OOB_CODE",
            "USER_DISABLED",
            "EMAIL_NOT_FOUND",
          ].includes(reason)
        )
          throw failure("invalid");
        throw failure("unavailable");
      }
      if (
        data?.requestType !== "PASSWORD_RESET" ||
        data.email?.toLowerCase() !== name + "@church.app"
      )
        throw failure("invalid");
    } catch (error) {
      if (["invalid", "limit", "weak"].includes(error?.code))
        throw failure(error.code);
      throw failure("unavailable");
    } finally {
      clearTimeout(timeout);
    }
  }

  await reset({ oobCode });
  let used = false;
  return async (password, repeat) => {
    if (used) throw failure("invalid");
    if (passwordIssue(password, repeat)) throw failure("weak");
    used = true;
    try {
      await reset({ oobCode, newPassword: password });
    } catch (error) {
      used = error.code === "invalid";
      throw error;
    }
  };
}
