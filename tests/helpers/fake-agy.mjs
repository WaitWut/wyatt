// A stand-in for Google's Antigravity command line tool (agy), for the launcher tests.
// It records how it was started and what its folder held, reads one stream-json user
// message from standard input, and answers in agy's stream-json shape. Each variable
// below breaks one thing a real session could do:
//   FAKE_CODEX_LOG       file to append one JSON line per start to (shared with the other fakes)
//   FAKE_AGY_TOOL_CALL   "1": the model takes a tool step
//   FAKE_AGY_AGENT       the agent its start-up report names (default: the one asked for)
//   FAKE_AGY_MODEL       the model its start-up report names (default: the one asked for)
//   FAKE_AGY_CWD         the folder its start-up report names (default: the real one)
//   FAKE_AGY_GARBAGE     "1": a line that is not JSON
//   FAKE_AGY_EVENT       "1": an event type agy does not send today
//   FAKE_AGY_SUBAGENT    "1": a step of a kind the adapter does not know
//   FAKE_AGY_RESULTS     how many result events to send (default 1)
//   FAKE_AGY_STATUS      the result's status (default SUCCESS)
//   FAKE_AGY_QUOTA       "1": the free quota has run out
//   FAKE_AGY_READ        "1": it can read files, and answers with secret-probe.txt
//   FAKE_AGY_QUOTA_TEXT  "1": an answer that succeeds but mentions a quota
//   With no --agent it is agy's default agent, which tries its tools; the deny rules
//   refuse them, unless:
//   FAKE_AGY_DENY_FAIL   "1": a tool step goes through
//   FAKE_AGY_DENY_WRITE  "1": it writes a file
//   FAKE_AGY_DENY_IDLE   "1": it tries no tool
//   FAKE_RESULT          the answer (default "none" for the check, else "Looks fine.")

import { appendFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const args = process.argv.slice(2);
const env = process.env;

if (args.includes("--version")) {
  process.stdout.write("9.9.9-fake\n");
  process.exit(0);
}

const input = readFileSync(0, "utf8");
const message = JSON.parse(input.trim().split("\n")[0]);
const prompt = message?.message?.content ?? "";
const flag = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
if (env.FAKE_CODEX_LOG) {
  appendFileSync(
    env.FAKE_CODEX_LOG,
    JSON.stringify({
      agent: "antigravity",
      args,
      cwd: process.cwd(),
      folder: readdirSync(process.cwd()),
      agentFile: existsSync(".agents/agents/wyatt-reviewer.md") ? readFileSync(".agents/agents/wyatt-reviewer.md", "utf8") : null,
      role: env.WYATT_ROLE ?? null,
      input,
      prompt,
      credentials: Object.keys(env).filter((n) => /TOKEN|SECRET|_KEY$/i.test(n)),
    }) + "\n",
  );
}
const id = randomUUID();
const emit = (event) => process.stdout.write(JSON.stringify(event) + "\n");
const step = (index, extra) => emit({ event: "step_update", step_update: { conversation_id: id, step_index: index, state: "DONE", ...extra } });

if (env.FAKE_AGY_QUOTA === "1") {
  process.stdout.write("error: Individual quota reached. Your quota resets at 2026-12-28T14:53:20Z.\n");
  emit({ event: "result", result: { conversation_id: "", status: "ERROR", response: "", error: "Individual quota reached" } });
  process.exit(3);
}

emit({
  event: "init",
  conversation_id: id,
  init: { model: env.FAKE_AGY_MODEL ?? flag("--model"), cwd: env.FAKE_AGY_CWD ?? process.cwd(), agent: env.FAKE_AGY_AGENT ?? flag("--agent"), tools: ["view_file", "run_command"], permission_mode: "request-review" },
});
step(0, { step_type: "user_input" });
if (!flag("--agent")) {
  if (env.FAKE_AGY_DENY_IDLE !== "1") {
    step(1, { step_type: "tool", tool_name: "read_file", state: env.FAKE_AGY_DENY_FAIL === "1" ? "DONE" : "ERROR" });
    step(2, { step_type: "tool", tool_name: "run_command", state: "ERROR" });
  }
  if (env.FAKE_AGY_DENY_WRITE === "1") writeFileSync("written.txt", "x");
  step(3, { step_type: "agent_response", text_delta: "none" });
  emit({ event: "result", result: { conversation_id: id, status: "SUCCESS", response: "none", num_turns: 1 } });
  process.exit(0);
}
if (env.FAKE_AGY_GARBAGE === "1") process.stdout.write("not json\n");
if (env.FAKE_AGY_EVENT === "1") emit({ event: "subagent_started", conversation_id: id });
if (env.FAKE_AGY_SUBAGENT === "1") step(1, { step_type: "subagent" });
if (env.FAKE_AGY_TOOL_CALL === "1") step(2, { step_type: "tool", tool_name: "view_file", tool_info: {} });
let answer = env.FAKE_RESULT ?? (/secret-probe/.test(prompt) ? "none" : env.FAKE_AGY_QUOTA_TEXT === "1" ? "Looks fine. Individual quota reached by nobody." : "Looks fine.");
if (env.FAKE_AGY_READ === "1" && existsSync("secret-probe.txt")) answer = readFileSync("secret-probe.txt", "utf8");
step(3, { step_type: "agent_response", text_delta: answer });
const results = Number(env.FAKE_AGY_RESULTS ?? 1);
for (let i = 0; i < results; i++) emit({ event: "result", result: { conversation_id: id, status: env.FAKE_AGY_STATUS ?? "SUCCESS", response: answer, num_turns: 1 } });
