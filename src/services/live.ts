import { GoogleGenAI, LiveServerMessage, Modality } from "@google/genai";

export class LiveClient {
  private sessionPromise: Promise<any> | null = null;
  private audioContext: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private audioWorkletNode: AudioWorkletNode | null = null;
  private isConnected: boolean = false;
  private onAudioData: (base64Audio: string) => void;
  private onStatusChange: (status: string) => void;

  constructor(onAudioData: (base64Audio: string) => void, onStatusChange: (status: string) => void) {
    this.onAudioData = onAudioData;
    this.onStatusChange = onStatusChange;
  }

  async connect() {
    if (!process.env.GEMINI_API_KEY) {
      throw new Error("Gemini API Key is missing");
    }

    this.onStatusChange("Connecting...");
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

    try {
      this.sessionPromise = ai.live.connect({
        model: "gemini-2.5-flash-native-audio-preview-09-2025",
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: "Zephyr" } },
          },
          systemInstruction: "You are a noir detective. Keep your responses short, cynical, and atmospheric. Use 1940s slang.",
        },
      });

      // Attach callbacks after creating the promise, or pass them if the SDK supports it in connect()
      // The SDK docs show passing callbacks to connect().
      // But we need to handle the session promise for sending data.
      
      // Re-implementing with the exact pattern from docs:
      this.sessionPromise = ai.live.connect({
        model: "gemini-2.5-flash-native-audio-preview-09-2025",
        callbacks: {
          onopen: () => {
            this.isConnected = true;
            this.onStatusChange("Connected");
            this.startAudioInput();
          },
          onmessage: (message: LiveServerMessage) => {
            const base64Audio = message.serverContent?.modelTurn?.parts[0]?.inlineData?.data;
            if (base64Audio) {
              this.onAudioData(base64Audio);
            }
            if (message.serverContent?.interrupted) {
              this.onStatusChange("Interrupted");
            }
          },
          onclose: () => {
            this.isConnected = false;
            this.onStatusChange("Disconnected");
            this.stopAudioInput();
          },
          onerror: (error) => {
            console.error("Live API Error:", error);
            this.onStatusChange("Error");
            this.disconnect();
          }
        },
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: "Zephyr" } },
          },
          systemInstruction: "You are a noir detective. Keep your responses short, cynical, and atmospheric. Use 1940s slang.",
        },
      });
      
      await this.sessionPromise;

    } catch (error) {
      console.error("Failed to connect:", error);
      this.onStatusChange("Connection Failed");
      throw error;
    }
  }

  async startAudioInput() {
    try {
      this.audioContext = new AudioContext({ sampleRate: 16000 });
      this.mediaStream = await navigator.mediaDevices.getUserMedia({ audio: {
        channelCount: 1,
        sampleRate: 16000,
      }});

      await this.audioContext.audioWorklet.addModule(`data:text/javascript;base64,${btoa(`
        class AudioProcessor extends AudioWorkletProcessor {
          process(inputs, outputs, parameters) {
            const input = inputs[0];
            if (input.length > 0) {
              const float32Data = input[0];
              const int16Data = new Int16Array(float32Data.length);
              for (let i = 0; i < float32Data.length; i++) {
                int16Data[i] = Math.max(-32768, Math.min(32767, float32Data[i] * 32768));
              }
              this.port.postMessage(int16Data.buffer);
            }
            return true;
          }
        }
        registerProcessor('audio-processor', AudioProcessor);
      `)}`);

      const source = this.audioContext.createMediaStreamSource(this.mediaStream);
      this.audioWorkletNode = new AudioWorkletNode(this.audioContext, 'audio-processor');

      this.audioWorkletNode.port.onmessage = (event) => {
        if (this.isConnected && this.sessionPromise) {
          const base64Data = btoa(String.fromCharCode(...new Uint8Array(event.data)));
          this.sessionPromise?.then((session) => {
            session.sendRealtimeInput({
              media: { data: base64Data, mimeType: 'audio/pcm;rate=16000' }
            });
          });
        }
      };

      source.connect(this.audioWorkletNode);
      this.audioWorkletNode.connect(this.audioContext.destination); // Keep alive
    } catch (error) {
      console.error("Audio Input Error:", error);
      this.onStatusChange("Mic Error");
    }
  }

  stopAudioInput() {
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach(track => track.stop());
      this.mediaStream = null;
    }
    if (this.audioWorkletNode) {
      this.audioWorkletNode.disconnect();
      this.audioWorkletNode = null;
    }
    if (this.audioContext) {
      this.audioContext.close();
      this.audioContext = null;
    }
  }

  disconnect() {
    this.stopAudioInput();
    this.isConnected = false;
    this.onStatusChange("Disconnected");
    // Ideally close the session if the SDK supports it
    // this.sessionPromise?.then(session => session.close?.());
  }
}
