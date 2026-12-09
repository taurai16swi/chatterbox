import { spawnSync } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const image = "public.ecr.aws/supabase/postgres:17.11.0.011";
const container = `chatterbox-pg-validation-${process.pid}`;
const migrationDirectory = new URL("../../supabase/migrations/", import.meta.url);

function docker(args, { input, quiet = false } = {}) {
  const result = spawnSync("docker", args, {
    encoding: "utf8",
    input,
    maxBuffer: 8 * 1024 * 1024,
    timeout: 120_000,
    windowsHide: true,
  });

  if (result.error) {
    throw new Error(`Could not run Docker: ${result.error.message}`);
  }
  if (result.status !== 0 && !quiet) {
    throw new Error(
      `Docker ${args[0]} failed (${result.status}):\n${result.stderr}\n${result.stdout}`,
    );
  }
  return result;
}

function runSql(sql) {
  docker(
    [
      "exec",
      "-i",
      container,
      "psql",
      "-X",
      "-v",
      "ON_ERROR_STOP=1",
      "-U",
      "supabase_admin",
      "-d",
      "postgres",
    ],
    { input: sql },
  );
}

async function main() {
  docker(["image", "inspect", image]);

  docker([
    "run",
    "--detach",
    "--rm",
    "--name",
    container,
    "--network",
    "none",
    "--env",
    "POSTGRES_PASSWORD=local-validation-only",
    "--env",
    "POSTGRES_DB=postgres",
    image,
  ]);

  try {
    let consecutiveReadyChecks = 0;
    for (let attempt = 0; attempt < 60; attempt += 1) {
      const result = docker(
        [
          "exec",
          container,
          "psql",
          "-X",
          "-At",
          "-U",
          "supabase_admin",
          "-d",
          "postgres",
          "-c",
          "select 1",
        ],
        { quiet: true },
      );
      // The image starts a temporary database during initialization, then
      // shuts it down. Do not mistake that short-lived server for readiness.
      const logs = docker(["logs", container], { quiet: true });
      const initialized = `${logs.stdout}\n${logs.stderr}`.includes("PostgreSQL init process complete; ready for start up");
      if (initialized && result.status === 0 && result.stdout.trim() === "1") {
        consecutiveReadyChecks += 1;
        if (consecutiveReadyChecks === 3) break;
      } else {
        consecutiveReadyChecks = 0;
      }
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }

    if (consecutiveReadyChecks !== 3) {
      throw new Error("The isolated local PostgreSQL container did not become ready.");
    }

    const migrations = (await readdir(fileURLToPath(migrationDirectory)))
      .filter((name) => name.endsWith(".sql"))
      .sort()
      .map((name) => new URL(name, migrationDirectory));
    const files = [
      new URL("./postgres-bootstrap.sql", import.meta.url),
      ...migrations,
      new URL("./postgres-foundation.integration.sql", import.meta.url),
    ];

    for (const file of files) {
      const name = decodeURIComponent(file.pathname.split("/").at(-1) ?? "SQL file");
      console.log(`Executing ${name} in the isolated local database.`);
      runSql(await readFile(fileURLToPath(file), "utf8"));
    }

    console.log("Local Supabase PostgreSQL migration and RLS integration tests passed.");
  } finally {
    docker(["rm", "--force", container], { quiet: true });
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Local PostgreSQL integration test failed.");
  process.exitCode = 1;
});
