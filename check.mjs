const r = await fetch(process.env.LLM_URL, {
  method: 'POST',
  headers: { authorization: `Bearer ${process.env.LLM_KEY}`, 'content-type': 'application/json' },
  body: JSON.stringify({ model: process.env.LLM_MODEL, messages: [{ role: 'user', content: 'Say hello' }] })
});
console.log(r.status, await r.text());