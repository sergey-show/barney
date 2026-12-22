import { expect, test } from "bun:test";
import { commandTouchesSecretPath, isSecretRelPath } from "./secretPath.ts";

test("denies dotenv and key files", () => {
  expect(isSecretRelPath(".env")).toBe(true);
  expect(isSecretRelPath("app/.env.local")).toBe(true);
  expect(isSecretRelPath("certs/server.pem")).toBe(true);
  expect(isSecretRelPath("id_rsa")).toBe(true);
});

test("does not treat keys.env sanitize fixtures as secret files", () => {
  expect(isSecretRelPath("keys.env")).toBe(false);
  expect(isSecretRelPath("src/app.ts")).toBe(false);
});

test("shell command that names .env is detected", () => {
  expect(commandTouchesSecretPath("cat .env")).toBe(".env");
  expect(commandTouchesSecretPath("echo hello")).toBeNull();
});
