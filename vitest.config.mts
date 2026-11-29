import { realpathSync } from "node:fs";
import { defineConfig } from "vitest/config";

// Windows: a terminal opened on "c:\\" instead of "C:\\" loads vitest twice and every suite fails.
const root = realpathSync.native(process.cwd());
if (process.cwd() !== root) process.chdir(root);

export default defineConfig({ root, test: { environment: "edge-runtime", server: { deps: { inline: ["convex-test"] } } } });
