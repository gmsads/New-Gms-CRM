/** Same contract as claude.js, on OpenAI's Responses API. */
module.exports = async function askOpenAI({ apiKey, model, system, input, schema }) {
  let res;
  let data;
  try {
    res = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model, instructions: system, input, store: false, // don't keep client messages at OpenAI
        reasoning: { effort: 'low' }, max_output_tokens: 4000,
        text: { format: { type: 'json_schema', name: 'reply', strict: true, schema } },
      }),
      signal: AbortSignal.timeout(45000),
    });
    data = await res.json().catch(() => ({}));
  } catch (err) {
    throw new Error(err.name === 'TimeoutError' ? 'ChatGPT took too long to answer.' : 'Could not reach ChatGPT.');
  }
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) throw new Error('ChatGPT did not accept the key.');
    if (res.status === 429) throw new Error('ChatGPT says the usage limit is reached or the account has no credit.');
    throw new Error(`ChatGPT returned an error: ${data?.error?.message || res.status}`.slice(0, 250));
  }
  if (data.status !== 'completed') throw new Error('ChatGPT did not finish its answer.');
  const parts = (data.output || []).filter((o) => o.type === 'message').flatMap((o) => o.content || []);
  if (parts.some((p) => p.type === 'refusal')) throw new Error('ChatGPT declined to answer.');
  return parts.filter((p) => p.type === 'output_text').map((p) => p.text).join('');
};
