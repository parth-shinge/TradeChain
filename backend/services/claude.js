const { GoogleGenAI } = require('@google/genai');

const VALID_SEVERITIES = new Set(['HIGH', 'MEDIUM', 'LOW']);

/**
 * Strip optional markdown code fences around JSON output.
 * @param {string} text
 * @returns {string}
 */
function stripCodeFences(text) {
  let cleaned = String(text || '').trim();
  const fenceMatch = cleaned.match(/^```(?:json)?\s*\r?\n?([\s\S]*?)\r?\n?```$/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }
  return cleaned;
}

/**
 * Parse and validate Claude's anomaly detection JSON response.
 * Expected shape:
 * {
 *   "alerts": [
 *     {
 *       "severity": "HIGH" | "MEDIUM" | "LOW",
 *       "title": "...",
 *       "explanation": "...",
 *       "order_codes": ["..."]
 *     }
 *   ]
 * }
 * @param {string} rawText
 * @returns {{ alerts: Array<{ severity: string, title: string, explanation: string, order_codes: string[] }> }}
 */
function parseAndValidateAnomalyResponse(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    throw new Error('Empty AI response');
  }

  const cleaned = stripCodeFences(rawText);
  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    throw new Error(`Invalid JSON from AI: ${err.message}`);
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('AI response must be a JSON object');
  }

  if (!Array.isArray(parsed.alerts)) {
    throw new Error('AI response must contain an alerts array');
  }

  const validatedAlerts = parsed.alerts.slice(0, 5).map((item, idx) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error(`Alert at index ${idx} must be an object`);
    }
    if (typeof item.severity !== 'string' || !VALID_SEVERITIES.has(item.severity)) {
      throw new Error(`Alert at index ${idx} has invalid severity`);
    }
    if (typeof item.title !== 'string' || !item.title.trim()) {
      throw new Error(`Alert at index ${idx} has invalid title`);
    }
    if (typeof item.explanation !== 'string' || !item.explanation.trim()) {
      throw new Error(`Alert at index ${idx} has invalid explanation`);
    }
    if (!Array.isArray(item.order_codes) || !item.order_codes.every((c) => typeof c === 'string')) {
      throw new Error(`Alert at index ${idx} has invalid order_codes`);
    }

    return {
      severity: item.severity,
      title: item.title.trim(),
      explanation: item.explanation.trim(),
      order_codes: item.order_codes.map((c) => c.trim()).filter(Boolean),
    };
  });

  return { alerts: validatedAlerts };
}

/**
 * Detect anomalies in supply chain data using the Google Gemini API.
 * @param {object} summary - Compact, sanitized supply chain summary from DB
 * @returns {Promise<{ alerts: Array, tokensUsed: number, model: string }>}
 */
async function anomalyDetection(summary) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    const err = new Error('AI not configured');
    err.statusCode = 503;
    throw err;
  }

  const model = (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();
  const client = new GoogleGenAI({
    apiKey: apiKey.trim(),
    httpOptions: { timeout: 30000 },
  });

  const systemPrompt = [
    'You are a pharmaceutical supply chain anomaly analyst for TradeChain.',
    'Analyze the provided compact database summary and identify real operational anomalies (dispute spikes, cold-chain breaches, quantity mismatches, stuck orders).',
    'Return ONLY valid JSON matching this exact schema (no prose, no markdown):',
    '{"alerts":[{"severity":"HIGH|MEDIUM|LOW","title":"...","explanation":"...","order_codes":["..."]}]}',
    'Rules:',
    '- Return at most 5 alerts.',
    '- Ground every alert strictly in the supplied data.',
    '- Never invent or guess order codes; only include order_codes that appear in the supplied recent_flagged_orders.',
    '- If nothing looks anomalous, return {"alerts":[{"severity":"LOW","title":"No anomalies detected","explanation":"All monitored supply chain metrics appear within normal parameters based on the supplied data.","order_codes":[]}]}.',
  ].join('\n');

  const userPrompt = `Supply chain summary:\n${JSON.stringify(summary)}`;

  let response;
  try {
    response = await client.models.generateContent({
      model,
      contents: userPrompt,
      config: {
        systemInstruction: systemPrompt,
        responseMimeType: 'application/json',
        maxOutputTokens: 4096,
      },
    });
  } catch (err) {
    const status = err?.status ?? err?.statusCode;
    if (status === 429) {
      const rateErr = new Error('AI rate limit reached, try again in a minute');
      rateErr.statusCode = 429;
      rateErr.cause = err;
      throw rateErr;
    }
    const apiErr = new Error('AI analysis unavailable');
    apiErr.statusCode = 502;
    apiErr.cause = err;
    throw apiErr;
  }

  const text = typeof response?.text === 'string' ? response.text : '';

  let parsed;
  try {
    parsed = parseAndValidateAnomalyResponse(text);
  } catch (err) {
    const parseErr = new Error('AI analysis unavailable');
    parseErr.statusCode = 502;
    parseErr.cause = err;
    throw parseErr;
  }

  const usage = response?.usageMetadata;
  const tokensUsed = usage
    ? usage.totalTokenCount ?? ((usage.promptTokenCount || 0) + (usage.candidatesTokenCount || 0))
    : 0;

  return {
    alerts: parsed.alerts,
    tokensUsed,
    model,
  };
}

/**
 * Generate route performance summary.
 * @param {object} data - Route data
 * @returns {Promise<object>}
 */
async function routeSummary(data) {
  return {
    status: "mock",
    summary: {
      period: "Last 7 days",
      routes: [
        {
          from: "SAP-200001 (Pune CFA)",
          to: "SAP-310001 (Pune Region Dist.)",
          totalOrders: 12,
          deliveredOnTime: 10,
          avgDeliveryHours: 18.5,
          disputeRate: "8.3%",
          tempComplianceRate: "91.7%",
        },
        {
          from: "SAP-310001 (Pune Region Dist.)",
          to: "SAP-410001 (Pune City Stockist)",
          totalOrders: 8,
          deliveredOnTime: 7,
          avgDeliveryHours: 6.2,
          disputeRate: "12.5%",
          tempComplianceRate: "100%",
        },
      ],
    },
    generatedAt: new Date().toISOString(),
    note: "PLACEHOLDER — will use Google Gemini API in Phase 6",
  };
}

/**
 * Predict expiry risk for batches.
 * @param {object} data - Batch data
 * @returns {Promise<object>}
 */
async function expiryRisk(data) {
  return {
    status: "mock",
    alerts: [
      {
        severity: "CRITICAL",
        batchNumber: "PAR2026B",
        drugName: "Paracetamol 500mg",
        unitsRemaining: 150,
        expiresIn: "18 days",
        currentLocation: "Distributor SAP-310002",
        recommendation: "Immediate dispatch or initiate recall procedure",
      },
      {
        severity: "WARNING",
        batchNumber: "COV2026A",
        drugName: "Covishield 0.5ml",
        unitsRemaining: 200,
        expiresIn: "45 days",
        currentLocation: "Stockist SAP-410003",
        recommendation: "Prioritize distribution to pharmacies with high demand",
      },
    ],
    generatedAt: new Date().toISOString(),
    note: "PLACEHOLDER — will use Google Gemini API in Phase 6",
  };
}

/**
 * Generate demand forecast for drugs.
 * @param {object} data - Historical order data
 * @returns {Promise<object>}
 */
async function demandForecast(data) {
  return {
    status: "mock",
    forecast: {
      period: "Next 30 days",
      predictions: [
        {
          materialSapCode: "5001001",
          drugName: "Covishield 0.5ml",
          predictedDemand: 5000,
          confidence: "82%",
          trend: "STABLE",
          seasonalFactor: "Vaccination drive expected in October",
        },
        {
          materialSapCode: "5001010",
          drugName: "Paracetamol 500mg",
          predictedDemand: 25000,
          confidence: "91%",
          trend: "INCREASING",
          seasonalFactor: "Monsoon season — flu cases rising",
        },
      ],
    },
    generatedAt: new Date().toISOString(),
    note: "PLACEHOLDER — will use Google Gemini API in Phase 6",
  };
}

module.exports = {
  anomalyDetection,
  parseAndValidateAnomalyResponse,
  routeSummary,
  expiryRisk,
  demandForecast,
};
