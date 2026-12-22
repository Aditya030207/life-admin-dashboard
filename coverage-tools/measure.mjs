import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import coverage from "istanbul-lib-coverage";
import instrumentation from "istanbul-lib-instrument";
import reporting from "istanbul-lib-report";
import mapping from "istanbul-lib-source-maps";
import reports from "istanbul-reports";

const root = process.cwd();
const sourcePrefix = join(root, "src") + sep;
const { createServer } = await import(pathToFileURL(resolve("node_modules/vite/dist/node/index.js")).href);
const sessions = new Map();
const route = "/__report_browser_coverage";

const server = await createServer({
  root,
  server: { host: "127.0.0.1", port: 4178, strictPort: true },
  plugins: [{
    name: "protected-browser-coverage",
    enforce: "post",
    transform(code, id) {
      const file = id.split("?")[0];
      if (!file.startsWith(sourcePrefix) || !/\.tsx?$/.test(file)) return null;
      const instrumenter = instrumentation.createInstrumenter({ esModules: true, produceSourceMap: true });
      const result = instrumenter.instrumentSync(code, file, this.getCombinedSourcemap());
      return { code: result, map: instrumenter.lastSourceMap() };
    },
    configureServer(vite) {
      vite.middlewares.use(route, (request, response) => {
        let payload = "";
        request.setEncoding("utf8");
        request.on("data", (chunk) => {
          payload += chunk;
          if (payload.length > 2_000_000) request.destroy();
        });
        request.on("end", () => {
          try {
            const { page, coverage: counts } = JSON.parse(payload);
            if (typeof page === "string" && counts && typeof counts === "object") sessions.set(page, counts);
            response.statusCode = 204;
          } catch {
            response.statusCode = 400;
          }
          response.end();
        });
      });
    },
    transformIndexHtml() {
      return [{
        tag: "script",
        injectTo: "head",
        children: `{
          const page = crypto.randomUUID();
          let previous;
          setInterval(() => {
            if (!globalThis.__coverage__) return;
            const payload = JSON.stringify({ page, coverage: globalThis.__coverage__ });
            if (payload === previous) return;
            previous = payload;
            fetch("${route}", { method: "POST", body: payload }).catch(() => {});
          }, 100);
        }`,
      }];
    },
  }],
});

try {
  await server.listen();
  await writeFile("playwright.coverage.config.ts", `import config from "./playwright.config";
export default {
  ...config,
  webServer: undefined,
  use: { ...config.use, launchOptions: { ...config.use?.launchOptions, slowMo: 60 } },
};
`, { flag: "wx" });
  const playwright = spawn("npm", [
    "run", "test:e2e", "--", "--config=playwright.coverage.config.ts", "--grep", "overview record shortcuts",
    "--workers=1", "--retries=0", "--reporter=line",
  ], { stdio: "inherit" });
  const [exitCode] = await once(playwright, "exit");
  if (exitCode !== 0) throw new Error("The unchanged protected browser tests failed under coverage instrumentation.");

  const measured = coverage.createCoverageMap({});
  for (const snapshot of sessions.values()) measured.merge(snapshot);
  const remapped = await mapping.createSourceMapStore().transformCoverage(measured);
  const sourceFile = join(root, "src/App.tsx");
  if (!remapped.files().includes(sourceFile)) throw new Error("No browser coverage was recorded for src/App.tsx.");
  await mkdir("coverage", { recursive: true });
  reports.create("lcovonly").execute(reporting.createContext({ dir: "coverage", coverageMap: remapped }));
  console.log("Recorded coverage for src/App.tsx from the two unchanged browser tests.");
} finally {
  await server.close();
}
