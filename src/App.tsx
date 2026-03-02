import { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Upload, Loader2, Camera, Sparkles, RefreshCw, Volume2, Mic, Square, Play, Pause, StopCircle, Download, Settings, Palette } from 'lucide-react';
import { analyzeImage, generateSpeech, transcribeAudio } from './services/gemini';
import { convertToGrayscale, getDataUrl } from './utils/image';
import ReactMarkdown from 'react-markdown';
import { jsPDF } from "jspdf";
import { LiveClient } from './services/live';

export default function App() {
  const [image, setImage] = useState<string | null>(null); // Grayscale
  const [originalImage, setOriginalImage] = useState<string | null>(null); // Original Color
  const [originalFile, setOriginalFile] = useState<File | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  
  // Custom UI State
  const [bgColor, setBgColor] = useState("#0a0a0a");
  const [showSettings, setShowSettings] = useState(false);

  // TTS State
  const [isGeneratingAudio, setIsGeneratingAudio] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [selectedVoice, setSelectedVoice] = useState("Charon");
  const [previewingVoice, setPreviewingVoice] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Recording State (Mood)
  const [isRecording, setIsRecording] = useState(false);
  const [moodTranscription, setMoodTranscription] = useState<string | null>(null);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  // Live API State
  const [isLiveMode, setIsLiveMode] = useState(false);
  const [liveStatus, setLiveStatus] = useState("Disconnected");
  const liveClientRef = useRef<LiveClient | null>(null);
  const audioQueueRef = useRef<string[]>([]);
  const isPlayingLiveAudioRef = useRef(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setOriginalFile(file);
    setResult(null);
    setError(null);
    setAudioUrl(null);
    setIsPlaying(false);
    setIsAnalyzing(true);

    try {
      // Get original data URL
      const originalBase64 = await getDataUrl(file);
      setOriginalImage(originalBase64);

      // Convert to grayscale
      const grayscaleBase64 = await convertToGrayscale(file);
      setImage(`data:${file.type};base64,${grayscaleBase64}`);
      setIsAnalyzing(false);
    } catch (err) {
      console.error(err);
      setError("Failed to process image. Please try again.");
      setIsAnalyzing(false);
    }
  };

  const handleAnalyze = async () => {
    if (!image || !originalFile) return;

    setIsAnalyzing(true);
    setError(null);
    setAudioUrl(null);
    setIsPlaying(false);

    try {
      // Extract base64 data (remove prefix)
      const base64Data = image.split(',')[1];
      // Pass mood transcription if available
      const analysis = await analyzeImage(base64Data, originalFile.type, moodTranscription || undefined);
      setResult(analysis || "No analysis generated.");
    } catch (err) {
      console.error(err);
      setError("The curator could not analyze this piece. Please try again.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleReset = () => {
    setImage(null);
    setOriginalImage(null);
    setOriginalFile(null);
    setResult(null);
    setError(null);
    setAudioUrl(null);
    setIsPlaying(false);
    setMoodTranscription(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const generateAudio = async () => {
    if (!result || isGeneratingAudio) return;
    
    setIsGeneratingAudio(true);
    try {
      // Extreme sanitization
      // 1. Replace all newlines/tabs with spaces
      // 2. Remove all characters that are NOT letters, numbers, spaces, periods, or commas
      // 3. Collapse multiple spaces
      let cleanText = result
        .replace(/[\n\r\t]/g, ' ')
        .replace(/[^a-zA-Z0-9 .,]/g, '')
        .replace(/\s+/g, ' ')
        .trim();

      // Hard limit to 300 characters to be absolutely safe
      if (cleanText.length > 300) {
        cleanText = cleanText.substring(0, 300) + ".";
      }
      
      console.log("Sending sanitized text to TTS:", cleanText);

      if (!cleanText) {
        throw new Error("Text is empty after sanitization");
      }

      const { data: base64Audio, mimeType } = await generateSpeech(cleanText, selectedVoice);
      
      console.log("Audio received:", { mimeType, length: base64Audio.length });

      // Clean base64 string just in case
      const cleanBase64 = base64Audio.replace(/\s/g, '');
      
      // Construct Data URI directly
      const dataUri = `data:${mimeType};base64,${cleanBase64}`;
      setAudioUrl(dataUri);
      
      // Auto-play once generated
      setTimeout(() => {
        if (audioRef.current) {
          audioRef.current.src = dataUri;
          // Explicitly load to ensure source is updated
          audioRef.current.load();
          
          const playPromise = audioRef.current.play();
          if (playPromise !== undefined) {
            playPromise.catch(e => {
              console.error("Playback failed:", e);
              // Try to fallback to wav if mp3 failed and vice versa? 
              // For now just show error
              setError(`Playback failed: ${e.message}. The audio format (${mimeType}) might not be supported.`);
            });
          }
          setIsPlaying(true);
        }
      }, 100);
    } catch (err: any) {
      console.error(err);
      // Extract error message if available
      const errorMessage = err.message || "Failed to generate speech.";
      setError(`Audio Error: ${errorMessage}`);
    } finally {
      setIsGeneratingAudio(false);
    }
  };

  const togglePlayPause = () => {
    if (!audioRef.current) return;

    if (isPlaying) {
      audioRef.current.pause();
    } else {
      audioRef.current.play();
    }
    setIsPlaying(!isPlaying);
  };

  const stopAudio = () => {
    if (!audioRef.current) return;
    audioRef.current.pause();
    audioRef.current.currentTime = 0;
    setIsPlaying(false);
  };

  const handleAudioEnded = () => {
    setIsPlaying(false);
    setCurrentTime(0);
  };

  const handleTimeUpdate = () => {
    if (audioRef.current) {
      setCurrentTime(audioRef.current.currentTime);
    }
  };

  const handleLoadedMetadata = () => {
    if (audioRef.current) {
      setDuration(audioRef.current.duration);
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const time = parseFloat(e.target.value);
    if (audioRef.current) {
      audioRef.current.currentTime = time;
      setCurrentTime(time);
    }
  };

  const formatTime = (time: number) => {
    if (isNaN(time)) return "0:00";
    const minutes = Math.floor(time / 60);
    const seconds = Math.floor(time % 60);
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  };

  const handlePreviewVoice = async () => {
    if (previewingVoice) return;
    setPreviewingVoice(selectedVoice);
    try {
      const text = `This is the voice of ${selectedVoice}.`;
      const { data: base64Audio, mimeType } = await generateSpeech(text, selectedVoice);
      const cleanBase64 = base64Audio.replace(/\s/g, '');
      const dataUri = `data:${mimeType};base64,${cleanBase64}`;
      
      const audio = new Audio(dataUri);
      audio.onended = () => setPreviewingVoice(null);
      audio.play().catch(e => {
        console.error("Preview playback failed", e);
        setPreviewingVoice(null);
      });
    } catch (e) {
      console.error(e);
      setPreviewingVoice(null);
    }
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        audioChunksRef.current.push(event.data);
      };

      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const reader = new FileReader();
        reader.readAsDataURL(audioBlob);
        reader.onloadend = async () => {
          const base64String = (reader.result as string).split(',')[1];
          setIsTranscribing(true);
          try {
            const text = await transcribeAudio(base64String, 'audio/webm');
            setMoodTranscription(text);
          } catch (err) {
            console.error(err);
            setError("Failed to transcribe audio.");
          } finally {
            setIsTranscribing(false);
          }
        };
        
        stream.getTracks().forEach(track => track.stop());
      };

      mediaRecorder.start();
      setIsRecording(true);
    } catch (err) {
      console.error(err);
      setError("Microphone access denied.");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  };

  const downloadPDF = () => {
    if (!result || !image) return;
    const doc = new jsPDF();
    
    // Add Grayscale Image
    // Calculate aspect ratio to fit within page width (A4 width is ~210mm)
    const pageWidth = 210;
    const margin = 15;
    const maxWidth = pageWidth - (margin * 2);
    
    // We need to get image dimensions. Since 'image' is a base64 string, we can create an Image object
    const imgObj = new Image();
    imgObj.src = image;
    
    const imgRatio = imgObj.height / imgObj.width;
    const imgHeight = maxWidth * imgRatio;
    
    // Add image at top with margin
    doc.addImage(image, 'PNG', margin, margin, maxWidth, imgHeight);
    
    // Title
    const titleY = margin + imgHeight + 15;
    doc.setFont("times", "bold");
    doc.setFontSize(22);
    doc.text("Noir Narrative", pageWidth / 2, titleY, { align: "center" });
    
    // Content
    doc.setFont("times", "normal");
    doc.setFontSize(12);
    
    const textY = titleY + 15;
    const splitText = doc.splitTextToSize(result.replace(/\*\*/g, ''), maxWidth);
    doc.text(splitText, margin, textY);

    // Audio Note
    if (audioUrl) {
      const textHeight = doc.getTextDimensions(splitText).h;
      const noteY = textY + textHeight + 15;
      
      doc.setFont("times", "italic");
      doc.setFontSize(10);
      doc.setTextColor(80); // Dark gray
      doc.text("Note: A cinematic audio narration of this story was generated using Noir Voice technology.", margin, noteY);
    }
    
    doc.save("noir-narrative-script.pdf");
  };

  // Live API Handlers
  const handleLiveAudio = async (base64Audio: string) => {
    audioQueueRef.current.push(base64Audio);
    playNextLiveAudio();
  };

  const playNextLiveAudio = async () => {
    if (isPlayingLiveAudioRef.current || audioQueueRef.current.length === 0) return;

    isPlayingLiveAudioRef.current = true;
    const chunk = audioQueueRef.current.shift();
    if (!chunk) {
        isPlayingLiveAudioRef.current = false;
        return;
    }

    try {
        const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
        const binaryString = atob(chunk);
        const len = binaryString.length;
        const bytes = new Uint8Array(len);
        for (let i = 0; i < len; i++) {
            bytes[i] = binaryString.charCodeAt(i);
        }
        const int16Data = new Int16Array(bytes.buffer);
        const float32Data = new Float32Array(int16Data.length);
        for (let i = 0; i < int16Data.length; i++) {
            float32Data[i] = int16Data[i] / 32768.0;
        }
        
        const buffer = audioCtx.createBuffer(1, float32Data.length, 24000);
        buffer.getChannelData(0).set(float32Data);
        
        const source = audioCtx.createBufferSource();
        source.buffer = buffer;
        source.connect(audioCtx.destination);
        source.onended = () => {
            isPlayingLiveAudioRef.current = false;
            playNextLiveAudio();
        };
        source.start();
    } catch (e) {
        console.error("Error playing live audio chunk", e);
        isPlayingLiveAudioRef.current = false;
        playNextLiveAudio();
    }
  };

  const toggleLiveMode = async () => {
    if (isLiveMode) {
      liveClientRef.current?.disconnect();
      setIsLiveMode(false);
      setLiveStatus("Disconnected");
    } else {
      setIsLiveMode(true);
      liveClientRef.current = new LiveClient(handleLiveAudio, setLiveStatus);
      try {
        await liveClientRef.current.connect();
      } catch (e) {
        console.error(e);
        setIsLiveMode(false);
      }
    }
  };

  return (
    <div 
      className="min-h-screen font-sans selection:bg-white selection:text-black overflow-x-hidden transition-colors duration-500"
      style={{ backgroundColor: bgColor, color: '#e5e5e5' }}
    >
      <div className="noir-grain" />
      
      {/* Sidebar / Settings Toggle */}
      <div className="fixed top-6 right-6 z-50">
        <button 
          onClick={() => setShowSettings(!showSettings)}
          className="p-3 rounded-full bg-white/5 border border-white/10 hover:bg-white/10 transition-colors"
        >
          <Settings className="w-5 h-5 text-white/70" />
        </button>
      </div>

      {/* Sidebar */}
      <AnimatePresence>
        {showSettings && (
          <motion.div 
            initial={{ x: 300 }}
            animate={{ x: 0 }}
            exit={{ x: 300 }}
            className="fixed top-0 right-0 h-full w-72 bg-[#111] border-l border-white/10 z-40 p-6 shadow-2xl"
          >
            <h2 className="font-serif text-xl mb-6 mt-12 flex items-center gap-2">
              <Palette className="w-5 h-5" />
              Custom UI
            </h2>
            <div className="space-y-4">
              <div>
                <label className="block text-sm text-white/50 mb-2">Background Color</label>
                <div className="flex items-center gap-3">
                  <input 
                    type="color" 
                    value={bgColor}
                    onChange={(e) => setBgColor(e.target.value)}
                    className="w-10 h-10 rounded cursor-pointer bg-transparent border-none"
                  />
                  <span className="font-mono text-xs text-white/50">{bgColor}</span>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Live Mode Toggle - Floating Button */}
      <div className="fixed bottom-6 right-6 z-50">
        <button
          onClick={toggleLiveMode}
          className={`p-4 rounded-full shadow-2xl transition-all flex items-center gap-2 ${
            isLiveMode 
              ? 'bg-red-500 text-white animate-pulse ring-4 ring-red-500/30' 
              : 'bg-emerald-500 text-white hover:bg-emerald-600'
          }`}
        >
          {isLiveMode ? <StopCircle className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
          <span className="font-bold">{isLiveMode ? "End Live Session" : "Start Live Noir Chat"}</span>
        </button>
        {isLiveMode && (
             <div className="absolute bottom-full right-0 mb-4 bg-black/80 text-white px-4 py-2 rounded text-sm whitespace-nowrap border border-white/10">
                Status: {liveStatus}
             </div>
        )}
      </div>

      <main className="relative z-10 max-w-6xl mx-auto px-6 py-12 md:py-20">
        {/* Header */}
        <motion.header 
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, ease: "easeOut" }}
          className="text-center mb-16"
        >
          <h1 className="font-serif text-5xl md:text-7xl mb-4 tracking-tight text-white">
            Noir Narrative
          </h1>
          <p className="text-white/60 text-lg font-light tracking-wide max-w-xl mx-auto">
            A professional film noir scriptwriter interpreting your scene.
            <span className="block mt-2 text-sm uppercase tracking-widest opacity-50">Cinematic Story Generation</span>
          </p>
        </motion.header>

        {/* Main Content Area */}
        <div className="grid gap-12">
          
          {/* Upload / Preview Section */}
          <motion.div 
            layout
            className="relative"
          >
            <AnimatePresence mode="wait">
              {!image ? (
                <motion.div
                  key="upload"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="border border-white/10 rounded-sm bg-white/5 backdrop-blur-sm p-12 text-center hover:bg-white/10 transition-colors cursor-pointer group max-w-2xl mx-auto"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <input 
                    type="file" 
                    ref={fileInputRef}
                    onChange={handleFileSelect}
                    accept="image/*"
                    className="hidden"
                  />
                  <div className="w-20 h-20 mx-auto mb-6 rounded-full border border-white/20 flex items-center justify-center group-hover:scale-105 transition-transform duration-500">
                    <Camera className="w-8 h-8 text-white/70" />
                  </div>
                  <h3 className="font-serif text-2xl mb-2">Select a Photograph</h3>
                  <p className="text-white/40 font-light">Drop an image here or click to browse</p>
                </motion.div>
              ) : (
                <motion.div
                  key="preview"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="flex flex-col items-center w-full"
                >
                  {/* Side by Side Images */}
                  <div className="grid md:grid-cols-2 gap-8 w-full mb-8">
                    <div className="relative p-2 bg-white/5 border border-white/10 shadow-2xl">
                      <div className="absolute top-4 left-4 bg-black/50 backdrop-blur px-2 py-1 text-xs uppercase tracking-widest text-white/80 z-10">Original</div>
                      <img 
                        src={originalImage || ''} 
                        alt="Original" 
                        className="w-full h-64 md:h-96 object-contain"
                      />
                    </div>
                    <div className="relative p-2 bg-white/5 border border-white/10 shadow-2xl">
                      <div className="absolute top-4 left-4 bg-black/50 backdrop-blur px-2 py-1 text-xs uppercase tracking-widest text-white/80 z-10">Grayscale (Processed)</div>
                      <img 
                        src={image} 
                        alt="Grayscale" 
                        className="w-full h-64 md:h-96 object-contain grayscale filter contrast-110 brightness-90"
                      />
                    </div>
                  </div>

                  {/* Mood Input Section */}
                  {!result && (
                    <div className="w-full max-w-2xl mb-8 p-6 border border-white/10 bg-white/5 rounded-sm text-center">
                      <h3 className="font-serif text-xl mb-4 text-white/80">Director's Commentary (Optional)</h3>
                      <p className="text-sm text-white/50 mb-6">Record your voice to give thematic direction, mood, or plot twists.</p>
                      
                      <div className="flex flex-col items-center gap-4">
                        <button
                          onClick={isRecording ? stopRecording : startRecording}
                          className={`p-4 rounded-full transition-all ${
                            isRecording 
                              ? 'bg-red-500/20 text-red-500 hover:bg-red-500/30 animate-pulse ring-2 ring-red-500/50' 
                              : 'bg-white/10 text-white/70 hover:bg-white/20'
                          }`}
                        >
                          {isRecording ? <Square className="w-6 h-6 fill-current" /> : <Mic className="w-6 h-6" />}
                        </button>
                        
                        <div className="min-h-[24px] text-sm font-mono text-white/60">
                          {isRecording ? (
                            <span className="text-red-400">Recording...</span>
                          ) : isTranscribing ? (
                            <span className="flex items-center gap-2">
                              <Loader2 className="w-3 h-3 animate-spin" /> Transcribing mood...
                            </span>
                          ) : moodTranscription ? (
                            <span className="text-emerald-400">Mood captured: "{moodTranscription}"</span>
                          ) : (
                            <span className="opacity-50">Click microphone to record</span>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="flex gap-4">
                    {!result && (
                      <button
                        onClick={handleAnalyze}
                        disabled={isAnalyzing || isTranscribing}
                        className="px-8 py-3 bg-white text-black font-medium tracking-wide hover:bg-white/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                      >
                        {isAnalyzing ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            Writing Story...
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-4 h-4" />
                            Generate Narrative
                          </>
                        )}
                      </button>
                    )}
                    <button
                      onClick={handleReset}
                      className="px-8 py-3 border border-white/20 hover:bg-white/10 transition-colors text-white/80 flex items-center gap-2"
                    >
                      <RefreshCw className="w-4 h-4" />
                      New Image
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>

          {/* Analysis Result */}
          <AnimatePresence>
            {result && (
              <motion.div
                initial={{ opacity: 0, y: 40 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.8, ease: "easeOut" }}
                className="max-w-3xl mx-auto w-full"
              >
                <div className="h-px w-full bg-gradient-to-r from-transparent via-white/20 to-transparent mb-12" />
                
                {/* Controls Bar */}
                <div className="flex justify-between items-center mb-8 p-4 bg-white/5 rounded-lg border border-white/10">
                  <div className="flex items-center gap-4">
                    <button
                      onClick={downloadPDF}
                      className="flex items-center gap-2 px-4 py-2 text-sm text-white/70 hover:text-white hover:bg-white/10 rounded-md transition-colors"
                      title="Download PDF"
                    >
                      <Download className="w-4 h-4" />
                      Export PDF
                    </button>
                  </div>
                </div>

                <div className="prose prose-invert prose-lg mx-auto font-serif bg-white/5 p-8 md:p-12 rounded-sm border border-white/5 shadow-2xl">
                  <ReactMarkdown
                    components={{
                      h1: ({children}) => <h1 className="text-3xl font-normal text-center mb-8 tracking-wide text-white/90">{children}</h1>,
                      h2: ({children}) => <h2 className="text-2xl font-normal mt-12 mb-6 text-white/80 border-b border-white/10 pb-2">{children}</h2>,
                      h3: ({children}) => <h3 className="text-xl font-normal mt-8 mb-4 text-white/70 italic">{children}</h3>,
                      p: ({children}) => <p className="text-white/70 leading-relaxed mb-6 font-sans font-light text-base md:text-lg">{children}</p>,
                      strong: ({children}) => <strong className="font-medium text-white/90">{children}</strong>,
                      ul: ({children}) => <ul className="list-disc pl-5 mb-6 space-y-2 text-white/70 font-sans font-light">{children}</ul>,
                      li: ({children}) => <li className="pl-1">{children}</li>,
                    }}
                  >
                    {result}
                  </ReactMarkdown>
                </div>

                {/* Audio Player Section */}
                <div className="mt-8 border-t border-white/10 pt-8 max-w-2xl mx-auto">
                  <div className="flex items-center justify-between mb-6">
                    <h3 className="font-serif text-xl text-white/80 flex items-center gap-2">
                      <Volume2 className="w-5 h-5" />
                      Audio Experience
                    </h3>
                    
                    {!audioUrl && (
                      <div className="flex items-center gap-2">
                        <select
                          value={selectedVoice}
                          onChange={(e) => setSelectedVoice(e.target.value)}
                          className="bg-white/5 border border-white/10 rounded px-3 py-1 text-sm text-white/70 focus:outline-none focus:border-white/30"
                        >
                          <option value="Charon">Charon (Deep/Noir)</option>
                          <option value="Fenrir">Fenrir (Intense/Grit)</option>
                          <option value="Puck">Puck (Neutral)</option>
                          <option value="Kore">Kore (Calm)</option>
                          <option value="Zephyr">Zephyr (Soft)</option>
                        </select>
                        <button
                          onClick={handlePreviewVoice}
                          disabled={!!previewingVoice}
                          className="p-1.5 rounded bg-white/5 hover:bg-white/10 text-white/60 hover:text-white transition-colors disabled:opacity-50"
                          title="Preview Voice"
                        >
                          {previewingVoice ? <Loader2 className="w-3 h-3 animate-spin" /> : <Volume2 className="w-3 h-3" />}
                        </button>
                      </div>
                    )}
                  </div>
                  
                  {!audioUrl ? (
                    <button
                      onClick={generateAudio}
                      disabled={isGeneratingAudio}
                      className={`w-full flex justify-center items-center gap-2 px-6 py-4 rounded-sm text-sm transition-all border ${
                        isGeneratingAudio 
                          ? 'bg-white/5 border-white/20 text-white/50 cursor-wait' 
                          : 'bg-white/10 border-white/10 text-white/80 hover:bg-white/20 hover:text-white hover:border-white/30'
                      }`}
                    >
                      {isGeneratingAudio ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
                          <span className="animate-pulse">Synthesizing Cinematic Voice...</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-4 h-4" />
                          Generate Audio Story
                        </>
                      )}
                    </button>
                  ) : (
                    <div className="bg-white/5 rounded-sm p-6 border border-white/10">
                      <audio 
                        ref={audioRef}
                        src={audioUrl} 
                        onEnded={handleAudioEnded}
                        onTimeUpdate={handleTimeUpdate}
                        onLoadedMetadata={handleLoadedMetadata}
                        className="hidden" 
                      />
                      
                      <div className="flex items-center gap-4 mb-4">
                        <button
                          onClick={togglePlayPause}
                          className="w-12 h-12 rounded-full bg-white text-black flex items-center justify-center hover:bg-white/90 transition-colors"
                        >
                          {isPlaying ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current ml-1" />}
                        </button>
                        
                        <div className="flex-1">
                          <div className="flex justify-between text-xs text-white/50 font-mono mb-2">
                            <span>{formatTime(currentTime)}</span>
                            <span>{formatTime(duration)}</span>
                          </div>
                          <input
                            type="range"
                            min="0"
                            max={duration || 0}
                            value={currentTime}
                            onChange={handleSeek}
                            className="w-full h-1 bg-white/10 rounded-lg appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:rounded-full"
                          />
                        </div>
                      </div>

                      <div className="flex justify-between items-center border-t border-white/5 pt-4">
                        <p className="text-xs text-white/30 font-mono uppercase tracking-widest">
                          Voice: {selectedVoice}
                        </p>
                        <button 
                          onClick={() => {
                            setAudioUrl(null);
                            setIsPlaying(false);
                            setCurrentTime(0);
                            setDuration(0);
                          }}
                          className="text-xs text-white/40 hover:text-white/80 underline"
                        >
                          Regenerate
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div className="mt-16 text-center">
                  <p className="text-xs text-white/30 uppercase tracking-widest">Noir Storyteller</p>
                  <div className="w-12 h-px bg-white/20 mx-auto mt-4" />
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {error && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="text-red-400 text-center mt-4 font-light"
            >
              {error}
            </motion.div>
          )}

        </div>
      </main>
    </div>
  );
}
