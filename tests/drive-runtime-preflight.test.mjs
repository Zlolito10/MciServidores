import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { inspectDriveRuntime } from "../scripts/check-drive-runtime.mjs";

const require = createRequire(new URL("../functions/package.json", import.meta.url));
const { DRIVE_OAUTH_SECRET_NAMES: names, inspectBackendReleaseEnvironment: inspectEnvironment } =
  require("../functions/lib/backend-release.js");
const identity = "mcimachala-servidor@appspot.gserviceaccount.com";
const configuration = {
  GCLOUD_PROJECT: "mcimachala-servidor",
  FIREBASE_CONFIG: JSON.stringify({
    projectId: "mcimachala-servidor",
    storageBucket: "mcimachala-servidor.firebasestorage.app",
  }),
  MCI_FIREBASE_WEB_API_KEY: "synthetic-public-key",
  MCI_DRIVE_AUTH_MODE: "oauth",
  MCI_DRIVE_OAUTH_CLIENT_ID: "synthetic-client-id",
  MCI_DRIVE_OAUTH_EXPECTED_EMAIL: "owner@example.test",
  MCI_DRIVE_ARCHIVE_FOLDER_ID: "synthetic-folder",
};

function fixture(options = {}) {
  const requests = [];
  const request = async (address, body) => {
    const url = new URL(address);
    requests.push({ address, body });
    if (url.hostname === "cloudfunctions.googleapis.com") {
      return { status: 200, body: {
        name: url.pathname.slice("/v1/".length),
        runtime: "nodejs22",
        serviceAccountEmail: options.identity || identity,
      } };
    }
    if (url.hostname === "serviceusage.googleapis.com") {
      return { status: 200, body: { state: "ENABLED" } };
    }
    if (url.hostname === "secretmanager.googleapis.com") {
      const secret = url.pathname.split("/")[5];
      assert.ok(names.includes(secret));
      assert.ok(url.pathname.endsWith("/versions/latest"));
      if (options.missing === secret) return { status: 404, body: null };
      return { status: 200, body: {
        name: "projects/584384917166/secrets/" + secret + "/versions/2",
        state: "ENABLED",
      } };
    }
    assert.equal(url.hostname, "policytroubleshooter.googleapis.com");
    assert.equal(url.pathname, "/v3/iam:troubleshoot");
    assert.equal(body.accessTuple.principal, identity);
    assert.equal(body.accessTuple.permission, "secretmanager.versions.access");
    return { status: 200, body: {
      accessTuple: options.wrongTuple ? {} : body.accessTuple,
      overallAccessState: options.runtimeAccess || "CAN_ACCESS",
    } };
  };
  return {
    request, requests, configuration, names, inspectEnvironment,
    // Independently control policy responses while exercising the real compiled
    // endpoint discovery in the default paths below.
    archiveProof: options.archiveProof ?? true,
  };
}

test("real Gen1 endpoint discovery limits OAuth secrets to the scheduled archive", async () => {
  const { requests, ...options } = fixture();
  const report = await inspectDriveRuntime(options);
  assert.equal(report.candidateConfigurationValidated, true);
  assert.equal(report.secretReferencesVerified, true);
  assert.equal(report.runtimeIdentityAccessVerified, true);
  assert.equal(report.liveFunctionSecretBindings, 0);
  assert.equal(report.status, "passed");
  assert.equal(requests.length, 6);
  assert.equal(requests.filter(request => request.body).length, 2);
  assert.ok(requests.every(request => !request.address.endsWith(":access")));
  assert.doesNotMatch(JSON.stringify(report), /owner@example|synthetic|@appspot/);
});

test("a missing version blocks release and avoids checking permission on the absent secret", async () => {
  const { requests, ...options } = fixture({ missing: names[1] });
  const report = await inspectDriveRuntime(options);
  assert.equal(report.status, "blocked");
  assert.equal(report.secrets[1].versionHttpStatus, 404);
  assert.equal(report.secretReferencesVerified, false);
  assert.equal(report.runtimeIdentityAccessVerified, false);
  assert.equal(requests.filter(request => request.body).length, 1);
});

test("a different runtime identity, unknown access and missing owner proof remain blocked", async () => {
  const discover = (_, exactNames) => ({ secretNames: exactNames, serviceAccount: null });
  for (const scenario of [
    { identity: "different@example.iam.gserviceaccount.com" },
    { runtimeAccess: "UNKNOWN_CONDITIONAL" },
    { wrongTuple: true },
  ]) {
    const report = await inspectDriveRuntime({ ...fixture(scenario), discover });
    assert.equal(report.status, "blocked");
    assert.equal(report.secretReferencesVerified, true);
    assert.equal(report.runtimeIdentityAccessVerified, false);
  }
  const report = await inspectDriveRuntime({ ...fixture({ archiveProof: false }), discover });
  assert.equal(report.candidateConfigurationValidated, true);
  assert.equal(report.runtimeIdentityAccessVerified, true);
  assert.equal(report.status, "blocked");
});
