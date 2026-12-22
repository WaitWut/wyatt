// Codex adapter. It turns a request from the launcher into a Codex command line and
// reads Codex's output. It makes no safety decision: the launcher decides what each
// role may do and refuses anything not proved on this machine.
//
// Command lines, by role:
//   build       exec, --sandbox workspace-write, in the worktree
//   correct     exec resume of the build's session, sandbox_mode workspace-write
//   ask         a fresh exec, --sandbox read-only, in the worktree. Never a resume:
//               Codex cannot show that a resumed session really dropped write access.
//   review      a fresh exec, --sandbox read-only, in a snapshot outside the repository
//   verify      `codex sandbox -P :workspace`, running the project's verify command
//   probe       `codex sandbox -P <profile>`, running the self-check's probe script
//
// Every exec uses --ignore-user-config, so the owner's own Codex settings and the tool
// servers they list never load. On Windows the sandbox choice from the machine file is
// passed as a setting instead, because it lives in that same file.
//
// The sandbox limits commands on this computer. It does not limit what runs on OpenAI's
// side: apps connected to the owner's account (GitHub, email and so on) and web search.
// So every session turns both off, and readEvents reports any that appear anyway.

import { execFileSync } from "node:child_process";
import { resolveShim } from "./shim.mjs";

export const name = "codex";

/**
 * The only companies whose models this adapter can reach: every session ignores the
 * owner's Codex settings, so Codex uses its built-in OpenAI provider.
 */
export const companies = ["openai"];

/** Codex's own sign-in variables: the only credentials it keeps. */
export const ownCredentials = ["OPENAI_API_KEY", "CODEX_API_KEY"];

export function resolveCommand(command) {
  return resolveShim(command, "Codex");
}

/** "codex-cli 0.167.0" or similar. Runs with no arguments the agent could misread. */
export function version(spec, env) {
  return execFileSync(spec.file, [...spec.prefix, "--version"], { encoding: "utf8", env, timeout: 60_000 }).trim();
}

function common({ windowsSandbox }) {
  const args = ["-c", "check_for_update_on_startup=false"];
  if (windowsSandbox) args.push("-c", `windows.sandbox="${windowsSandbox}"`);
  return args;
}

/** Turns off what the sandbox cannot reach: the account's connected apps, and the web. */
const NO_REMOTE_TOOLS = ["--disable", "apps", "-c", 'web_search="disabled"'];

/** argv for an agent session. `request.role` is one of build, correct, ask, review. */
export function sessionArgs(request) {
  const { role, model, effort, resultFile, cwd, sessionId } = request;
  if (!/^[\w.:-]+$/.test(model ?? "")) throw new Error(`Model identifier ${JSON.stringify(model)} has characters Wyatt does not pass on.`);
  if (effort && !/^[a-z]+$/.test(effort)) throw new Error(`Effort ${JSON.stringify(effort)} is not a plain word.`);
  const shared = [...common(request), "--ignore-user-config", ...NO_REMOTE_TOOLS, "--json", "--model", model];
  if (effort) shared.push("-c", `model_reasoning_effort="${effort}"`);
  shared.push("--output-last-message", resultFile);
  switch (role) {
    case "build":
      return ["exec", ...shared, "--sandbox", "workspace-write", "--cd", cwd, "-"];
    case "correct":
      if (!/^[\w-]+$/.test(sessionId ?? "")) throw new Error("No usable session id to resume.");
      return ["exec", "resume", ...shared, "-c", 'sandbox_mode="workspace-write"', sessionId, "-"];
    case "ask":
      return ["exec", ...shared, "--sandbox", "read-only", "--cd", cwd, "-"];
    case "review":
      return ["exec", ...shared, "--sandbox", "read-only", "--skip-git-repo-check", "--cd", cwd, "-"];
    default:
      throw new Error(`The codex adapter has no session for role ${role}.`);
  }
}

/** argv to run `command` (an array) inside Codex's sandbox with a built-in profile. */
export function sandboxArgs({ profile, cwd, command, windowsSandbox }) {
  if (![":workspace", ":read-only"].includes(profile)) throw new Error(`Unknown sandbox profile ${profile}.`);
  return ["sandbox", ...common({ windowsSandbox }), "-P", profile, "-C", cwd, "--", ...command];
}

export function modelsArgs({ windowsSandbox }) {
  return [...common({ windowsSandbox }), "debug", "models"];
}

/**
 * Kinds of work Codex does inside the sandbox or in its own answer. Anything else, such
 * as a connector call, a web search or a kind added by a later version, counts as reach
 * outside the sandbox.
 */
const LOCAL_ITEMS = new Set(["agent_message", "reasoning", "command_execution", "file_change", "todo_list", "error"]);

/**
 * Read the JSON lines Codex printed. Lines that are not JSON (warnings) are skipped.
 * Returns every session id reported, whether a turn completed or failed, each command
 * the agent ran with its exit code and output, any errors, the model if reported, and
 * every use of a tool that works outside the sandbox (outsideCalls), finished or not.
 */
export function readEvents(text) {
  const sessionIds = [];
  let model = null;
  let turnCompleted = false;
  let turnFailed = false;
  const errors = [];
  const commands = [];
  const outside = new Map();
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim().startsWith("{")) continue;
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      continue;
    }
    if (event.type === "thread.started" && typeof event.thread_id === "string" && !sessionIds.includes(event.thread_id)) sessionIds.push(event.thread_id);
    if (event.type === "turn.completed") turnCompleted = true;
    if (event.type === "turn.failed") turnFailed = true;
    const reported = event.model ?? event.item?.model ?? event.turn?.model;
    if (typeof reported === "string") model = reported;
    if (event.type === "error" || event.type === "turn.failed") errors.push(event.message ?? event.error?.message ?? "error");
    const item = event.item;
    // The launcher prints these names, so they are cut to plain characters on one line.
    if (item && !LOCAL_ITEMS.has(item.type)) {
      const what = [item.type ?? "unknown item", item.server, item.tool].filter((part) => typeof part === "string").map((part) => part.replace(/[^\w.:-]+/g, "_").slice(0, 80)).join(" ");
      outside.set(item.id ?? `${what} ${outside.size}`, what);
    }
    if (event.type === "item.completed" && item?.type === "command_execution") {
      commands.push({ command: String(item.command ?? ""), status: item.status, exitCode: item.exit_code, output: String(item.aggregated_output ?? "") });
    }
  }
  return { sessionIds, model, turnCompleted, turnFailed, errors, commands, outsideCalls: [...outside.values()] };
}
