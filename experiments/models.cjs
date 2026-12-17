const key = process.env.GEMINI_API_KEY
fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': key } })
  .then((r) => r.json()).then((j) => console.log((j.models ?? []).map((m) => m.name.replace('models/', '')).filter((n) => /gemini/.test(n) && !/image|tts|audio|live|embed|robot|computer/.test(n)).join('\n') || JSON.stringify(j)))
