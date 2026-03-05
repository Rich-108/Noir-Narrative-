import { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Upload, Loader2, Camera, Sparkles, RefreshCw, Download, Settings, Palette, StopCircle, Megaphone, History, Trash2, FileText } from 'lucide-react';
import { analyzeImage } from './services/gemini';
import { convertToGrayscale, getDataUrl } from './utils/image';
import ReactMarkdown from 'react-markdown';
import { jsPDF } from "jspdf";

interface HistoryItem {
  id: string;
  timestamp: number;
  originalImage: string;
  processedImage: string;
  story: string;
}

export default function App() {
  const [image, setImage] = useState<string | null>(null); // Grayscale
  const [originalImage, setOriginalImage] = useState<string | null>(null); // Original Color
  const [originalFile, setOriginalFile] = useState<File | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  
  // History State
  const [history, setHistory] = useState<HistoryItem[]>([]);

  // Audio State
  const [isNativeSpeaking, setIsNativeSpeaking] = useState(false);
  
  // Custom UI State
  const [bgColor, setBgColor] = useState("#0a0a0a");
  const [showSettings, setShowSettings] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Load history on mount
  useEffect(() => {
    const saved = localStorage.getItem('noir_history');
    if (saved) {
      try {
        setHistory(JSON.parse(saved));
      } catch (e) {
        console.error("Failed to parse history", e);
      }
    }
  }, []);

  // Save history on change
  useEffect(() => {
    try {
      localStorage.setItem('noir_history', JSON.stringify(history));
    } catch (e) {
      console.error("Failed to save history (likely quota exceeded)", e);
      // Optional: Handle quota exceeded by removing old items or warning user
    }
  }, [history]);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setOriginalFile(file);
    setResult(null);
    setError(null);
    setIsAnalyzing(true);

    try {
      // Get original data URL
      const originalBase64 = await getDataUrl(file);
      setOriginalImage(originalBase64);

      // Convert to grayscale
      const grayscaleBase64 = await convertToGrayscale(file);
      // We force JPEG in convertToGrayscale for optimization
      setImage(`data:image/jpeg;base64,${grayscaleBase64}`);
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

    try {
      // Extract base64 data (remove prefix)
      const base64Data = image.split(',')[1];
      // The processed image is always JPEG
      const analysis = await analyzeImage(base64Data, 'image/jpeg');
      const storyText = analysis || "No analysis generated.";
      setResult(storyText);

      // Add to history
      const newItem: HistoryItem = {
        id: Date.now().toString(),
        timestamp: Date.now(),
        originalImage: originalImage!,
        processedImage: image,
        story: storyText
      };
      setHistory(prev => [newItem, ...prev]);

    } catch (err) {
      console.error(err);
      const errorMessage = err instanceof Error ? err.message : "Unknown error";
      setError(`The curator could not analyze this piece. (${errorMessage})`);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const loadHistoryItem = (item: HistoryItem) => {
    setImage(item.processedImage);
    setOriginalImage(item.originalImage);
    setResult(item.story);
    setOriginalFile(null); // We don't have the File object anymore, but that's okay for display
    setError(null);
    setShowSettings(false); // Close sidebar on selection
  };

  const deleteHistoryItem = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setHistory(prev => prev.filter(item => item.id !== id));
  };

  const handleNativeSpeak = () => {
    if (isNativeSpeaking) {
      window.speechSynthesis.cancel();
      setIsNativeSpeaking(false);
      return;
    }

    if (!result) return;
    
    const cleanText = result.replace(/\*\*/g, '').replace(/#/g, '');
    const utterance = new SpeechSynthesisUtterance(cleanText);
    
    // Attempt to set a lower pitch/rate for "Noir" feel
    utterance.pitch = 0.8;
    utterance.rate = 0.9;
    
    utterance.onend = () => setIsNativeSpeaking(false);
    utterance.onerror = () => setIsNativeSpeaking(false);

    window.speechSynthesis.speak(utterance);
    setIsNativeSpeaking(true);
  };

  const handleReset = () => {
    window.speechSynthesis.cancel();
    setIsNativeSpeaking(false);
    setImage(null);
    setOriginalImage(null);
    setOriginalFile(null);
    setResult(null);
    setError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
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

    doc.save("noir-narrative-script.pdf");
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
            className="fixed top-0 right-0 h-full w-80 bg-[#111] border-l border-white/10 z-40 shadow-2xl flex flex-col"
          >
            <div className="p-6 border-b border-white/10">
              <h2 className="font-serif text-xl mb-6 mt-8 flex items-center gap-2">
                <Palette className="w-5 h-5" />
                Studio Settings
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
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              <div className="flex items-center justify-between mb-6">
                <h2 className="font-serif text-xl flex items-center gap-2">
                  <History className="w-5 h-5" />
                  Case Files
                </h2>
                {history.length > 0 && (
                  <button 
                    onClick={() => setHistory([])}
                    className="text-xs text-red-400 hover:text-red-300 uppercase tracking-wider"
                  >
                    Clear All
                  </button>
                )}
              </div>
              
              <div className="space-y-4">
                {history.length === 0 ? (
                  <p className="text-white/30 text-sm italic">No cases filed yet.</p>
                ) : (
                  history.map((item) => (
                    <div 
                      key={item.id}
                      onClick={() => loadHistoryItem(item)}
                      className="group relative p-3 bg-white/5 border border-white/10 rounded-md hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      <div className="flex gap-3">
                        <img 
                          src={item.processedImage} 
                          alt="Thumbnail" 
                          className="w-16 h-16 object-cover rounded-sm opacity-70 group-hover:opacity-100 transition-opacity grayscale"
                        />
                        <div className="flex-1 min-w-0">
                          <p className="text-xs text-white/40 font-mono mb-1">
                            {new Date(item.timestamp).toLocaleDateString()}
                          </p>
                          <p className="text-sm text-white/80 line-clamp-2 font-serif">
                            {item.story.slice(0, 100)}...
                          </p>
                        </div>
                      </div>
                      <button
                        onClick={(e) => deleteHistoryItem(e, item.id)}
                        className="absolute top-2 right-2 p-1.5 rounded-full bg-black/50 text-white/50 hover:text-red-400 hover:bg-black/80 opacity-0 group-hover:opacity-100 transition-all"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>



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

                  <div className="flex gap-4">
                    {!result && (
                      <button
                        onClick={handleAnalyze}
                        disabled={isAnalyzing}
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
                      onClick={handleNativeSpeak}
                      className="flex items-center gap-2 px-4 py-2 text-sm text-white/70 hover:text-white hover:bg-white/10 rounded-md transition-colors"
                      title="Speak (Native)"
                    >
                      {isNativeSpeaking ? (
                        <StopCircle className="w-4 h-4" />
                      ) : (
                        <Megaphone className="w-4 h-4" />
                      )}
                      {isNativeSpeaking ? "Stop Speaking" : "Speak"}
                    </button>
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
