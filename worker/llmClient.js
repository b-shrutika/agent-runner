const config = require('../shared/config');

class LlmClient {
  static async ask(prompt, { expectJson = false } = {}) {
    if (config.LLM_MODE === 'gemini') return LlmClient.askGemini(prompt, expectJson);
    return LlmClient.askMock(prompt, expectJson);
  }

  static async askMock(prompt, expectJson) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    if (expectJson) {
      if (Math.random() < 0.3) return 'Sure! Here is the summary you asked for.';
      return JSON.stringify({ summary: `mock summary of: ${prompt.slice(0, 60)}` });
    }
    return `mock answer to: ${prompt.slice(0, 60)}`;
  }

  static async askGemini(prompt, expectJson) {
    if (!config.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY is not set');

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${config.LLM_MODEL}:generateContent`;

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-goog-api-key': config.GEMINI_API_KEY
      },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          maxOutputTokens: 2000,
          thinkingConfig: { thinkingLevel: 'low' },
          ...(expectJson && { responseMimeType: 'application/json' })
        }
      })
    });

    if (!res.ok) throw new Error(`llm request failed with status ${res.status}: ${await res.text()}`);

    const data = await res.json();
    const text = (data.candidates?.[0]?.content?.parts ?? [])
      .filter((part) => part.text && !part.thought)
      .map((part) => part.text)
      .join('');

    if (!text) throw new Error(`llm returned no text: ${data.candidates?.[0]?.finishReason}`);
    return text;
  }
}

module.exports = LlmClient;