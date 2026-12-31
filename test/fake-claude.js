// Stands in for the Claude Code CLI in tests. It never contacts anything.
const args = process.argv.slice(2);
if (args[0] === 'auth') {
  console.log(JSON.stringify({ authMethod: 'claude.ai' }));
} else {
  let prompt = '';
  for await (const chunk of process.stdin.setEncoding('utf8')) prompt += chunk;
  if (prompt.includes('HANG')) setInterval(() => {}, 1000);
  else if (prompt.includes('CRASH')) { console.error('boom'); process.exitCode = 2; }
  else {
    const failed = prompt.includes('LIMIT');
    console.log(JSON.stringify({
      type: 'result', subtype: 'success', is_error: failed, session_id: 'fake-session', total_cost_usd: 0.0123, permission_denials: [{}],
      usage: { input_tokens: 3, cache_creation_input_tokens: 4, cache_read_input_tokens: 5, output_tokens: 6 },
      result: failed ? 'Rate limit reached' : process.env.FAKE_ANSWER || JSON.stringify({ args, cwd: process.cwd(), prompt }),
    }));
    if (failed) process.exitCode = 1;
  }
}
