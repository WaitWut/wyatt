// Which company makes each model. The kit owns this map, not the project, so a
// project cannot meet the different-company rule on paper by relabelling a model.
// A model that matches nothing here is unknown, and review roles refuse unknown models.
//
// Add a line here when a new model family appears. Match the model identifier the
// agent accepts, not a display name.

export const LEAD_COMPANY = "anthropic";

const FAMILIES = [
  [/^(gpt-|o[1-9](-|$)|codex-)/i, "openai"],
  [/^gemini-/i, "google"],
  [/^claude-/i, "anthropic"],
  [/^grok-/i, "xai"],
];

/** Every company the kit knows. */
export const COMPANIES = FAMILIES.map(([, company]) => company);

/** The company behind a model identifier, or null when the kit does not know it. */
export function companyOf(model) {
  if (typeof model !== "string" || !model.trim()) return null;
  const id = model.trim();
  // A model routed automatically ("auto") or through a provider prefix is not pinned.
  if (/^auto$/i.test(id) || id.includes("/")) return null;
  for (const [pattern, company] of FAMILIES) if (pattern.test(id)) return company;
  return null;
}
