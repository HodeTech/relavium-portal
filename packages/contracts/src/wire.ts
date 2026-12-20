// JSON.parse validates the grammar but drops repeated keys. Inspect the original
// member names in each object before returning any value to a schema.
function uniqueKeys(text: string) {
  const stack: Set<string>[] = [];
  for (const [token] of text.matchAll(/"(?:\\.|[^"\\])*"\s*:?|[{}]/g)) {
    if (token === "{") stack.push(new Set());
    else if (token === "}") stack.pop();
    else if (token.endsWith(":")) {
      const keys = stack.at(-1);
      const key: string = JSON.parse(token.slice(0, -1));
      if (!keys || keys.has(key)) return false;
      keys.add(key);
    }
  }
  return true;
}

export function decodeObject(bytes: Uint8Array): unknown {
  if (bytes.byteLength > 8192) return undefined;
  try {
    const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
    const value: unknown = JSON.parse(text);
    if (!value || typeof value !== "object" || Array.isArray(value) || !uniqueKeys(text))
      return undefined;
    return value;
  } catch {
    return undefined;
  }
}
