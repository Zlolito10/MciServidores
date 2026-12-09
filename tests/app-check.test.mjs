import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { build } from "esbuild";
import { addAppCheckHeader, acceptsAppCheck } from "../frontend/src/firebase/app-check-request.js";
import { frontendEnvironment, parseFrontendBuildArgs } from "../scripts/lib/frontend-build.mjs";

const require = createRequire(import.meta.url);
const { appCheckMiddleware, appCheckMode, acceptsAppCheck: serverAccepts } = require("../functions/lib/app-check.js");
const origin = "https://example.test";
const appId = "1:123:web:abc";
const sampleToken = "test.header.signature";

test("App Check requires explicit production build selection and a public site key", () => {
  const key = "6" + "a".repeat(39);
  const env = { MCI_APP_CHECK_SITE_KEY: key };
  assert.equal(frontendEnvironment(parseFrontendBuildArgs([]), env).appCheckSiteKey, undefined);
  assert.equal(frontendEnvironment(parseFrontendBuildArgs(["--production-services"]), env).appCheckSiteKey, undefined);
  assert.throws(() => parseFrontendBuildArgs(["--app-check"]), /requires --production-services/);
  const enabled = parseFrontendBuildArgs(["--production-services", "--app-check"]);
  assert.equal(frontendEnvironment(enabled, env).appCheckSiteKey, key);
  assert.equal(frontendEnvironment(parseFrontendBuildArgs(["--production-services"]), { ...env, MCI_BUILD_APP_CHECK: "1" }).appCheckSiteKey, key);
  assert.equal(frontendEnvironment(parseFrontendBuildArgs([]), { ...env, MCI_BUILD_APP_CHECK: "1" }).appCheckSiteKey, undefined);
  assert.throws(() => frontendEnvironment(enabled, {}), /MCI_APP_CHECK_SITE_KEY/);
  assert.throws(() => frontendEnvironment(enabled, { ...env, MCI_BUILD_APP_CHECK: "true" }), /MCI_BUILD_APP_CHECK/);
});

test("the official SDK provides App Check tokens to the existing Firebase registry", async () => {
  const cwd = fileURLToPath(new URL("../", import.meta.url));
  const { outputFiles } = await build({
    absWorkingDir: cwd,
    stdin: {
      resolveDir: cwd,
      contents: `
        import { initializeAppCheck, CustomProvider } from "@firebase/app-check";
        import { j as initializeApp } from "./frontend/src/vendor/vendor-firebase-BjYbfC3F.js";
        const app = initializeApp({ apiKey: "local", appId: "1:1:web:1", projectId: "demo-mci" });
        initializeAppCheck(app, {
          provider: new CustomProvider({
            getToken: async () => ({ token: "e30.e30.synthetic-signature", expireTimeMillis: Date.now() + 60000 }),
          }),
          isTokenAutoRefreshEnabled: false,
        });
        export async function fromRecoveredClient() {
          const result = await app.container.getProvider("app-check-internal").getImmediate().getToken();
          return { token: result.token, error: result.error?.message };
        }
      `,
    },
    bundle: true,
    format: "esm",
    platform: "node",
    logLevel: "silent",
    write: false,
    alias: { "@firebase/app": "./frontend/src/firebase/app-check-registry.js" },
  });
  const fixture = await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"));
  assert.deepEqual(await fixture.fromRecoveredClient(), { token: "e30.e30.synthetic-signature", error: undefined });
});

test("HTTP attestation is attached only to applicable same-origin mutations", async () => {
  for (const [url, method, expected] of [
    ["/api/sessionLogin", "POST", true],
    ["/passwordLogin?next=%2F", "POST", true],
    ["/comments/react", "POST", true],
    ["/api/notify/repertoire", "POST", true],
    ["/api/notifications/register", "POST", true],
    ["/api/notifications/unregister", "POST", false],
    ["/api/sessionLogout", "POST", false],
    ["/api/download", "GET", false],
    ["/api/notify/user", "OPTIONS", false],
    ["//other.test/api/notify/user", "POST", false],
    ["https://example.test.other.test/api/notify/user", "POST", false],
  ]) {
    if (url.startsWith("/") && !url.startsWith("//")) {
      assert.equal(acceptsAppCheck(new URL(url, origin).pathname, method), serverAccepts(new URL(url, origin).pathname, method));
    }
    const headers = new Headers({ "X-Firebase-AppCheck": "untrusted", Authorization: "Bearer example" });
    const attached = await addAppCheckHeader(headers, { url, method, origin, getToken: async () => ({ token: sampleToken }) });
    assert.equal(attached, expected);
    assert.equal(headers.get("X-Firebase-AppCheck"), expected ? sampleToken : null);
    assert.equal(headers.get("Authorization"), "Bearer example");
  }
});

test("failed and cancelled SDK acquisition never attaches an attestation", async () => {
  const headers = new Headers();
  const signal = new AbortController();
  const options = { url: "/api/sessionLogin", method: "POST", origin, signal: signal.signal };
  assert.equal(await addAppCheckHeader(headers, {
    ...options,
    getToken: async () => { throw Error("provider unavailable"); },
  }), false);
  const pending = addAppCheckHeader(headers, { ...options, getToken: () => new Promise(() => {}) });
  signal.abort();
  assert.equal(await pending, false);
  assert.equal(headers.has("X-Firebase-AppCheck"), false);
});

test("HTTP enforcement is opt-in and monitor never blocks a request", async () => {
  assert.equal(appCheckMode(undefined, false), "off");
  assert.equal(appCheckMode("enforce", true), "off");
  assert.throws(() => appCheckMode("typo", false), /MCI_APP_CHECK_MODE/);
  assert.throws(() => appCheckMiddleware({ mode: "enforce" }), /MCI_APP_CHECK_WEB_APP_ID/);

  for (const [mode, header, verification, outcome, expectedStatus] of [
    ["off", sampleToken, "deny", undefined, 200],
    ["monitor", undefined, "deny", "missing", 200],
    ["monitor", sampleToken, "deny", "invalid", 200],
    ["enforce", [sampleToken], "deny", "invalid", 401],
    ["enforce", undefined, "deny", "missing", 401],
    ["enforce", sampleToken, "1:123:web:other", "wrong_app", 401],
    ["enforce", sampleToken, appId, "verified", 200],
  ]) {
    const events = [];
    let verifying = 0;
    const options = {
      mode,
      webAppId: appId,
      async verifyToken(token) {
        verifying++;
        assert.equal(token, sampleToken);
        if (verification === "deny") throw Error("provider error");
        return { appId: verification };
      },
      record: result => events.push(result),
    };
    const req = { method: "POST", path: "/api/sessionLogin", headers: { "x-firebase-appcheck": header } };
    const res = {
      code: 200,
      hasNoStore: false,
      setHeader(name, value) { this.hasNoStore = name === "Cache-Control" && value.includes("no-store"); },
      status(code) { this.code = code; return this; },
      json(body) { assert.deepEqual(body, { error: "APP_CHECK_REQUIRED" }); },
    };
    let handlerReached = false;
    await appCheckMiddleware(options)(req, res, () => { handlerReached = true; });
    assert.equal(res.code, expectedStatus);
    assert.equal(handlerReached, expectedStatus === 200);
    assert.equal(res.hasNoStore, expectedStatus === 401);
    assert.deepEqual(events, outcome ? [outcome] : []);
    assert.equal(verifying, mode !== "off" && header === sampleToken ? 1 : 0);
  }
});
