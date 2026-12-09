type AppCheckMode = "off" | "monitor" | "enforce";
type Outcome = "verified" | "missing" | "invalid" | "wrong_app";

interface Request {
  path: string;
  method: string;
  headers: Record<string, string | string[] | undefined>;
}

interface Response {
  setHeader(name: string, value: string): unknown;
  status(code: number): Response;
  json(body: { error: string }): unknown;
}

interface MiddlewareOptions {
  mode: AppCheckMode;
  webAppId?: string;
  verifyToken(token: string): Promise<{ appId: string }>;
  record?: (outcome: Outcome) => void;
}

export function appCheckMode(value: string | undefined, localDemo: boolean): AppCheckMode {
  if (localDemo || !value || value === "off") return "off";
  if (value === "monitor" || value === "enforce") return value;
  throw new Error("MCI_APP_CHECK_MODE must be off, monitor, or enforce");
}

export function acceptsAppCheck(path: string, method: string): boolean {
  if (method.toUpperCase() !== "POST") return false;
  return /^\/(?:api\/)?(?:passwordLogin|sessionLogin|notify\/(?:user|users|all|week|repertoire|materials)|comments\/react)\/?$/i.test(path)
    || /^\/api\/notifications\/(?:register|token)\/?$/i.test(path);
}

export function appCheckMiddleware({ mode, webAppId, verifyToken, record }: MiddlewareOptions) {
  if (mode !== "off" && (!webAppId || !/^1:[0-9]+:web:[0-9a-f]+$/i.test(webAppId))) {
    throw new Error("MCI_APP_CHECK_WEB_APP_ID must identify the registered Firebase web app");
  }
  return async (req: Request, res: Response, next: () => void) => {
    if (mode === "off" || !acceptsAppCheck(req.path, req.method)) return next();

    const token = req.headers["x-firebase-appcheck"];
    let outcome: Outcome;
    if (!token) {
      outcome = "missing";
    } else if (typeof token !== "string" || token.length > 4096 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) {
      outcome = "invalid";
    } else {
      try {
        const result = await verifyToken(token);
        outcome = result.appId === webAppId ? "verified" : "wrong_app";
      } catch {
        outcome = "invalid";
      }
    }

    record?.(outcome);
    if (mode === "monitor" || outcome === "verified") return next();
    res.setHeader("Cache-Control", "private, no-store");
    return res.status(401).json({ error: "APP_CHECK_REQUIRED" });
  };
}
