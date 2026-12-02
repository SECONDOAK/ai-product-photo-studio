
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

export type ImageModelId = 'gemini-nano-banana-2.1' | 'gemini-3-pro-image-preview';
export const DEFAULT_IMAGE_MODEL: ImageModelId = 'gemini-nano-banana-2.1';

// Google list prices (USD per generated image, standard tier)
// https://ai.google.dev/gemini-api/docs/pricing
export const MODEL_PRICES_USD: Record<ImageModelId, Record<string, number>> = {
  'gemini-nano-banana-2.1': { '1K': 0.0336, '2K': 0.0504, '4K': 0.113 },
  'gemini-3-pro-image-preview': { '1K': 0.134, '2K': 0.134, '4K': 0.24 },
};
export const USD_TO_SEK = 11;

export const generateProductPhoto = async (
  productImagesBase64: string[],
  referenceImageBase64: string | null,
  textPrompt: string,
  aspectRatio: string,
  resolution: string,
  signal?: AbortSignal,
  apiKey?: string,
  modelId: ImageModelId = DEFAULT_IMAGE_MODEL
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
    modelId: ImageModelId = DEFAULT_IMAGE_MODEL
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
