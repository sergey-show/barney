import { spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { platform } from "node:os";

export type SandboxProfile = "workspace_write" | "read_only" | "full";
export type SandboxNetMode = "deny" | "allow" | "allowlist";

export type SandboxSpec = {
  cwd: string;
  command: string;
  args: string[];
  env?: Record<string, string>;
  /** Default workspace_write. full = passthrough (no OS wrapper). */
  profile?: SandboxProfile;
  /** Default deny when the OS wrapper is active. */
  net?: SandboxNetMode;
  /** Hosts/IPs for net=allowlist. Session-owned; not read from process env. */
  egress?: string[];
  /** When the OS wrapper is missing: throw (default) or passthrough. */
  failClosed?: boolean;
};

/**
 * Paths that must be writable inside the macOS seatbelt profile.
 *
 * On Darwin, `/var` is a symlink to `/private/var`. `sandbox-exec` matches
 * `subpath` literally — allowing only `/var/folders/...` denies writes that
 * resolve through `/private/var/folders/...` (EPERM on `node` / `rm`).
 * Always include both the given cwd and its realpath (+ /var ↔ /private/var).
 */
export function darwinWriteSubpaths(cwd: string): string[] {
  const paths = new Set<string>();
  const add = (raw: string) => {
    const p = raw.replace(/\/+$/, "") || "/";
    if (p) paths.add(p);
  };
  add(cwd);
  try {
    add(realpathSync(cwd));
  } catch {
    /* cwd may not exist yet at wrap time */
  }
  if (cwd.startsWith("/var/")) add(`/private${cwd}`);
  if (cwd.startsWith("/private/var/")) add(cwd.slice("/private".length));
  // Also alias any realpath variants already collected.
  for (const p of [...paths]) {
    if (p.startsWith("/var/")) paths.add(`/private${p}`);
    if (p.startsWith("/private/var/")) paths.add(p.slice("/private".length));
  }
  return [...paths];
}

function escapeSeatbeltPath(path: string): string {
  return path.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

export function wrapSandboxed(spec: SandboxSpec): { command: string; args: string[]; profile: SandboxProfile } {
  const profile = spec.profile ?? "workspace_write";
  if (profile === "full") {
    return { command: spec.command, args: spec.args, profile };
  }
  const net = spec.net ?? "deny";
  const egress = spec.egress ?? [];
  if (platform() === "darwin") {
    if (!Bun.which("sandbox-exec")) {
      if (spec.failClosed === false) {
        return { command: spec.command, args: spec.args, profile };
      }
      throw new Error(
        "sandbox unavailable: OS wrapper missing. Turn sandbox off in this session (Shift+S) or install sandbox-exec / bwrap",
      );
    }
    const writeRule = profile === "read_only"
      ? `(deny file-write*)`
      : darwinWriteSubpaths(spec.cwd)
        .map((p) => `(allow file-write* (subpath "${escapeSeatbeltPath(p)}"))`)
        .join("\n");
    const sandboxProfile = `(version 1)
(deny default)
(allow process-exec)
(allow process-fork)
(allow file-read*)
${writeRule}
${darwinNetworkRules(net, egress)}
(allow sysctl-read)
`;
    return {
      command: "sandbox-exec",
      args: ["-p", sandboxProfile, spec.command, ...spec.args],
      profile,
    };
  }
  if (platform() === "linux") {
    const bwrap = Bun.which("bwrap");
    if (bwrap) {
      return { command: bwrap, args: linuxSandboxArgs(spec, profile, net), profile };
    }
  }
  if (spec.failClosed === false) {
    return { command: spec.command, args: spec.args, profile };
  }
  throw new Error(
    "sandbox unavailable: OS wrapper missing. Turn sandbox off in this session (Shift+S) or install sandbox-exec / bwrap",
  );
}

/**
 * Tighter default bubblewrap profile:
 * - read-only root; worktree writable unless read_only
 * - fresh /tmp; isolated pid/ipc/uts namespaces
 * - no new privileges
 * - network unshared unless net mode is allow (or allowlist, which cannot pin hosts in bwrap)
 */
export function linuxSandboxArgs(
  spec: SandboxSpec,
  profile: SandboxProfile = "workspace_write",
  net: SandboxNetMode = "deny",
): string[] {
  const bindWorktree = profile === "read_only"
    ? ["--ro-bind", spec.cwd, spec.cwd]
    : ["--bind", spec.cwd, spec.cwd];
  const isolateNet = net === "deny" ? ["--unshare-net"] : [];
  return [
    "--die-with-parent",
    "--unshare-pid",
    "--unshare-ipc",
    "--unshare-uts",
    ...isolateNet,
    "--hostname", "barney-sandbox",
    "--new-session",
    "--cap-drop", "ALL",
    "--ro-bind", "/", "/",
    "--dev", "/dev",
    "--proc", "/proc",
    "--tmpfs", "/tmp",
    ...bindWorktree,
    "--chdir", spec.cwd,
    spec.command,
    ...spec.args,
  ];
}

export function sessionSandboxSpec(input: {
  enabled: boolean;
  egress?: string[];
}): Pick<SandboxSpec, "profile" | "net" | "egress" | "failClosed"> {
  if (!input.enabled) {
    return { profile: "full", net: "allow", egress: [], failClosed: false };
  }
  const egress = [...new Set((input.egress ?? []).map((host) => host.trim().toLowerCase()).filter(Boolean))];
  return {
    profile: "workspace_write",
    net: egress.length ? "allowlist" : "deny",
    egress,
    failClosed: true,
  };
}

export function darwinNetworkRules(net: SandboxNetMode, egress: string[] = []): string {
  const unix = `(allow network-outbound (remote unix-socket))`;
  if (net === "allow") {
    return `(allow network-outbound (remote ip) (remote unix-socket))`;
  }
  if (net === "allowlist") {
    const ips = resolveEgressIps(egress);
    if (!ips.length) return unix;
    const pins = ips
      .map((ip) => `(allow network-outbound (remote ip "${ip}:*"))`)
      .join("\n");
    return `${unix}\n${pins}`;
  }
  return unix;
}

export function resolveEgressIps(hosts: string[]): string[] {
  const ips = new Set<string>();
  for (const host of hosts) {
    if (host === "localhost" || host === "127.0.0.1") {
      ips.add("127.0.0.1");
      continue;
    }
    if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) {
      ips.add(host);
      continue;
    }
    for (const ip of lookupHostIps(host)) ips.add(ip);
  }
  return [...ips];
}

function lookupHostIps(host: string): string[] {
  try {
    const proc = spawnSync("dscacheutil", ["-q", "host", "-a", "name", host], {
      encoding: "utf8",
      timeout: 2000,
    });
    const text = `${proc.stdout ?? ""}\n${proc.stderr ?? ""}`;
    return [...text.matchAll(/ip_address:\s*(\d{1,3}(?:\.\d{1,3}){3})/g)].map((m) => m[1]!);
  } catch {
    return [];
  }
}
