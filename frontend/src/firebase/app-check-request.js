const headerName = "X-Firebase-AppCheck";

export function acceptsAppCheck(pathname, method) {
  if (method.toUpperCase() !== "POST") return false;
  return /^\/(?:api\/)?(?:passwordLogin|sessionLogin|notify\/(?:user|users|all|week|repertoire|materials)|comments\/react)\/?$/i.test(pathname)
    || /^\/api\/notifications\/(?:register|token)\/?$/i.test(pathname);
}

function sameOriginPath(target, origin) {
  try {
    const url = new URL(target, origin);
    if (url.origin === origin && !url.username && !url.password) return url.pathname;
  } catch {}
  return "";
}

export async function addAppCheckHeader(headers, { url, method, origin, getToken, signal }) {
  headers.delete(headerName);
  if (!getToken || !acceptsAppCheck(sameOriginPath(url, origin), method) || signal?.aborted) return false;
  const token = await tokenWithDeadline(getToken, signal);
  if (token && !signal?.aborted) {
    headers.set(headerName, token);
    return true;
  }
  return false;
}

// The Firebase SDK shares token acquisition and cache across callers. An
// unavailable provider must not hold a monitor-mode request indefinitely.
async function tokenWithDeadline(getToken, signal) {
  let timer;
  let cancel;
  try {
    return await Promise.race([
      Promise.resolve().then(getToken).then(result =>
        typeof result?.token === "string" && /^[\w.-]{1,4096}$/.test(result.token) ? result.token : null
      ).catch(() => null),
      new Promise(resolve => {
        cancel = () => resolve(null);
        signal?.addEventListener("abort", cancel, { once: true });
        timer = setTimeout(cancel, 4500);
      }),
    ]);
  } finally {
    clearTimeout(timer);
    if (cancel) signal?.removeEventListener("abort", cancel);
  }
}
