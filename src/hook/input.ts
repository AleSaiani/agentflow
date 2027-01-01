/** Both hosts deliver one JSON object. A partial payload must never drive a job. */
export async function readHookInput(): Promise<Record<string, unknown> | null> {
  const raw = await new Promise<string>((resolve) => {
    let data = "";
    const timer = setTimeout(() => resolve(""), 1000);
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", chunk => { data += chunk; });
    process.stdin.once("error", () => { clearTimeout(timer); resolve(""); });
    process.stdin.once("end", () => { clearTimeout(timer); resolve(data); });
  });
  if (process.env["AGENTFLOW_CHILD"]) return null;
  try {
    const input = JSON.parse(raw);
    if (!input || typeof input !== "object" || Array.isArray(input) ||
        input.agent_id || input.hook_event_name === "SubagentStop") return null;
    return input;
  } catch {
    return null;
  }
}
