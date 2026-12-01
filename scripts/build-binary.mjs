#!/usr/bin/env node
// Builds a standalone `tidemark` executable (+ two sidecar files it needs alongside it —
// see below) using esbuild + @yao-pkg/pkg. Usage:
//   node scripts/build-binary.mjs [pkg-target]     e.g. node22-macos-arm64 (default: current platform)
//
// Why not one truly self-contained file: better-sqlite3 is a native addon. Its compiled
// .node binary can't be embedded in a V8 snapshot/pkg bundle — it has to exist as a real
// file on disk for the OS to dlopen it. So the release directory this script produces has
// three things, not one:
//   tidemark                    the executable (pure JS, bundled+packaged)
//   better_sqlite3.node        the native addon, loaded via better-sqlite3's documented
//                              `nativeBinding` constructor option (see src/core/db.ts)
//   web-client/                the built web UI's static files, for `tidemark serve`
//                              (see CLIENT_DIST in src/web/server/server.ts)
// All three must ship together, in the same directory, for the binary to work. That's what
// the curl install script (scripts/install.sh) and the release tarball both expect.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const RELEASE_DIR = path.join(ROOT, "release");

function detectDefaultTarget() {
  const platform = process.platform === "darwin" ? "macos" : process.platform === "win32" ? "win" : "linux";
  const arch = process.arch === "arm64" ? "arm64" : "x64";
  return `node22-${platform}-${arch}`;
}

function findBetterSqlite3Binding() {
  // better-sqlite3 v13 ships prebuilt addons under prebuilds/<platform>-<arch>.node (the
  // node-gyp-build/prebuildify convention) rather than the older build/Release/*.node
  // node-gyp layout — check both, since which one exists depends on whether this install
  // used a prebuilt binary or compiled from source.
  const candidates = [
    path.join(ROOT, `node_modules/better-sqlite3/prebuilds/${process.platform}-${process.arch}.node`),
    path.join(ROOT, "node_modules/better-sqlite3/build/Release/better_sqlite3.node"),
  ];
  const found = candidates.find((c) => fs.existsSync(c));
  if (!found) {
    throw new Error(
      `Couldn't find the compiled better-sqlite3 addon. Checked:\n${candidates.map((c) => `  ${c}`).join("\n")}\nRun "npm install" first.`,
    );
  }
  return found;
}

async function main() {
  const target = process.argv[2] ?? detectDefaultTarget();
  console.log(`Building standalone binary for target: ${target}`);

  console.log("1/5 npm run build (server + client)");
  execFileSync("npm", ["run", "build"], { cwd: ROOT, stdio: "inherit" });

  const pkgMeta = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  const { version, description } = pkgMeta;

  console.log("2/5 bundling CLI into a single ESM file with esbuild");
  fs.mkdirSync(RELEASE_DIR, { recursive: true });
  const bundlePath = path.join(RELEASE_DIR, "bundle.mjs");
  await esbuild.build({
    entryPoints: [path.join(ROOT, "dist/cli/index.js")],
    bundle: true,
    platform: "node",
    format: "esm",
    outfile: bundlePath,
    banner: {
      js: `globalThis.__TIDEMARK_PKG_META__ = ${JSON.stringify({ version, description })};`,
    },
    // better-sqlite3's JS wrapper is bundled in (not external) so the executable can run
    // with no node_modules present; only its compiled .node file is shipped separately —
    // see the nativeBinding wiring in src/core/db.ts.
  });

  console.log("3/5 packaging with pkg");
  const outBinary = path.join(RELEASE_DIR, "tidemark");
  execFileSync("npx", ["pkg", bundlePath, "-t", target, "-o", outBinary], { cwd: ROOT, stdio: "inherit" });
  fs.rmSync(bundlePath, { force: true });

  console.log("4/5 copying sidecar files (native addon + web client)");
  fs.copyFileSync(findBetterSqlite3Binding(), path.join(RELEASE_DIR, "better_sqlite3.node"));
  const webClientSrc = path.join(ROOT, "src/web/client/dist");
  const webClientDest = path.join(RELEASE_DIR, "web-client");
  fs.rmSync(webClientDest, { recursive: true, force: true });
  fs.cpSync(webClientSrc, webClientDest, { recursive: true });

  console.log("5/5 packing release tarball");
  // install.sh downloads and extracts this exact layout into one directory on the user's
  // PATH — tidemark, better_sqlite3.node, and web-client/ have to land as siblings for the
  // sidecar path lookups in src/core/db.ts and src/web/server/server.ts to find them.
  const platformArch = target.replace(/^node\d+-/, "");
  const tarballPath = path.join(RELEASE_DIR, `tidemark-${platformArch}.tar.gz`);
  execFileSync("tar", ["-czf", tarballPath, "-C", RELEASE_DIR, "tidemark", "better_sqlite3.node", "web-client"]);

  console.log(`\nRelease directory: ${RELEASE_DIR}`);
  console.log("Contents: tidemark, better_sqlite3.node, web-client/ — ship all three together.");
  console.log(`Tarball: ${tarballPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
