import { getToken, initializeAppCheck, ReCaptchaEnterpriseProvider } from "@firebase/app-check";

export function createAppCheck(app, siteKey) {
  // The production build does not use Firebase's debug provider.
  if (globalThis.FIREBASE_APPCHECK_DEBUG_TOKEN) {
    console.warn("App Check could not start because a debug override is present.");
    return null;
  }
  try {
    const appCheck = initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(siteKey),
      isTokenAutoRefreshEnabled: true,
    });
    return () => getToken(appCheck);
  } catch {
    console.warn("App Check initialization failed.");
    return null;
  }
}
