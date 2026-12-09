import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const VIEWPORT_WIDTH = 1280;
const VIEWPORT_HEIGHT = 800;
const DEFAULT_BASE_URL = "http://localhost:3000";
const DEFAULT_WAIT_MS = 1500;

function parseArgs(argv) {
  let baseUrl = DEFAULT_BASE_URL;
  let waitMs = DEFAULT_WAIT_MS;
  let missingOnly = false;
  const slugs = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--base-url" && argv[i + 1]) {
      baseUrl = argv[++i].replace(/\/+$/, "");
    } else if (arg === "--wait" && argv[i + 1]) {
      waitMs = Number(argv[++i]);
      if (!Number.isFinite(waitMs) || waitMs < 0) {
        throw new Error(`Invalid --wait value: ${argv[i]}`);
      }
    } else if (arg === "--missing") {
      missingOnly = true;
    } else if (arg.startsWith("-")) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      slugs.push(arg);
    }
  }

  return { baseUrl, waitMs, missingOnly, slugs };
}

function discoverPublicSlugs(rootDir) {
  const prototypesDir = path.join(rootDir, "src", "prototypes");
  if (!existsSync(prototypesDir)) return [];

  return readdirSync(prototypesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .filter((slug) => {
      const metaPath = path.join(prototypesDir, slug, "metadata.ts");
      if (!existsSync(metaPath)) return false;
      const source = readFileSync(metaPath, "utf8");
      return !/\bprivate\s*:\s*true\b/.test(source);
    })
    .sort();
}

function resolveAgentBrowser() {
  const bin = process.env.AGENT_BROWSER_BIN || "agent-browser";
  try {
    execFileSync(bin, ["--version"], { stdio: "ignore" });
    return bin;
  } catch {
    throw new Error(
      `Could not run "${bin}". Install agent-browser (pnpm add -g agent-browser && agent-browser install) or set AGENT_BROWSER_BIN.`,
    );
  }
}

async function assertServerReachable(baseUrl) {
  try {
    const response = await fetch(`${baseUrl}/skill-hunter`);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Server at ${baseUrl}/skill-hunter is not reachable (${reason}). Start the app first (pnpm dev or pnpm start).`,
    );
  }
}

function runAgentBrowser(bin, session, args) {
  execFileSync(bin, ["--session", session, ...args], { stdio: "inherit" });
}

async function main() {
  const rootDir = process.cwd();
  const {
    baseUrl,
    waitMs,
    missingOnly,
    slugs: requestedSlugs,
  } = parseArgs(process.argv.slice(2));
  const candidateSlugs =
    requestedSlugs.length > 0 ? requestedSlugs : discoverPublicSlugs(rootDir);
  const slugs = missingOnly
    ? candidateSlugs.filter((slug) => {
        const dir = path.join(rootDir, "public", "prototypes", slug);
        return (
          !existsSync(path.join(dir, "light.png")) ||
          !existsSync(path.join(dir, "dark.png"))
        );
      })
    : candidateSlugs;

  if (slugs.length === 0) {
    console.log(
      missingOnly
        ? "All prototypes already have light and dark thumbnails."
        : "No prototypes found to capture.",
    );
    return;
  }

  const bin = resolveAgentBrowser();
  await assertServerReachable(baseUrl);

  const session = `prototype-thumbnails-${process.pid}`;

  try {
    runAgentBrowser(bin, session, [
      "set",
      "viewport",
      String(VIEWPORT_WIDTH),
      String(VIEWPORT_HEIGHT),
    ]);

    for (const slug of slugs) {
      const outputDir = path.join(rootDir, "public", "prototypes", slug);
      mkdirSync(outputDir, { recursive: true });
      const url = `${baseUrl}/skill-hunter/${slug}`;

      for (const mode of ["light", "dark"]) {
        const outputPath = path.join(outputDir, `${mode}.png`);
        console.log(`Capturing ${slug} (${mode}) -> ${outputPath}`);

        runAgentBrowser(bin, session, ["set", "media", mode]);
        runAgentBrowser(bin, session, ["open", url]);
        runAgentBrowser(bin, session, [
          "eval",
          `(() => {
            localStorage.setItem("appearance", ${JSON.stringify(mode)});
            const root = document.documentElement;
            root.classList.remove("light", "dark");
            root.classList.add(${JSON.stringify(mode)});
            root.style.colorScheme = ${JSON.stringify(mode)};
            const chrome = document.querySelector("[data-prototype-chrome]");
            if (chrome instanceof HTMLElement) chrome.style.display = "none";
          })()`,
        ]);
        runAgentBrowser(bin, session, ["wait", String(waitMs)]);
        runAgentBrowser(bin, session, ["screenshot", outputPath]);
      }
    }
  } finally {
    try {
      runAgentBrowser(bin, session, ["close"]);
    } catch {
      // Session may already be closed if startup failed
    }
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
