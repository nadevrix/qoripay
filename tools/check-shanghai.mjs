#!/usr/bin/env node
// Adapted from qday-io/aevum-starter-kit (MIT License, Copyright (c) 2026 PQA Labs).
// Fails if any compiled contract from contracts/src uses Cancun-only opcodes unsupported on QDay Aevum (Shanghai EVM).
// Usage: node tools/check-shanghai.mjs [contracts/out]
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const CANCUN_ONLY = {
  0x49: "BLOBHASH",
  0x4a: "BLOBBASEFEE",
  0x5c: "TLOAD",
  0x5d: "TSTORE",
  0x5e: "MCOPY",
};

const outDir = process.argv[2] ?? "contracts/out";

function* artifacts(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* artifacts(p);
    else if (name.endsWith(".json")) yield p;
  }
}

// Walk EVM bytecode instructions, skipping PUSH data and trailing CBOR metadata.
function findUnsupportedOpcodes(hex) {
  const code = Buffer.from(hex.replace(/^0x/, ""), "hex");
  if (code.length === 0) return [];
  const metaLen = code.length >= 2 ? code.readUInt16BE(code.length - 2) + 2 : 0;
  const end = metaLen < code.length ? code.length - metaLen : code.length;
  const bad = [];
  for (let i = 0; i < end; i++) {
    const op = code[i];
    if (CANCUN_ONLY[op]) bad.push(`${CANCUN_ONLY[op]} at byte ${i}`);
    if (op >= 0x60 && op <= 0x7f) i += op - 0x5f;
  }
  return bad;
}

let checked = 0;
let failed = 0;

for (const file of artifacts(outDir)) {
  const artifact = JSON.parse(readFileSync(file, "utf8"));
  const source = Object.keys(artifact.metadata?.settings?.compilationTarget ?? {})[0] ?? "";
  if (!source.startsWith("src/")) continue;

  for (const [kind, hex] of [
    ["runtime", artifact.deployedBytecode?.object],
    ["creation", artifact.bytecode?.object],
  ]) {
    if (!hex || hex === "0x") continue;
    checked++;
    const bad = findUnsupportedOpcodes(hex);
    if (bad.length > 0) {
      failed++;
      console.error(`FAIL ${source} (${kind}): ${bad.join(", ")}`);
    }
  }
}

if (checked === 0) {
  console.error(`No compiled artifacts from src/ found in ${outDir}. Run \`forge build\` first.`);
  process.exit(1);
}

if (failed > 0) {
  console.error('\nUnsupported opcodes detected. Ensure evm_version = "shanghai" in contracts/foundry.toml.');
  process.exit(1);
}

console.log(`OK: ${checked} bytecode blobs checked (Shanghai-safe for QDay Aevum).`);
