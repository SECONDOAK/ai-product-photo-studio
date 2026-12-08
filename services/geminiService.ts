
import { accessToken } from './auth';

const PROXY_URL = process.env.GEMINI_PROXY_URL || 'https://gemini-proxy.ekdahl-simon.workers.dev';
const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

interface GeminiPart {
  text?: string;
  inlineData?: { data: string; mimeType: string };
}

interface GeminiResponse {
  candidates?: Array<{
    content?: { parts?: GeminiPart[] };
    finishReason?: string;
  }>;
  usageMetadata?: { candidatesTokenCount?: number };
  error?: { message: string; code: number };
}

/**
 * Calls Gemini API with retry logic.
 * If apiKey is provided, calls Google directly with the user's key.
 * Otherwise, calls through the Cloudflare proxy (which has its own key).
 */
const generateWithRetry = async (
  model: string,
  contents: unknown,
  config?: unknown,
  signal?: AbortSignal,
  apiKey?: string
): Promise<GeminiResponse> => {
  let retries = 0;
  const maxRetries = 5;
  const initialDelay = 3000;

  while (true) {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    let response: Response;

    if (apiKey) {
      // Direct call to Google with user's own API key
      const url = `${GEMINI_API_BASE}/${model}:generateContent?key=${apiKey}`;
      const payload: Record<string, unknown> = {
        contents: Array.isArray(contents) ? contents : [contents],
      };
      if (config) {
        payload.generationConfig = config;
      }
      response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal,
      });
    } else {
      // Call through Cloudflare proxy (no key needed). Signed in, the proxy
      // checks the account and lifts the free-tier limits.
      const token = await accessToken();
      response = await fetch(PROXY_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Secondoak-App': 'shotlab',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ model, contents, config }),
        signal,
      });
    }

    const data: GeminiResponse = await response.json();

    if (response.ok) return data;

    if (retries >= maxRetries) {
      throw new Error(data.error?.message || `API error: ${response.status}`);
    }

    const isOverloaded = response.status === 503 || response.status === 429;

    if (isOverloaded) {
      retries++;
      const delay = initialDelay * Math.pow(2, retries - 1);
      console.warn(`Model overloaded (${response.status}). Retrying in ${delay}ms... (${retries}/${maxRetries})`);
      await wait(delay);
      continue;
    }

    throw new Error(data.error?.message || `API error: ${response.status}`);
  }
};

// Utility to convert base64 data URL to a Part object
const fileToGenerativePart = (base64: string): GeminiPart => {
  const mimeType = base64.substring(5, base64.indexOf(';'));
  const data = base64.substring(base64.indexOf(',') + 1);
  return {
    inlineData: {
      data,
      mimeType,
    },
  };
};

export type ImageModelId = 'gemini-nano-banana-3' | 'gemini-3-pro-image-preview';
export const DEFAULT_IMAGE_MODEL: ImageModelId = 'gemini-nano-banana-3';

// Google list prices (USD per generated image, standard tier)
// https://ai.google.dev/gemini-api/docs/pricing
export const MODEL_PRICES_USD: Record<ImageModelId, Record<string, number>> = {
  'gemini-nano-banana-3': { '1K': 0.0336, '2K': 0.0504, '4K': 0.113 },
  'gemini-3-pro-image-preview': { '1K': 0.134, '2K': 0.134, '4K': 0.24 },
};
export const USD_TO_SEK = 11;

/** Image options only some models support. */
export interface ImageOptions {
  /** Nano Banana 3 only: real alpha channel instead of a backdrop (PNG out). */
  background?: 'transparent';
}

// What each model can do beyond plain generation
export const MODEL_FEATURES: Record<ImageModelId, { transparent: boolean }> = {
  'gemini-nano-banana-3': { transparent: true },
  'gemini-3-pro-image-preview': { transparent: false },
};

export const generateProductPhoto = async (
  productImagesBase64: string[],
  referenceImageBase64: string | null,
  textPrompt: string,
  aspectRatio: string,
  resolution: string,
  signal?: AbortSignal,
  apiKey?: string,
  modelId: ImageModelId = DEFAULT_IMAGE_MODEL,
  options: ImageOptions = {}
): Promise<string> => {

    const parts: GeminiPart[] = [];

    productImagesBase64.forEach(imgBase64 => {
      parts.push(fileToGenerativePart(imgBase64));
    });

    if (referenceImageBase64) {
        parts.push(fileToGenerativePart(referenceImageBase64));
    }

    parts.push({ text: textPrompt });

    const isHighRes = resolution === '2K' || resolution === '4K';
    const model = modelId;

    const config: any = {
        imageConfig: {
            aspectRatio: aspectRatio,
        }
    };

    if (isHighRes) {
        config.imageConfig.imageSize = resolution;
    }

    if (options.background && MODEL_FEATURES[model].transparent) {
        config.imageConfig.background = options.background;
    }

    try {
        const response = await generateWithRetry(
          model,
          { parts },
          config,
          signal,
          apiKey
        );

        const candidate = response.candidates?.[0];
        if (candidate?.content?.parts) {
            for (const part of candidate.content.parts) {
                if (part.inlineData) {
                    const base64ImageBytes: string = part.inlineData.data;
                    const mimeType = part.inlineData.mimeType;
                    return `data:${mimeType};base64,${base64ImageBytes}`;
                }
            }
        }

        let errorMessage = 'No image was generated.';
        if (candidate?.finishReason) {
             errorMessage += ` Finish reason: ${candidate.finishReason}`;
        } else if (!response.candidates || response.candidates.length === 0) {
             errorMessage += ' No candidates returned.';
        }

        console.error("Gemini response missing image data:", response);
        throw new Error(errorMessage);

    } catch (error: any) {
        if (error.name === 'AbortError') {
            throw error;
        }

        console.error("Error generating image with Gemini:", error);

        const errorString = error?.message || String(error);

        if (errorString.includes('API key')) {
          throw new Error('There was an issue with your API Key. Please ensure it is valid and has billing enabled.');
        }

        if (errorString.includes('503') || errorString.includes('overloaded') || errorString.includes('UNAVAILABLE')) {
          throw new Error('The AI model is currently overloaded due to high demand. Please try again in a few minutes.');
        }

        if (errorString.includes('No image was generated') || errorString.includes('Finish reason')) {
          throw error;
        }

        throw new Error("Failed to generate product photo. The service might be temporarily unavailable.");
    }
};

export const retouchImage = async (
    imageBase64: string,
    retouchPrompt: string,
    aspectRatio: string,
    resolution: string,
    maskImageBase64?: string,
    referenceImageBase64?: string,
    signal?: AbortSignal,
    apiKey?: string,
    modelId: ImageModelId = DEFAULT_IMAGE_MODEL,
    options: ImageOptions = {}
  ): Promise<string> => {

    let finalPrompt = `Apply this edit to the FIRST image provided: ${retouchPrompt}. Do not change the product itself, only apply the requested stylistic adjustment. Maintain the original aspect ratio.`;

    const parts: GeminiPart[] = [
      fileToGenerativePart(imageBase64),
    ];

    if (maskImageBase64) {
        parts.push(fileToGenerativePart(maskImageBase64));
        finalPrompt += " The second image provided is a black and white mask. The white areas in the mask indicate exactly where you should apply the edit. Do not edit the black areas.";
    }

    if (referenceImageBase64) {
        parts.push(fileToGenerativePart(referenceImageBase64));
        finalPrompt += " The LAST image provided is a visual reference. You MUST use the content or style of this reference image to guide the edit requested.";
    }

    parts.push({ text: finalPrompt });

    const isHighRes = resolution === '2K' || resolution === '4K';
    const model = modelId;

    const config: any = {
        imageConfig: {
            aspectRatio: aspectRatio,
        }
    };

    if (isHighRes) {
        config.imageConfig.imageSize = resolution;
    }

    if (options.background && MODEL_FEATURES[model].transparent) {
        config.imageConfig.background = options.background;
    }

    try {
      const response = await generateWithRetry(
        model,
        { parts },
        config,
        signal,
        apiKey
      );

      const candidate = response.candidates?.[0];
      if (candidate?.content?.parts) {
          for (const part of candidate.content.parts) {
              if (part.inlineData) {
                  const base64ImageBytes: string = part.inlineData.data;
                  const mimeType = part.inlineData.mimeType;
                  return `data:${mimeType};base64,${base64ImageBytes}`;
              }
          }
      }

      let errorMessage = 'No image was generated during retouch.';
      if (candidate?.finishReason) {
           errorMessage += ` Finish reason: ${candidate.finishReason}`;
      } else if (!response.candidates || response.candidates.length === 0) {
           errorMessage += ' No candidates returned.';
      }

      console.error("Gemini retouch response missing image data:", response);
      throw new Error(errorMessage);

    } catch (error: any) {
      if (error.name === 'AbortError') {
          throw error;
      }

      console.error("Error retouching image with Gemini:", error);

      const errorString = error?.message || String(error);

      if (errorString.includes('API key')) {
        throw new Error('There was an issue with your API Key.');
      }

      if (errorString.includes('503') || errorString.includes('overloaded') || errorString.includes('UNAVAILABLE')) {
        throw new Error('The AI model is busy. Please try your retouch again in a moment.');
      }

      if (errorString.includes('No image was generated') || errorString.includes('Finish reason')) {
        throw error;
      }

      throw new Error("Failed to retouch photo. Please try again later.");
    }
  };

// ---------------------------------------------------------------------------
// Image tools: Nano Banana 3 features that work on the current image,
// whichever model made it. Billed per output token.

export const TOOLS_MODEL: ImageModelId = 'gemini-nano-banana-3';
const TOOLS_USD_PER_TOKEN = 30 / 1_000_000;
// Typical output for a 1K image (layers return 3–6 of these)
export const TOOL_TOKENS_1K = 1120;
export const UPSCALE_4K_USD = 0.113;
export const toolCostSek = (usd: number) => usd * USD_TO_SEK;
export const tokensToUsd = (tokens: number) => tokens * TOOLS_USD_PER_TOKEN;

export interface ToolResult {
  images: string[];
  costUsd: number;
}

const runImageTool = async (
  parts: GeminiPart[],
  config: unknown,
  signal?: AbortSignal,
  apiKey?: string
): Promise<ToolResult> => {
  try {
    const response = await generateWithRetry(TOOLS_MODEL, { parts }, config, signal, apiKey);
    const candidate = response.candidates?.[0];
    const images = (candidate?.content?.parts ?? [])
      .filter(p => p.inlineData)
      .map(p => `data:${p.inlineData!.mimeType};base64,${p.inlineData!.data}`);
    if (!images.length) {
      throw new Error(`No image was returned.${candidate?.finishReason ? ` Finish reason: ${candidate.finishReason}` : ''}`);
    }
    return { images, costUsd: tokensToUsd(response.usageMetadata?.candidatesTokenCount ?? 0) };
  } catch (error: any) {
    if (error.name === 'AbortError') throw error;
    const msg = error?.message || String(error);
    if (/503|overloaded|UNAVAILABLE/.test(msg)) throw new Error('The AI model is busy. Please try again in a moment.');
    throw new Error(msg);
  }
};

/** Size preset matching an image's longest side, so a tool keeps its resolution. */
export const sizeForImage = (longestSide: number): '1K' | '2K' | '4K' =>
  longestSide >= 3000 ? '4K' : longestSide >= 1500 ? '2K' : '1K';

/** The main product, cut out on a transparent background (PNG). */
export const cutOutProduct = (
  imageBase64: string,
  longestSide: number,
  signal?: AbortSignal,
  apiKey?: string
) => {
  const size = sizeForImage(longestSide);
  return runImageTool(
    [
      fileToGenerativePart(imageBase64),
      { text: 'Cut out the main product from this image on a transparent background. Keep the product exactly as it is: same shape, colors, materials, details and lighting. Remove everything else, including the surface it stands on.' },
    ],
    { imageConfig: { background: 'transparent', ...(size !== '1K' ? { imageSize: size } : {}) } },
    signal,
    apiKey
  );
};

/** Splits an image into 3–6 full-size layers: the filled-in background first, then transparent objects. */
export const splitIntoLayers = (imageBase64: string, signal?: AbortSignal, apiKey?: string) =>
  runImageTool(
    [fileToGenerativePart(imageBase64), { text: 'Decompose the layers in this image.' }],
    { imageConfig: {} },
    signal,
    apiKey
  );

/** The same image at 4K. Takes no prompt, so nothing in the picture changes. */
export const upscaleImage = (imageBase64: string, signal?: AbortSignal, apiKey?: string) =>
  runImageTool(
    [fileToGenerativePart(imageBase64)],
    { imageConfig: { task: 'UPSCALE', imageSize: '4K' } },
    signal,
    apiKey
  );
