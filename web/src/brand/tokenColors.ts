import { readFile } from "node:fs/promises";
import path from "node:path";
import { oklchToHex } from "./oklch";

/** The token file, read where the server runs; next.config.ts traces it into the standalone build. */
export const TOKENS_FILE = path.join(process.cwd(), "src/styles/tokens.css");

/** The custom properties a block declares, by name without the leading dashes. */
function declarations(block: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const [, name = "", value = ""] of block.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) found.set(name, value.trim());
  return found;
}

/** A token's value with every var() it points at filled in. */
function resolve(tokens: Map<string, string>, name: string): string {
  const value = tokens.get(name);
  if (value === undefined) throw new Error(`no --${name} in tokens.css`);
  const reference = /^var\(--([\w-]+)\)$/.exec(value);
  return reference?.[1] === undefined ? value : resolve(tokens, reference[1]);
}

/** The light theme's colour tokens from `css` (the :root block of tokens.css) as hex, by name. */
export function lightColors<Name extends string>(css: string, names: readonly Name[]): Record<Name, string> {
  const root = /:root\s*\{([^}]*)\}/.exec(css)?.[1];
  if (root === undefined) throw new Error("tokens.css has no :root block");
  const tokens = declarations(root);
  return Object.fromEntries(names.map((name) => [name, oklchToHex(resolve(tokens, name))])) as Record<Name, string>;
}

/** The light theme's tokens, read from the token file, for images drawn on the server. */
export async function readLightColors<Name extends string>(names: readonly Name[]): Promise<Record<Name, string>> {
  return lightColors(await readFile(TOKENS_FILE, "utf8"), names);
}
