import { ValidationError } from './runs.js';

function fallbackExtractValues(text) {
  let runtimeMs = NaN;
  let wattage = NaN;

  const rtMatch =
    text.match(/["']?runtimeMs["']?\s*[:=]\s*(\d+(?:\.\d+)?)/i) ||
    text.match(/(\d+(?:\.\d+)?)\s*(?:ms|milliseconds)/i);
  if (rtMatch) runtimeMs = Number(rtMatch[1]);

  const wtMatch =
    text.match(/["']?wattage["']?\s*[:=]\s*(\d+(?:\.\d+)?)/i) ||
    text.match(/(\d+(?:\.\d+)?)\s*(?:W|watts)\b/i);
  if (wtMatch) wattage = Number(wtMatch[1]);

  return { runtimeMs, wattage };
}

function validateMetrics(runtimeMs, wattage, errorMessage) {
  if (!Number.isFinite(runtimeMs) || runtimeMs <= 0 || !Number.isFinite(wattage) || wattage <= 0) {
    throw new ValidationError(errorMessage);
  }
  return { runtimeMs, wattage };
}

function fallbackParse(rawText) {
  const { runtimeMs, wattage } = fallbackExtractValues(rawText);
  const valid = validateMetrics(
    runtimeMs,
    wattage,
    'Could not extract positive runtime (ms) and power (W) from the profiler log. Enter values manually.'
  );
  return { ...valid, source: 'fallback' };
}

export async function parseProfilerOutput(rawText, options = {}) {
  const client = options.client || fetch;
  const apiKey = options.apiKey !== undefined ? options.apiKey : (process.env.GEMINI_API_KEY || '');
  const timeoutMs = options.timeoutMs || 15000;

  if (!apiKey) {
    return fallbackParse(rawText);
  }

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`;
    const response = await client(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                text: `Extract execution runtime in milliseconds (runtimeMs) and power consumption in watts (wattage) as JSON {"runtimeMs": number, "wattage": number} from this profiler log:\n\n${rawText}`,
              },
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      throw new Error(`Model request failed with status ${response.status}`);
    }

    const data = await response.json();
    let textPart = '';
    try {
      textPart = data.candidates[0].content.parts[0].text;
    } catch {
      textPart = '';
    }
    if (!textPart) {
      throw new Error('Invalid model response structure');
    }

    let parsed;
    try {
      const cleaned = textPart
        .replace(/```json\s*([\s\S]*?)\s*```/g, '$1')
        .replace(/```\s*([\s\S]*?)\s*```/g, '$1')
        .trim();
      parsed = JSON.parse(cleaned);
    } catch {
      parsed = fallbackExtractValues(textPart);
    }

    const valid = validateMetrics(
      Number(parsed.runtimeMs),
      Number(parsed.wattage),
      'Model returned invalid runtime or wattage values.'
    );

    return { ...valid, source: 'model' };
  } catch (err) {
    if (err instanceof ValidationError) {
      throw err;
    }
    console.error('Gemini parse fallback triggered:', err.message);
    return fallbackParse(rawText);
  }
}
