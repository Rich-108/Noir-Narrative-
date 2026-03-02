import { GoogleGenAI, Modality } from "@google/genai";

const SYSTEM_PROMPT = `
You are a professional film noir scriptwriter. 

Your Task:
1. Interpret the textures, shadows, and contrast of the provided grayscale image.
2. Listen to the user's voice recording (provided as transcribed text) for the thematic direction (mood, setting, or plot twists).
3. Write a cinematic story based on these inputs.

Guidelines:
- Focus on the visual language of noir: chiaroscuro lighting, dutch angles, rain-slicked streets, and moral ambiguity.
- Use the user's voice input to guide the plot or emotional tone.
- Format the output as a compelling narrative, potentially with script-like elements (scene headings, dialogue) if appropriate, or just a very cinematic prose.
`;

export async function analyzeImage(base64Image: string, mimeType: string, mood?: string) {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error("Gemini API Key is missing");
  }

  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  
  let promptText = SYSTEM_PROMPT;
  if (mood) {
    promptText += `\n\nUser's Voice-Provided Mood/Context: "${mood}"\n`;
  }

  try {
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash-image",
      contents: [
        {
          role: "user",
          parts: [
            {
              text: promptText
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

export async function generateSpeech(text: string, voiceName: string = 'Charon', retries = 2): Promise<{ data: string; mimeType: string }> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error("Gemini API Key is missing");
  }

  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

  // Ensure text is not empty
  if (!text || text.trim().length === 0) {
    throw new Error("Text for speech generation cannot be empty.");
  }

  try {
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash-preview-tts",
      contents: [{ parts: [{ text: text }] }],
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName },
          },
        },
      },
    });

    const candidate = response.candidates?.[0];
    const part = candidate?.content?.parts?.[0];
    
    if (!part || !part.inlineData) {
       console.error("Unexpected response structure:", JSON.stringify(response, null, 2));
       
       // Check if we got text instead (which means the model refused to generate audio)
       if (part?.text) {
         throw new Error(`Model returned text instead of audio: "${part.text.substring(0, 100)}..."`);
       }
       
       if (candidate?.finishReason) {
         throw new Error(`Model finished with reason: ${candidate.finishReason}`);
       }

       throw new Error("Model returned no audio data.");
    }

    const base64Audio = part.inlineData.data;
    // Default to audio/mp3, but if it fails we might want to try wav. 
    // However, the model usually returns MP3.
    const mimeType = part.inlineData.mimeType || 'audio/mp3'; 

    if (!base64Audio) {
      throw new Error("No audio data generated");
    }
    return { data: base64Audio, mimeType };
  } catch (error: any) {
    console.error("Error generating speech:", error);
    
    // Retry on 500 errors or network issues
    if (retries > 0 && (error.message?.includes('500') || error.message?.includes('xhr error') || error.status === 500)) {
      console.log(`Retrying speech generation... (${retries} attempts left)`);
      await new Promise(resolve => setTimeout(resolve, 1500));
      return generateSpeech(text, voiceName, retries - 1);
    }
    
    throw error;
  }
}

export async function transcribeAudio(base64Audio: string, mimeType: string): Promise<string> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error("Gemini API Key is missing");
  }

  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: [
        {
          role: "user",
          parts: [
            {
              text: "Transcribe the following audio exactly as spoken. This is the user describing the mood for a story."
            },
            {
              inlineData: {
                mimeType: mimeType,
                data: base64Audio
              }
            }
          ]
        }
      ]
    });

    return response.text || "No transcription available.";
  } catch (error) {
    console.error("Error transcribing audio:", error);
    throw error;
  }
}
