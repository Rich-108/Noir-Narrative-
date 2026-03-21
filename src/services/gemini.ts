import { GoogleGenAI } from "@google/genai";

const SYSTEM_PROMPT = `
You are a professional film noir scriptwriter. 

Your Task:
1. Interpret the textures, shadows, and contrast of the provided grayscale image.
2. Write a cinematic story based on these inputs.

Guidelines:
- Focus on the visual language of noir: chiaroscuro lighting, dutch angles, rain-slicked streets, and moral ambiguity.
- Format the output as a compelling narrative, potentially with script-like elements (scene headings, dialogue) if appropriate, or just a very cinematic prose.
`;

export async function analyzeImage(base64Image: string, mimeType: string) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey === '') {
    throw new Error("Gemini API Key is missing or not configured. Please add your GEMINI_API_KEY to the Secrets panel in AI Studio.");
  }

  const ai = new GoogleGenAI({ apiKey });
  
  try {
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: [
        {
          role: "user",
          parts: [
            {
              text: SYSTEM_PROMPT
            },
            {
              inlineData: {
                mimeType: mimeType,
                data: base64Image
              }
            }
          ]
        }
      ]
    });

    return response.text;
  } catch (error) {
    console.error("Error analyzing image:", error);
    throw error;
  }
}


