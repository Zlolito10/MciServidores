/** Read-only check of the proposed Gen1 archive runtime and its Secret Manager references. */
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(new URL("../functions/package.json", import.meta.url));
const project = "mcimachala-servidor";
const projectNumber = "584384917166";
const archivePath = `projects/${project}/locations/us-central1/functions/cleanupOldFiles`;
const defaultIdentity = `${project}@appspot.gserviceaccount.com`;
const cloudFunctions = "https://cloudfunctions.googleapis.com/v1";
const secretManager = "https://secretmanager.googleapis.com/v1";
const serviceUsage = "https://serviceusage.googleapis.com/v1";
const troubleshooter = "https://policytroubleshooter.googleapis.com/v3/iam:troubleshoot";
const secretAccessPermission = "secretmanager.versions.access";

function checkDiscovery(configuration, names) {
  const probe = spawnSync(process.execPath, [
    "-e",
    `const functions = require('./functions/lib/index.js');
     const scheduler = functions.cleanupOldFiles?.__endpoint;
     const secretBindings = scheduler?.secretEnvironmentVariables || [];
     const sharedBindings = Object.entries(functions).some(([name, fn]) =>
       name !== 'cleanupOldFiles' && fn.__endpoint?.secretEnvironmentVariables?.some(
         variable => secretBindings.some(binding => variable.key === binding.key)));
     process.stdout.write(JSON.stringify({
       secretNames: secretBindings.map(binding => binding.key).sort(),
       gen1Schedule: scheduler?.platform === 'gcfv1' && !!scheduler.scheduleTrigger,
       serviceAccount: typeof scheduler?.serviceAccountEmail === 'string'
         ? scheduler.serviceAccountEmail : null,
       sharedBindings
     }));`,
  ], { cwd: root, env: configuration, timeout: 15_000, encoding: "utf8", windowsHide: true });
  if (probe.status !== 0) return null;
  try {
    const discovery = JSON.parse(probe.stdout);
    if (!discovery.gen1Schedule || discovery.sharedBindings) return null;
    if (JSON.stringify(discovery.secretNames) !== JSON.stringify([...names].sort())) return null;
    return discovery;
  } catch {
    return null;
  }
}

export async function inspectDriveRuntime({
  configuration, archiveProof, request, names, inspectEnvironment,
  discover = checkDiscovery,
}) {
  const candidate = discover(configuration, names);
  const report = inspectEnvironment(configuration, {
    boundSecrets: candidate?.secretNames,
    realOwnerArchiveVerified: archiveProof,
  });
  const configurationChecks = report.checks.filter(check => check.id !== "real-owner-drive-archive");
  const candidateConfigurationValidated = !!candidate && configurationChecks.every(check => check.status === "passed");
  const [deployed, api, ...versions] = await Promise.all([
    request(`${cloudFunctions}/${archivePath}?fields=name,runtime,serviceAccountEmail,secretEnvironmentVariables(key)`),
    request(`${serviceUsage}/projects/${projectNumber}/services/secretmanager.googleapis.com?fields=state`),
    ...names.map(name => request(`${secretManager}/projects/${project}/secrets/${name}/versions/latest?fields=name,state`)),
  ]);
  const deployedIdentity = deployed.status === 200 && deployed.body?.name === archivePath
    ? deployed.body.serviceAccountEmail || defaultIdentity
    : null;
  const runtimeIdentityMatchesCandidate = !!candidate && deployedIdentity === (candidate.serviceAccount || defaultIdentity);
  const secrets = await Promise.all(names.map(async (name, index) => {
    const version = versions[index];
    const versionName = version.body?.name;
    const enabled = version.status === 200 && version.body?.state === "ENABLED" &&
      new RegExp(`^projects/(?:${projectNumber}|${project})/secrets/${name}/versions/[1-9][0-9]*$`).test(versionName || "");
    let iamStatus = null;
    let runtimeAccess = "UNVERIFIED";
    if (enabled && runtimeIdentityMatchesCandidate) {
      const fullResourceName = "//secretmanager.googleapis.com/" + versionName.split("/versions/")[0];
      const access = await request(troubleshooter, {
        accessTuple: { principal: deployedIdentity, fullResourceName, permission: secretAccessPermission },
      });
      iamStatus = access.status;
      const allowedStates = new Set(["CAN_ACCESS", "CANNOT_ACCESS", "UNKNOWN_INFO", "UNKNOWN_CONDITIONAL"]);
      const accessTuple = access.body?.accessTuple;
      const matches = accessTuple?.principal === deployedIdentity && accessTuple?.permission === secretAccessPermission &&
        accessTuple?.fullResourceName === fullResourceName;
      if (access.status === 200 && matches && allowedStates.has(access.body?.overallAccessState)) {
        runtimeAccess = access.body.overallAccessState;
      }
    }
    return { name, versionHttpStatus: version.status, enabled, iamHttpStatus: iamStatus, runtimeAccess };
  }));
  const secretManagerEnabled = api.status === 200 && api.body?.state === "ENABLED";
  const secretReferencesVerified = secretManagerEnabled && secrets.length === 2 && secrets.every(secret => secret.enabled);
  const runtimeIdentityAccessVerified = runtimeIdentityMatchesCandidate &&
    secretReferencesVerified && secrets.every(secret => secret.runtimeAccess === "CAN_ACCESS");
  return {
    schemaVersion: 1,
    checkedAt: new Date().toISOString(),
    project,
    proposedMode: "oauth",
    status: candidateConfigurationValidated && secretReferencesVerified &&
      runtimeIdentityAccessVerified && archiveProof ? "passed" : "blocked",
    candidateConfigurationValidated,
    candidateChecks: configurationChecks,
    liveFunctionMetadataHttpStatus: deployed.status,
    liveFunctionUsesDefaultIdentity: deployedIdentity === defaultIdentity,
    liveFunctionSecretBindings: Array.isArray(deployed.body?.secretEnvironmentVariables)
      ? deployed.body.secretEnvironmentVariables.length : 0,
    runtimeIdentityMatchesCandidate,
    secretManagerEnabled,
    secretReferencesVerified,
    runtimeIdentityAccessVerified,
    realOwnerArchiveVerified: archiveProof,
    secrets,
    credentialPayloadsRead: false,
    cloudWritesPerformed: false,
    productionDeploymentPerformed: false,
  };
}

async function main() {
  if (process.argv.length !== 3 || process.argv[2] !== "--token-stdin") {
    throw new Error("Use --token-stdin with a trusted operator token from an existing login.");
  }
  let token = "";
  for await (const chunk of process.stdin) {
    token += chunk;
    if (token.length > 16384) throw new Error("Invalid access token");
  }
  token = token.trim();
  if (!/^[A-Za-z0-9_.~-]+$/.test(token)) throw new Error("Invalid access token");
  const { inspectBackendReleaseEnvironment, DRIVE_OAUTH_SECRET_NAMES } = require("../functions/lib/backend-release.js");
  // Load the same deploy-time variables Firebase CLI will discover, without
  // sending dotenv or user settings to Google or printing their values.
  const { parseEnv } = await import("node:util");
  const deployedSettings = {};
  for (const filename of [".env", ".env." + project]) {
    try {
      Object.assign(deployedSettings, parseEnv(await readFile(path.join(root, "functions", filename), "utf8")));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  if (DRIVE_OAUTH_SECRET_NAMES.some(name => Object.hasOwn(deployedSettings, name))) {
    throw new Error("Drive secrets must come from Secret Manager, not dotenv.");
  }
  const configuration = {
    ...deployedSettings,
    GCLOUD_PROJECT: project,
    FIREBASE_CONFIG: JSON.stringify({ projectId: project, storageBucket: project + ".firebasestorage.app" }),
  };
  let archiveProof = false;
  try {
    const proof = JSON.parse(await readFile(path.join(root, "recovery/drive-owner-validation.json"), "utf8"));
    archiveProof = proof.result === "REAL_OWNER_DRIVE_ARCHIVE_PASSED" &&
      proof.downloadedSha256Matches === true && proof.onlyCreatedProbeRemoved === true;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const request = async (url, body) => {
    try {
      const response = await fetch(url, {
        method: body ? "POST" : "GET",
        headers: { Authorization: "Bearer " + token, ...(body ? { "Content-Type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        redirect: "error",
        signal: AbortSignal.timeout(15_000),
      });
      return { status: response.status, body: response.ok ? await response.json() : null };
    } catch {
      return { status: 0, body: null };
    }
  };
  const report = await inspectDriveRuntime({
    configuration, archiveProof, request, names: DRIVE_OAUTH_SECRET_NAMES,
    inspectEnvironment: inspectBackendReleaseEnvironment,
  });
  await writeFile(path.join(root, "recovery/production-runtime-validation.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify(report));
  if (report.status !== "passed") process.exitCode = 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(() => { console.error("DRIVE_RUNTIME_PREFLIGHT_FAILED"); process.exitCode = 1; });
}
