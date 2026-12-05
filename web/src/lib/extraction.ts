import {
  FIELD_TYPES,
  isValidIsoDate,
  type FormFieldType,
  type FormJsonSchema,
  type JsonSchemaProperty,
} from "./form-schema";

export const DEFAULT_GEMINI_FLASH_MODEL = "gemini-2.5-flash";
export const GEMINI_API_BASE_URL =
  "https://generativelanguage.googleapis.com/v1beta/models";
export const GROQ_API_BASE_URL = "https://api.groq.com/openai/v1";

const PREFERRED_GROQ_MODEL_PATTERNS = [
  /gpt-oss-120b/i,
  /llama-4/i,
  /qwen/i,
  /70b/i,
  /32b/i,
  /gpt-oss-20b/i,
  /8b-instant/i,
];

const EXCLUDED_GROQ_MODEL_PATTERN =
  /whisper|tts|orpheus|guard|safeguard|embed|rerank|vision-preview/i;

export interface ExtractionOptions {
  apiKey?: string;
  model?: string;
  referenceDate?: string;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}

export interface ExtractionResult {
  extractedData: Record<string, string | number | boolean>;
  missingRequired: string[];
  warnings: string[];
  model: string;
}

export class ExtractionError extends Error {
  readonly status: number;

  constructor(message: string, status = 502) {
    super(message);
    this.name = "ExtractionError";
    this.status = status;
  }
}

function inferSchemaFieldType(prop: JsonSchemaProperty): FormFieldType {
  if (prop["x-field-type"] && FIELD_TYPES.includes(prop["x-field-type"])) {
    return prop["x-field-type"];
  }
  if (Array.isArray(prop.enum)) return "enum";
  if (prop.type === "integer") return "integer";
  if (prop.type === "number") return "number";
  if (prop.type === "boolean") return "boolean";
  if (prop.format === "date") return "date";
  return "text";
}

function getOrderedPropertyEntries(
  schema: FormJsonSchema,
): [string, JsonSchemaProperty][] {
  const orderedKeys =
    Array.isArray(schema["x-field-order"]) && schema["x-field-order"].length > 0
      ? schema["x-field-order"].filter((key) =>
          Object.prototype.hasOwnProperty.call(schema.properties, key),
        )
      : Object.keys(schema.properties);

  return orderedKeys.map((key) => [key, schema.properties[key]]);
}

export function buildGeminiExtractionPrompt(
  transcript: string,
  schema: FormJsonSchema,
  referenceDate = new Date().toISOString().slice(0, 10),
): string {
  const requiredSet = new Set(schema.required ?? []);
  const fieldLines = getOrderedPropertyEntries(schema).map(([name, prop]) => {
    const fieldType = inferSchemaFieldType(prop);
    const label = prop.title || name;
    const reqTag = requiredSet.has(name) ? "required" : "optional";
    const details: string[] = [`type=${fieldType}`, reqTag];

    if (fieldType === "enum" && Array.isArray(prop.enum)) {
      details.push(`allowed_values=${JSON.stringify(prop.enum)}`);
    }
    if (typeof prop.minimum === "number") {
      details.push(`min=${prop.minimum}`);
    }
    if (typeof prop.maximum === "number") {
      details.push(`max=${prop.maximum}`);
    }
    if (prop.description) {
      details.push(`note=${JSON.stringify(prop.description)}`);
    }

    return `- "${name}" (${label}): ${details.join(", ")}`;
  });

  return [
    "You are a precise data-extraction engine for VoiceDoc, a business record app in Bangladesh.",
    "Extract structured field values from the user's voice transcript (which may be in Bangla, English, or Banglish).",
    "Return ONLY a single JSON object containing keys from the target form fields below.",
    "",
    "Strict rules:",
    "1. Do NOT invent or guess values that are not stated or clearly implied in the transcript. Set unknown or unmentioned fields to null.",
    "2. Convert Bangla digits (০১২৩৪৫৬৭৮৯) and spoken Bangla/English number words into standard Western numbers for integer and number fields.",
    "3. For enum fields, map the meaning (e.g., Bangla/Banglish equivalents) to the exact matching string from allowed_values, or null if unclear.",
    `4. For date fields, output ISO YYYY-MM-DD format. Resolve relative dates like "today" / "আজকে" or "yesterday" / "গতকাল" using reference date ${referenceDate}.`,
    "5. For boolean fields, return true or false, or null if not mentioned.",
    "6. Preserve Bangla or English names and locations cleanly without adding commentary.",
    "",
    `Form title: ${schema.title || "Untitled Form"}`,
    "Target fields:",
    ...fieldLines,
    "",
    "Transcript:",
    `"""${transcript.trim()}"""`,
  ].join("\n");
}

function parseJsonObjectText(rawText: string): Record<string, unknown> {
  const withoutFences = rawText
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const firstBrace = withoutFences.indexOf("{");
  const lastBrace = withoutFences.lastIndexOf("}");
  const cleaned =
    firstBrace !== -1 && lastBrace > firstBrace
      ? withoutFences.slice(firstBrace, lastBrace + 1)
      : withoutFences;

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new ExtractionError(
      "Could not parse structured JSON from extraction response.",
      502,
    );
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new ExtractionError(
      "Extraction output was not a JSON object.",
      502,
    );
  }

  return parsed as Record<string, unknown>;
}

export function parseGeminiResponseJson(
  apiResponse: unknown,
): Record<string, unknown> {
  if (
    typeof apiResponse !== "object" ||
    apiResponse === null ||
    Array.isArray(apiResponse)
  ) {
    throw new ExtractionError("Unexpected response from Gemini API.", 502);
  }

  const root = apiResponse as Record<string, unknown>;
  const candidates = Array.isArray(root.candidates) ? root.candidates : [];
  const firstCandidate =
    typeof candidates[0] === "object" && candidates[0] !== null
      ? (candidates[0] as Record<string, unknown>)
      : null;
  const content =
    firstCandidate &&
    typeof firstCandidate.content === "object" &&
    firstCandidate.content !== null
      ? (firstCandidate.content as Record<string, unknown>)
      : null;
  const parts = content && Array.isArray(content.parts) ? content.parts : [];

  const rawText = parts
    .map((part) =>
      typeof part === "object" &&
      part !== null &&
      typeof (part as Record<string, unknown>).text === "string"
        ? ((part as Record<string, unknown>).text as string)
        : "",
    )
    .join("")
    .trim();

  if (!rawText) {
    throw new ExtractionError(
      "Gemini returned an empty extraction response.",
      502,
    );
  }

  return parseJsonObjectText(rawText);
}

export function sanitizeExtractedValues(
  schema: FormJsonSchema,
  rawExtracted: Record<string, unknown>,
): Pick<ExtractionResult, "extractedData" | "missingRequired" | "warnings"> {
  const extractedData: Record<string, string | number | boolean> = {};
  const warnings: string[] = [];
  const requiredSet = new Set(schema.required ?? []);

  for (const [name, prop] of Object.entries(schema.properties)) {
    const rawValue = rawExtracted[name];
    if (rawValue === undefined || rawValue === null) {
      continue;
    }

    const fieldType = inferSchemaFieldType(prop);
    const label = prop.title || name;

    switch (fieldType) {
      case "text":
      case "location": {
        const text =
          typeof rawValue === "string"
            ? rawValue.trim()
            : typeof rawValue === "number"
              ? String(rawValue)
              : "";
        if (text.length > 0) {
          extractedData[name] = text;
        }
        break;
      }

      case "integer": {
        const parsed =
          typeof rawValue === "number"
            ? rawValue
            : typeof rawValue === "string" && rawValue.trim() !== ""
              ? Number(rawValue.trim())
              : Number.NaN;

        if (!Number.isInteger(parsed) || !Number.isSafeInteger(parsed)) {
          warnings.push(`Ignored non-integer value for ${label}.`);
          break;
        }
        if (typeof prop.minimum === "number" && parsed < prop.minimum) {
          warnings.push(
            `Ignored ${label} (${parsed}): must be at least ${prop.minimum}.`,
          );
          break;
        }
        if (typeof prop.maximum === "number" && parsed > prop.maximum) {
          warnings.push(
            `Ignored ${label} (${parsed}): must be at most ${prop.maximum}.`,
          );
          break;
        }
        extractedData[name] = parsed;
        break;
      }

      case "number": {
        const parsed =
          typeof rawValue === "number"
            ? rawValue
            : typeof rawValue === "string" && rawValue.trim() !== ""
              ? Number(rawValue.trim())
              : Number.NaN;

        if (!Number.isFinite(parsed)) {
          warnings.push(`Ignored invalid number for ${label}.`);
          break;
        }
        if (typeof prop.minimum === "number" && parsed < prop.minimum) {
          warnings.push(
            `Ignored ${label} (${parsed}): must be at least ${prop.minimum}.`,
          );
          break;
        }
        if (typeof prop.maximum === "number" && parsed > prop.maximum) {
          warnings.push(
            `Ignored ${label} (${parsed}): must be at most ${prop.maximum}.`,
          );
          break;
        }
        extractedData[name] = parsed;
        break;
      }

      case "boolean": {
        if (typeof rawValue === "boolean") {
          extractedData[name] = rawValue;
        } else if (typeof rawValue === "string") {
          const normalized = rawValue.trim().toLowerCase();
          if (normalized === "true" || normalized === "yes") {
            extractedData[name] = true;
          } else if (normalized === "false" || normalized === "no") {
            extractedData[name] = false;
          } else {
            warnings.push(`Ignored unclear boolean value for ${label}.`);
          }
        }
        break;
      }

      case "enum": {
        const choices = prop.enum ?? [];
        if (typeof rawValue !== "string" || rawValue.trim() === "") {
          break;
        }
        const candidate = rawValue.trim();
        const matched = choices.find(
          (choice) =>
            choice === candidate ||
            choice.toLocaleLowerCase() === candidate.toLocaleLowerCase(),
        );
        if (matched) {
          extractedData[name] = matched;
        } else {
          warnings.push(
            `Ignored "${candidate}" for ${label} (not in allowed choices).`,
          );
        }
        break;
      }

      case "date": {
        if (typeof rawValue !== "string" || rawValue.trim() === "") {
          break;
        }
        const candidate = rawValue.trim();
        if (isValidIsoDate(candidate)) {
          extractedData[name] = candidate;
        } else {
          warnings.push(
            `Ignored invalid date "${candidate}" for ${label}.`,
          );
        }
        break;
      }
    }
  }

  const missingRequired: string[] = [];
  for (const reqField of requiredSet) {
    if (!Object.prototype.hasOwnProperty.call(extractedData, reqField)) {
      missingRequired.push(reqField);
    }
  }

  return {
    extractedData,
    missingRequired,
    warnings,
  };
}

function rankGroqModel(id: string): number {
  const index = PREFERRED_GROQ_MODEL_PATTERNS.findIndex((pattern) =>
    pattern.test(id),
  );
  return index === -1 ? PREFERRED_GROQ_MODEL_PATTERNS.length : index;
}

async function discoverGroqChatModels(
  groqApiKey: string,
  timeoutMs: number,
): Promise<string[]> {
  const configured = (process.env.GROQ_EXTRACTION_MODEL ?? "").trim();
  const discovered: string[] = [];

  try {
    const response = await fetch(`${GROQ_API_BASE_URL}/models`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${groqApiKey}`,
      },
      signal: AbortSignal.timeout(Math.min(timeoutMs, 10_000)),
    });

    if (response.ok) {
      const payload = (await response.json().catch(() => null)) as {
        data?: { id?: unknown; active?: unknown }[];
      } | null;

      const models = Array.isArray(payload?.data) ? payload.data : [];
      const activeChatIds = models
        .filter(
          (item): item is { id: string; active?: boolean } =>
            typeof item?.id === "string" &&
            item.active !== false &&
            !EXCLUDED_GROQ_MODEL_PATTERN.test(item.id),
        )
        .map((item) => item.id)
        .sort((a, b) => rankGroqModel(a) - rankGroqModel(b));

      discovered.push(...activeChatIds);
    }
  } catch {
    // Fall back to static candidates below if /models lookup fails.
  }

  const ordered = [
    ...(configured ? [configured] : []),
    ...discovered,
    "llama-3.1-8b-instant",
    "openai/gpt-oss-20b",
    "qwen/qwen3-32b",
  ];

  return Array.from(new Set(ordered)).slice(0, 4);
}

async function callGroqChatCompletion(
  prompt: string,
  groqApiKey: string,
  model: string,
  useJsonObjectMode: boolean,
  timeoutMs: number,
): Promise<Response> {
  const body: Record<string, unknown> = {
    model,
    temperature: 0,
    messages: [
      {
        role: "system",
        content:
          "You extract structured JSON fields from Bangla, English, or Banglish business voice transcripts. Output ONLY a raw JSON object with no markdown or extra text.",
      },
      {
        role: "user",
        content: prompt,
      },
    ],
  };

  if (useJsonObjectMode) {
    body.response_format = { type: "json_object" };
  }

  return fetch(`${GROQ_API_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${groqApiKey}`,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
}

async function extractWithGroqFallback(
  prompt: string,
  schema: FormJsonSchema,
  groqApiKey: string,
  timeoutMs: number,
): Promise<ExtractionResult> {
  const candidateModels = await discoverGroqChatModels(groqApiKey, timeoutMs);

  let lastStatus = 502;

  for (const model of candidateModels) {
    for (const useJsonObjectMode of [true, false]) {
      let response: Response;
      try {
        response = await callGroqChatCompletion(
          prompt,
          groqApiKey,
          model,
          useJsonObjectMode,
          timeoutMs,
        );
      } catch (error) {
        if (error instanceof Error && error.name === "TimeoutError") {
          throw new ExtractionError(
            "Field extraction timed out. Please try again.",
            504,
          );
        }
        throw new ExtractionError("Could not reach extraction service.", 502);
      }

      if (response.ok) {
        const payload = (await response.json().catch(() => null)) as {
          choices?: { message?: { content?: string } }[];
        } | null;
        const rawText = payload?.choices?.[0]?.message?.content?.trim() ?? "";
        if (!rawText) {
          throw new ExtractionError(
            "Extraction model returned an empty response.",
            502,
          );
        }

        const rawExtracted = parseJsonObjectText(rawText);
        const sanitized = sanitizeExtractedValues(schema, rawExtracted);

        return {
          ...sanitized,
          model,
        };
      }

      lastStatus = response.status;
      const errText = await response.text().catch(() => "");
      console.error(
        `[VoiceDoc extraction] Groq attempt failed (model=${model}, jsonMode=${useJsonObjectMode}, status=${response.status}): ${errText.slice(0, 300)}`,
      );

      if (
        response.status === 401 ||
        response.status === 403 ||
        response.status === 429
      ) {
        if (lastStatus === 429) {
          throw new ExtractionError(
            "Extraction rate limit reached. Please wait a moment and retry.",
            429,
          );
        }
        throw new ExtractionError(
          "Extraction service authentication failed.",
          502,
        );
      }

      if (
        response.status === 404 ||
        errText.includes("model_not_found") ||
        errText.includes("does not exist")
      ) {
        break;
      }
    }
  }

  throw new ExtractionError(
    "Extraction service failed to process the transcript.",
    502,
  );
}

export async function extractFieldsWithGemini(
  transcript: string,
  schema: FormJsonSchema,
  options: ExtractionOptions = {},
): Promise<ExtractionResult> {
  const cleanedTranscript = transcript.trim();
  if (!cleanedTranscript) {
    throw new ExtractionError(
      "Transcript text is required for field extraction.",
      400,
    );
  }

  const apiKey = (options.apiKey ?? process.env.GEMINI_API_KEY ?? "").trim();
  const groqApiKey = !options.fetchFn
    ? (process.env.GROQ_API_KEY ?? "").trim()
    : "";

  if (!apiKey && !groqApiKey) {
    throw new ExtractionError(
      "Extraction service is not configured on the server.",
      500,
    );
  }

  const prompt = buildGeminiExtractionPrompt(
    cleanedTranscript,
    schema,
    options.referenceDate,
  );
  const timeoutMs = options.timeoutMs ?? 25_000;

  if (!apiKey && groqApiKey) {
    return extractWithGroqFallback(prompt, schema, groqApiKey, timeoutMs);
  }

  const model = (
    options.model ??
    process.env.GEMINI_MODEL ??
    DEFAULT_GEMINI_FLASH_MODEL
  ).trim();

  const fetchImpl = options.fetchFn ?? fetch;
  const endpoint = `${GEMINI_API_BASE_URL}/${encodeURIComponent(model)}:generateContent`;

  let response: Response;
  try {
    response = await fetchImpl(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [{ text: prompt }],
          },
        ],
        generationConfig: {
          temperature: 0,
          responseMimeType: "application/json",
        },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new ExtractionError(
        "Field extraction timed out. Please try again.",
        504,
      );
    }
    throw new ExtractionError("Could not reach extraction service.", 502);
  }

  if (!response.ok) {
    if ((response.status === 401 || response.status === 403) && groqApiKey) {
      return extractWithGroqFallback(prompt, schema, groqApiKey, timeoutMs);
    }
    if (response.status === 429) {
      throw new ExtractionError(
        "Extraction rate limit reached. Please wait a moment and retry.",
        429,
      );
    }
    if (response.status === 401 || response.status === 403) {
      throw new ExtractionError(
        "Extraction service authentication failed.",
        502,
      );
    }
    throw new ExtractionError(
      "Extraction service failed to process the transcript.",
      502,
    );
  }

  const payload = await response.json().catch(() => null);
  const rawExtracted = parseGeminiResponseJson(payload);
  const sanitized = sanitizeExtractedValues(schema, rawExtracted);

  return {
    ...sanitized,
    model,
  };
}