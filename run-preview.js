import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

mkdirSync("preview-build", { recursive: true });
for (const name of ["nav", "dungeon"]) {
  const src = readFileSync(`src/${name}.ts`, "utf8");
  const { outputText } = ts.transpileModule(src, {
    compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.ESNext },
  });
  writeFileSync(`preview-build/${name}.js`, outputText.replace('"@wordbombio/sdk"', '"../preview-sdk.js"'));
}

const cli = fileURLToPath(new URL("dist/cli.js", import.meta.resolve("@wordbombio/sdk/package.json")));
const toolkit = fileURLToPath(new URL(".", import.meta.resolve("@wordbombio/avatar-toolkit")));
const child = spawn(process.execPath, [cli, "preview", "client", "--host", "preview.js", "--file", "avatar-toolkit=" + toolkit, ...process.argv.slice(2)], { stdio: "inherit" });
child.on("exit", (code) => { process.exitCode = code ?? 1; });
