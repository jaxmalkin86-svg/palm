// Find the Claude API key however it was entered in Render: tolerate stray spaces, newlines or
// quotes, a slightly different variable name, or the key living in a linked environment group
// while an empty variable of the same name sits on the service.
const clean = (v: string | undefined) => (v ?? "").replace(/\s+/g, "").replace(/^["']+|["']+$/g, "");
const looksLikeKeyName = (name: string) => {
  const n = name.toUpperCase().replace(/[^A-Z]/g, "");
  return (n.includes("ANTHROPIC") || n.includes("CLAUDE")) && n.includes("KEY");
};

export function findApiKey(env: NodeJS.ProcessEnv = process.env): { key: string; from: string } | null {
  const exact = clean(env.ANTHROPIC_API_KEY);
  if (exact) return { key: exact, from: "ANTHROPIC_API_KEY" };
  const named = Object.entries(env).filter(([k, v]) => looksLikeKeyName(k) && clean(v));
  const best = named.find(([, v]) => clean(v).startsWith("sk-ant-")) ?? named[0];
  if (best) return { key: clean(best[1]), from: best[0] };
  // last resort: any variable whose value is clearly a Claude key
  const anyKey = Object.entries(env).find(([, v]) => clean(v).startsWith("sk-ant-api"));
  return anyKey ? { key: clean(anyKey[1]), from: anyKey[0] } : null;
}

/** Names (never values) of variables that look like they were meant to hold the key. */
export function keyVarNames(env: NodeJS.ProcessEnv = process.env) {
  return Object.keys(env)
    .filter(looksLikeKeyName)
    .map((k) => ({ name: JSON.stringify(k), empty: !clean(env[k]), looks_like_claude_key: clean(env[k]).startsWith("sk-ant-") }));
}
