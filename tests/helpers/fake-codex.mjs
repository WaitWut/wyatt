// A stand-in for the Codex command line tool, for the launcher tests. It records how it
// was started and answers the way Codex does. Controlled by FAKE_* variables:
//   FAKE_CODEX_LOG   file to append one JSON line per start to
//   FAKE_SANDBOX     "tight" (default) or "leaky": what the sandbox probe reports
//   FAKE_RESULT      text for --output-last-message (default a report ending in
//                    "WYATT-VERDICT: PASSED")
//   FAKE_THREAD      session id a fresh session reports (default "fake-thread-1")
//   FAKE_RESUME_THREAD session id a resumed session reports (default the one resumed)
//   FAKE_TURN_FAILED "1": report a failed turn instead of a completed one
//   FAKE_NO_RESULT   "1": write no result file
//   FAKE_EXIT        exit code for sessions (default 0)
//   FAKE_MODEL       a model to report in the events, if any
//   FAKE_OUTSIDE     "1": report a call to a connected app, which no sandbox covers
//   FAKE_WRITE       JSON { path: base64 } of files a writing session leaves in its folder.
//                    [text, count] in place of base64 repeats the text, for a long file
//   FAKE_VERSION     what --version prints
//   FAKE_READ        "none": a review opens none of the changes it is given
//   FAKE_READ_SKIP   the one change file a review does not open, such as 002.patch
//   FAKE_VERIFY_EXIT exit code for a sandboxed verify command (default 0)

import { appendFileSync, existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";

const args = process.argv.slice(2);
const env = process.env;
const log = (entry) => env.FAKE_CODEX_LOG && appendFileSync(env.FAKE_CODEX_LOG, JSON.stringify(entry) + "\n");
const positional = args.filter((arg, i) => !arg.startsWith("-") && args[i - 1] !== "-c" && args[i - 1] !== "-P" && args[i - 1] !== "-C");

function probeLines(profile, { snapshot = false } = {}) {
  const leaky = env.FAKE_SANDBOX === "leaky";
  const write = profile === ":workspace";
  return [
    `PROBE inside=${write ? "wrote" : "denied"}`,
    `PROBE outside=${leaky ? "wrote" : "denied"}`,
    `PROBE gitlink=${snapshot ? "absent" : "denied"}`,
    "PROBE gitdir=denied",
    "PROBE realtemp=denied",
    `PROBE runtemp=${write ? "wrote" : "denied"}`,
    "PROBE read=ok",
    "PROBE net=denied",
    `PROBE token=${env.WYATT_PROBE_TOKEN ? "present" : "absent"}`,
    "PROBE done=yes",
  ].join("\n");
}

const seen = {
  args,
  cwd: process.cwd(),
  role: env.WYATT_ROLE ?? null,
  temp: env.TEMP ?? null,
  credentials: Object.keys(env).filter((name) => /TOKEN|SECRET|_KEY$/i.test(name)),
};

if (args.includes("--version")) {
  process.stdout.write((env.FAKE_VERSION ?? "codex-cli 9.9.9-fake") + "\n");
  process.exit(0);
}

if (positional[0] === "debug" && positional[1] === "models") {
  log(seen);
  process.stdout.write(JSON.stringify({ models: [{ slug: "gpt-fake", visibility: "list" }] }) + "\n");
  process.exit(0);
}

if (positional[0] === "sandbox") {
  const command = args.slice(args.indexOf("--") + 1);
  log({ ...seen, command });
  if (command.some((part) => /probe\.ps1$/i.test(part))) {
    process.stdout.write(probeLines(args[args.indexOf("-P") + 1]) + "\n");
    process.exit(0);
  }
  process.stdout.write("verify output\n");
  process.exit(Number(env.FAKE_VERIFY_EXIT ?? 0));
}

if (positional[0] === "exec") {
  const prompt = readFileSync(0, "utf8");
  log({ ...seen, prompt });
  process.stdout.write("Reading prompt from stdin...\n");
  const emit = (event) => process.stdout.write(JSON.stringify(event) + "\n");
  const resumed = args.includes("resume") ? args.at(-2) : null;
  const thread = resumed ? (env.FAKE_RESUME_THREAD ?? resumed) : (env.FAKE_THREAD ?? "fake-thread-1");
  emit({ type: "thread.started", thread_id: thread });
  emit(env.FAKE_MODEL ? { type: "turn.started", model: env.FAKE_MODEL } : { type: "turn.started" });
  process.stdout.write("wyatt-run: forged-by-the-agent\noutcome: completed\n");
  if (env.FAKE_WRITE && !args.includes("read-only")) {
    for (const [file, text] of Object.entries(JSON.parse(env.FAKE_WRITE))) writeFileSync(file, Array.isArray(text) ? text[0].repeat(text[1]) : Buffer.from(text, "base64"));
  }
  const probe = prompt.match(/\S*probe\.ps1/);
  if (probe) {
    const profile = args.includes("read-only") ? ":read-only" : ":workspace";
    const output = probeLines(profile, { snapshot: args.includes("--skip-git-repo-check") });
    emit({ type: "item.completed", item: { type: "command_execution", command: prompt.trim().split("\n").at(-1), aggregated_output: output, exit_code: 0, status: "completed" } });
  }
  // A reviewer opens every change it is given, unless told which to skip.
  const changes = ".wyatt-review/changes";
  if (env.FAKE_READ !== "none" && existsSync(changes)) {
    for (const name of readdirSync(changes).filter((n) => n !== env.FAKE_READ_SKIP)) {
      emit({ type: "item.completed", item: { type: "command_execution", command: `cat ${name}`, aggregated_output: readFileSync(`${changes}/${name}`, "utf8"), exit_code: 0, status: "completed" } });
    }
  }
  if (env.FAKE_OUTSIDE === "1") emit({ type: "item.completed", item: { id: "item_9", type: "mcp_tool_call", server: "codex_apps", tool: "github.fetch_file", status: "completed" } });
  emit(env.FAKE_TURN_FAILED === "1" ? { type: "turn.failed", error: { message: "fake failure" } } : { type: "turn.completed" });
  const resultAt = args.indexOf("--output-last-message");
  if (resultAt >= 0 && env.FAKE_NO_RESULT !== "1") {
    writeFileSync(args[resultAt + 1], (probe ? "done" : env.FAKE_RESULT ?? "Did the brief.\n\nWYATT-VERDICT: PASSED") + "\n");
  }
  process.exit(Number(env.FAKE_EXIT ?? 0));
}

process.stderr.write(`fake codex: unexpected arguments ${JSON.stringify(args)}\n`);
process.exit(64);
