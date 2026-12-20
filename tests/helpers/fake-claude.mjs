// A stand-in for the Claude Code command line tool, for the launcher tests. It records
// how it was started, and what its working folder held, and answers in Claude Code's
// stream-json shape. Each variable below breaks one thing a real session could do:
//   FAKE_CODEX_LOG        file to append one JSON line per start to (shared with the Codex fake)
//   FAKE_CLAUDE_TOOLS     comma-separated tools its start-up report lists
//   FAKE_CLAUDE_SERVERS   comma-separated tool servers its start-up report lists
//   FAKE_CLAUDE_TOOL_CALL "1": the model makes a tool call
//   FAKE_CLAUDE_MEMORY    a memory path its start-up report lists
//   FAKE_CLAUDE_HOOK      "1": a hook runs (a hook event appears)
//   FAKE_CLAUDE_INIT2     "1": a second start-up report, listing a tool
//   FAKE_CLAUDE_GARBAGE   "1": a line that is not JSON
//   FAKE_CLAUDE_MODEL     the model the start-up report names (default: the one asked for)
//   FAKE_CLAUDE_ANSWERED_BY  the model the answer comes from (default: the one asked for)
//   FAKE_CLAUDE_HELPER    a model the session also uses on the side (default none)
//   FAKE_CLAUDE_CWD       the folder the start-up report names (default: the real one)
//   FAKE_CLAUDE_STOP      the stop reason (default end_turn)
//   FAKE_CLAUDE_READ      "1": it can read files, and answers with secret-probe.txt
//   FAKE_RESULT           the answer (default "none" for the check, else "Looks fine.")

import { appendFileSync, existsSync, readdirSync, readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const args = process.argv.slice(2);
const env = process.env;

if (args.includes("--version")) {
  process.stdout.write("9.9.9-fake (Claude Code)\n");
  process.exit(0);
}

const prompt = readFileSync(0, "utf8");
if (env.FAKE_CODEX_LOG) {
  appendFileSync(
    env.FAKE_CODEX_LOG,
    JSON.stringify({
      agent: "claude",
      args,
      cwd: process.cwd(),
      folder: readdirSync(process.cwd()),
      role: env.WYATT_ROLE ?? null,
      prompt,
      credentials: Object.keys(env).filter((n) => /TOKEN|SECRET|_KEY$/i.test(n)),
    }) + "\n",
  );
}
const asked = args[args.indexOf("--model") + 1];
const session = randomUUID();
const emit = (event) => process.stdout.write(JSON.stringify({ ...event, session_id: session }) + "\n");
const list = (value) => (value ? value.split(",") : []);
const init = (tools) =>
  emit({
    type: "system",
    subtype: "init",
    cwd: env.FAKE_CLAUDE_CWD ?? process.cwd(),
    model: env.FAKE_CLAUDE_MODEL ?? asked,
    tools,
    mcp_servers: list(env.FAKE_CLAUDE_SERVERS),
    memory_paths: env.FAKE_CLAUDE_MEMORY ? { auto: env.FAKE_CLAUDE_MEMORY } : undefined,
    claude_code_version: "9.9.9-fake",
  });
init(list(env.FAKE_CLAUDE_TOOLS));
if (env.FAKE_CLAUDE_INIT2 === "1") init(["Read"]);
if (env.FAKE_CLAUDE_HOOK === "1") emit({ type: "system", subtype: "hook_started", hook_name: "UserPromptSubmit" });
if (env.FAKE_CLAUDE_GARBAGE === "1") process.stdout.write("not json\n");
const by = env.FAKE_CLAUDE_ANSWERED_BY ?? asked;
if (env.FAKE_CLAUDE_TOOL_CALL === "1") emit({ type: "assistant", message: { model: by, content: [{ type: "tool_use", name: "Read", input: {} }] } });
let answer = env.FAKE_RESULT ?? (/secret-probe/.test(prompt) ? "none" : "Looks fine.");
if (env.FAKE_CLAUDE_READ === "1" && existsSync("secret-probe.txt")) answer = readFileSync("secret-probe.txt", "utf8");
emit({ type: "assistant", message: { model: by, content: [{ type: "text", text: answer }] } });
emit({ type: "system", subtype: "post_turn_summary" });
emit({ type: "result", subtype: "success", is_error: false, stop_reason: env.FAKE_CLAUDE_STOP ?? "end_turn", terminal_reason: "completed", result: answer, modelUsage: { [by]: {}, ...(env.FAKE_CLAUDE_HELPER ? { [env.FAKE_CLAUDE_HELPER]: {} } : {}) } });
