/**
 * Secret-file deny: reading credential files is blocked until the operator grants
 * that relative path. Masking still applies after a grant.
 */

const SECRET_BASENAME = [
  /^\.env$/i,
  /^\.env\./i,
  /^\.npmrc$/i,
  /^\.pypirc$/i,
  /^\.netrc$/i,
  /^credentials(?:\.json)?$/i,
  /^secrets?(?:\.json|\.ya?ml)?$/i,
  /^id_rsa$/i,
  /^id_dsa$/i,
  /^id_ecdsa$/i,
  /^id_ed25519$/i,
  /\.pem$/i,
  /\.p12$/i,
  /\.pfx$/i,
  /^service[-_]?account.*\.json$/i,
];

export function isSecretRelPath(rel: string): boolean {
  const norm = rel.replaceAll("\\", "/").replace(/^\/+/, "");
  const base = norm.split("/").filter(Boolean).at(-1) ?? norm;
  if (!base) return false;
  return SECRET_BASENAME.some((re) => re.test(base));
}

export function secretPathDeniedMessage(rel: string): string {
  return `secret file denied: ${rel}. Operator grant: /allow-secret ${rel}`;
}

export function commandTouchesSecretPath(command: string): string | null {
  const tokens = command.split(/[\s;|&<>()'"`]+/).filter(Boolean);
  for (const token of tokens) {
    const cleaned = token.replace(/^['"]|['"]$/g, "");
    if (isSecretRelPath(cleaned) || /(?:^|\/)\.env(?:\.|$)/i.test(cleaned)) {
      return cleaned;
    }
  }
  if (/(?:^|[\s"'`=])(?:\.\/)?\.env(?:\.[\w.-]+)?(?:$|[\s"'`])/i.test(command)) {
    return ".env";
  }
  return null;
}

export function autoAllowSecrets(env: NodeJS.ProcessEnv = process.env): boolean {
  return /^(1|true|yes)$/i.test(String(env.BARNEY_ALLOW_SECRETS ?? ""));
}
