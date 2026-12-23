const Anthropic = require('@anthropic-ai/sdk');

/** @returns {Promise<string>} the JSON text. Throws an Error with a message an admin can act on. */
module.exports = async function askClaude({ apiKey, model, system, input, schema }) {
  const client = new Anthropic({ apiKey, timeout: 45000, maxRetries: 1 });
  const request = {
    model,
    max_tokens: 4000, // thinking counts towards this, so it is well above the length of a reply
    system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: input }],
    output_config: { effort: 'low', format: { type: 'json_schema', schema } },
  };
  let res;
  try {
    // If the model declines a harmless message by mistake, Anthropic retries it on another model.
    res = model.startsWith('claude-haiku')
      ? await client.messages.create(request)
      : await client.beta.messages.create({ ...request, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' });
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) throw new Error('Claude did not accept the key.');
    if (err instanceof Anthropic.RateLimitError) throw new Error('Claude says the usage limit is reached.');
    if (err instanceof Anthropic.APIConnectionTimeoutError) throw new Error('Claude took too long to answer.');
    if (err instanceof Anthropic.APIConnectionError) throw new Error('Could not reach Claude.');
    if (err instanceof Anthropic.APIError) throw new Error(`Claude returned an error: ${err.message}`.slice(0, 250));
    throw err;
  }
  if (res.stop_reason !== 'end_turn') throw new Error(res.stop_reason === 'refusal' ? 'Claude declined to answer.' : 'Claude did not finish its answer.');
  return res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
};
