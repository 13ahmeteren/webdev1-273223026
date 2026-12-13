import { ValidationError } from './runs.js';

export async function parseProfilerOutput(rawText, {
  client = fetch,
  apiKey = process.env.GEMINI_API_KEY,
  timeoutMs = 5000
} = {}) {
  if (!apiKey) {
    return fallbackParse(rawText);
  }

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;
    const response = await client(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: `Extract execution runtime in milliseconds (runtimeMs) and power consumption in watts (wattage) from the following log text as JSON with keys runtimeMs and wattage:\n\n${rawText}` }
            ]
          }
        ]
      }),
      signal: AbortSignal.timeout(timeoutMs)
    });

    if (!response || !response.ok) {
      throw new Error(`Model request failed with status ${response?.status}`);
    }

    const data = await response.json();
    const textPart = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!textPart) {
      throw new Error('Invalid model response structure');
    }

    let parsed = null;
    try {
      const cleaned = textPart.replace(/```json\s*([\s\S]*?)\s*```/g, '$1').replace(/```\s*([\s\S]*?)\s*```/g, '$1').trim();
      parsed = JSON.parse(cleaned);
    } catch {
      parsed = fallbackExtractValues(textPart);
    }

    const runtimeMs = Number(parsed?.runtimeMs);
    const wattage = Number(parsed?.wattage);

    if (!Number.isFinite(runtimeMs) || runtimeMs <= 0 || !Number.isFinite(wattage) || wattage <= 0) {
      throw new ValidationError('Extracted runtimeMs and wattage must be finite positive numbers');
    }

    return { runtimeMs, wattage, source: 'model' };
  } catch (err) {
    if (err instanceof ValidationError) {
      throw err;
    }
    return fallbackParse(rawText);
  }
}

function fallbackExtractValues(text) {
  let runtimeMs = NaN;
  let wattage = NaN;

  const rtMatch = text.match(/["']?runtimeMs["']?\s*[:=]\s*(\d+(?:\.\d+)?)/i) ||
                  text.match(/(\d+(?:\.\d+)?)\s*(?:ms|milliseconds|sec|s)/i) ||
                  text.match(/(?:runtime|time|duration)[\s:=]*(\d+(?:\.\d+)?)/i);
  if (rtMatch) runtimeMs = Number(rtMatch[1]);

  const wtMatch = text.match(/["']?wattage["']?\s*[:=]\s*(\d+(?:\.\d+)?)/i) ||
                  text.match(/(\d+(?:\.\d+)?)\s*(?:W|watts|power)/i) ||
                  text.match(/(?:wattage|watts|power)[\s:=]*(\d+(?:\.\d+)?)/i);
  if (wtMatch) wattage = Number(wtMatch[1]);

  if (isNaN(runtimeMs) || isNaN(wattage)) {
    const nums = text.match(/\b\d+(?:\.\d+)?\b/g)?.map(Number) || [];
    if (isNaN(runtimeMs) && nums.length > 0) runtimeMs = nums[0];
    if (isNaN(wattage) && nums.length > 1) wattage = nums[1];
  }

  return { runtimeMs, wattage };
}

function fallbackParse(rawText) {
  const extracted = fallbackExtractValues(rawText);
  const runtimeMs = Number(extracted.runtimeMs);
  const wattage = Number(extracted.wattage);

  if (!Number.isFinite(runtimeMs) || runtimeMs <= 0 || !Number.isFinite(wattage) || wattage <= 0) {
    throw new ValidationError('Fallback failed to extract valid positive runtimeMs and wattage');
  }

  return { runtimeMs, wattage, source: 'fallback' };
}
