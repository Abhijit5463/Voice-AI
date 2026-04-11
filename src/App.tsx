import React, { useState, useEffect, useRef } from 'react';
import { Mic, MicOff, Settings, BrainCircuit } from 'lucide-react';

const WAKE_WORD = 'chal guru ho jaa suru'; // Hindi wake word

export default function App() {
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [assistantState, setAssistantState] = useState<'sleeping' | 'awake' | 'thinking' | 'acting'>('sleeping');
  const [logs, setLogs] = useState<string[]>(['Guru is sleeping... CLICK THE MIC ORB to start recording your command. Click again to stop.']);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [showSettings, setShowSettings] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState('');
  
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<BlobPart[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const assistantStateRef = useRef(assistantState);

  useEffect(() => {
    assistantStateRef.current = assistantState;
  }, [assistantState]);

  useEffect(() => {
    const electronAPI = (window as any).electronAPI;
    if (electronAPI) {
      const handleUpdate = (msg: string) => {
        setLogs((prev) => [`> ${msg}`, ...prev]);
        if (msg.includes("Task complete") || msg.includes("Max iterations") || msg.includes("Agent error")) {
           setAssistantState('awake');
        }
      };
      electronAPI.removeAllListeners('agent-update');
      electronAPI.onAgentUpdate(handleUpdate);
      
      electronAPI.getApiKey().then((key: string) => {
          if (key) setApiKeyInput(key);
      });
    }
    
    navigator.mediaDevices.enumerateDevices().then(deviceInfos => {
      const audioInputs = deviceInfos.filter(d => d.kind === 'audioinput');
      setDevices(audioInputs);
      if (audioInputs.length > 0) {
        setLogs(prev => [`Detected ${audioInputs.length} microphones. Default is: ${audioInputs.find(d => d.deviceId === 'default')?.label || audioInputs[0].label || 'System Default'}`, ...prev]);
      }
    });
  }, []);

  const toggleListening = async () => {
    if (isListening) {
      // STOP listening
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      setIsListening(false);
      setAssistantState('thinking');
      setLogs((prev) => ['Processing audio via Whisper...', ...prev]);
    } else {
      // START listening
      try {
        setLogs(prev => ["Requesting hardware microphone...", ...prev]);
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        streamRef.current = stream;
        const trackLabel = stream.getAudioTracks()[0].label;
        setLogs(prev => [`Recording from: ${trackLabel}`, ...prev]);
        
        audioChunksRef.current = [];
        const mediaRecorder = new MediaRecorder(stream, { mimeType: 'audio/webm' });
        mediaRecorderRef.current = mediaRecorder;

        mediaRecorder.ondataavailable = (e) => {
          if (e.data.size > 0) audioChunksRef.current.push(e.data);
        };

        mediaRecorder.onstop = async () => {
          const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
          const arrayBuffer = await audioBlob.arrayBuffer();
          
          if (streamRef.current) {
            streamRef.current.getTracks().forEach(t => t.stop());
            streamRef.current = null;
          }

          const electronAPI = (window as any).electronAPI;
          if (electronAPI) {
            setLogs((prev) => ['Transcribing audio securely...', ...prev]);
            try {
               const res = await electronAPI.transcribeAudio(arrayBuffer);
               if (res.status === 'success') {
                  setTranscript(res.text);
                  setLogs((prev) => [`Transcription: "${res.text}"`, ...prev]);
                  if (res.text.trim()) {
                    processCommand(res.text);
                  } else {
                    setAssistantState('sleeping');
                    setLogs((prev) => [`I didn't hear anything. Try again.`, ...prev]);
                  }
               } else {
                  throw new Error(res.error);
               }
            } catch (err: any) {
               setLogs((prev) => [`Transcription Error: ${err.message}`, ...prev]);
               setAssistantState('sleeping');
            }
          }
        };

        mediaRecorder.start();
        setIsListening(true);
        setAssistantState('awake');
        setLogs((prev) => ['Recording... Click the orb again when finished speaking.', ...prev]);
      } catch (e: any) {
        setLogs((prev) => [`Warning: Could not request default microphone permissions. ${e.message}`, ...prev]);
      }
    }
  };

  const activateGuru = () => {
    setAssistantState('awake');
    setLogs((prev) => ["Guru is awake! How can I help you?", ...prev]);
    setTranscript('');
  };

  const processCommand = async (command: string) => {
    if (!command.trim()) return;
    
    // Prevent overlapping commands crashing the global browser process
    if (assistantStateRef.current === 'thinking' || assistantStateRef.current === 'acting') {
        setLogs((prev) => ["Guru is already processing a command. Please wait...", ...prev]);
        return;
    }
    
    setAssistantState('thinking');
    setLogs((prev) => [`User Command: "${command}"`, ...prev]);
    setTranscript('');
    
    setTimeout(async () => {
      setLogs((prev) => ["Agent Loop executing actions...", ...prev]);
      setAssistantState('acting');
      
      const electronAPI = (window as any).electronAPI;
      if (electronAPI) {
        try {
          const res = await electronAPI.executeAction(command);
          if (res && res.status === 'error') {
             setLogs((prev) => [`Agent Code Error: ${res.feedback}`, ...prev]);
          }
        } catch (e: any) {
          setLogs((prev) => [`Error communicating with Main Process: ${e.message}`, ...prev]);
        } finally {
          setAssistantState('awake');
        }
      } else {
        setLogs((prev) => ["IPC not available. Are you running in Electron?", ...prev]);
        setAssistantState('awake');
      }
    }, 500);
  };

  return (
    <div style={{ height: '100vh', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', backgroundColor: '#0f172a', padding: '1.5rem', overflow: 'hidden' }}>
      
      {/* Header Container */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem', marginTop: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <BrainCircuit color={assistantState === 'sleeping' ? '#475569' : '#10b981'} size={28} />
          <h1 style={{ margin: 0, fontSize: '1.5rem', fontWeight: 800, background: 'linear-gradient(90deg, #38bdf8, #818cf8)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
            Guru
          </h1>
        </div>
        <button 
          onClick={() => setShowSettings(!showSettings)}
          style={{ background: 'transparent', border: 'none', color: '#64748b', cursor: 'pointer' }}>
          <Settings size={20} />
        </button>
      </div>

      {showSettings ? (
        <div style={{ flex: 1, backgroundColor: '#1e293b', padding: '1.5rem', borderRadius: '12px', border: '1px solid #334155', color: '#f8fafc', overflowY: 'auto' }}>
            <h2 style={{marginTop: 0}}>Settings</h2>
            <div style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', marginBottom: '0.5rem', color: '#94a3b8' }}>OpenAI/Groq API Key</label>
                <input 
                    type="password" 
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    placeholder="Enter your API Key..."
                    style={{ width: '100%', boxSizing: 'border-box', backgroundColor: '#0f172a', border: '1px solid #475569', borderRadius: '6px', padding: '10px 16px', color: 'white', outline: 'none' }}
                />
            </div>
            <button 
                onClick={async () => {
                    const electronAPI = (window as any).electronAPI;
                    if (electronAPI) {
                        try {
                            const res = await electronAPI.saveApiKey(apiKeyInput);
                            if (res.status === 'success') {
                                setShowSettings(false);
                                setLogs(prev => ["Settings saved successfully.", ...prev]);
                            } else {
                                setLogs(prev => ["Failed to save settings: " + res.message, ...prev]);
                            }
                        } catch (e: any) {
                            setLogs(prev => ["Error saving settings via IPC: " + e.message, ...prev]);
                        }
                    } else {
                        setShowSettings(false);
                    }
                }}
                style={{ backgroundColor: '#10b981', color: '#fff', border: 'none', borderRadius: '6px', padding: '10px 20px', cursor: 'pointer', fontWeight: 600, width: '100%' }}
            >
                Save Settings
            </button>
        </div>
      ) : (
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {/* Main Status Area */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
          
          {/* Glow Orb */}
          <div 
            onClick={toggleListening}
            style={{ 
              width: '120px', 
              height: '120px', 
              borderRadius: '50%', 
              backgroundColor: assistantState === 'sleeping' ? '#1e293b' : assistantState === 'awake' ? '#38bdf8' : assistantState === 'thinking' ? '#f59e0b' : '#10b981',
              boxShadow: assistantState !== 'sleeping' ? `0 0 40px ${assistantState === 'awake' ? 'rgba(56, 189, 248, 0.4)' : assistantState === 'thinking' ? 'rgba(245, 158, 11, 0.4)' : 'rgba(16, 185, 129, 0.4)'}` : 'none',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              transition: 'all 0.5s ease',
              marginBottom: '2rem',
              position: 'relative'
            }}
          >
            {isListening ? <Mic size={40} color={assistantState === 'sleeping' ? '#64748b' : '#fff'} /> : <MicOff size={40} color="#64748b" />}
          </div>
          
          <div style={{ fontSize: '1.2rem', fontWeight: 600, color: '#f8fafc', marginBottom: '0.5rem', textTransform: 'uppercase' }}>
            {assistantState === 'sleeping' ? 'Sleeping' : assistantState === 'awake' ? 'Listening...' : assistantState === 'thinking' ? 'Reasoning...' : 'Executing...'}
          </div>
          
          <div style={{ fontSize: '1rem', color: '#94a3b8', textAlign: 'center', minHeight: '1.5rem' }}>
            {transcript && <i>"{transcript}"</i>}
          </div>
        </div>
  
        {/* Logs Terminal */}
        <div style={{ height: '150px', backgroundColor: '#1e293b', borderRadius: '12px', padding: '1rem', overflowY: 'auto', display: 'flex', flexDirection: 'column-reverse', gap: '0.5rem', fontSize: '0.85rem', color: '#cbd5e1', border: '1px solid #334155', flexShrink: 0 }}>
          {logs.map((log, i) => (
            <div key={i}>{log}</div>
          ))}
        </div>
  
        {/* 🔴 FALLBACK TEXT INPUT FOR TESTING NETWORK ISSUES */}
        <div style={{ marginTop: '1rem', flexShrink: 0 }}>
            <input 
              type="text" 
              placeholder="Network Test: Type command here & press Enter..."
              onKeyDown={(e) => {
                 if (e.key === 'Enter') {
                     processCommand(e.currentTarget.value);
                     e.currentTarget.value = '';
                 }
              }}
              style={{ width: '100%', boxSizing: 'border-box', backgroundColor: '#1e293b', border: '1px solid #334155', borderRadius: '8px', padding: '10px 16px', color: 'white', fontSize: '0.9rem', outline: 'none' }}
            />
        </div>
  
        {/* WhatsApp Persona Trainer */}
        <div style={{ marginTop: '1rem', padding: '1rem', backgroundColor: '#1e293b', borderRadius: '12px', border: '1px solid #334155', flexShrink: 0 }}>
          <h2 style={{ fontSize: '1rem', color: '#f8fafc', marginTop: 0, marginBottom: '0.5rem' }}>Train WhatsApp Persona</h2>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <input 
                type="text" 
                id="contactName"
                placeholder="Contact Name (e.g. John Doe)"
                style={{ flex: 1, minWidth: '150px', backgroundColor: '#0f172a', border: '1px solid #475569', borderRadius: '6px', padding: '8px', color: 'white', outline: 'none' }}
              />
              <input 
                type="file" 
                id="chatFile"
                accept=".txt"
                style={{ color: '#94a3b8', width: '180px' }}
              />
              <button 
                onClick={() => {
                   const nameInput = document.getElementById('contactName') as HTMLInputElement;
                   const fileInput = document.getElementById('chatFile') as HTMLInputElement;
                   if (!nameInput.value || !fileInput.files || fileInput.files.length === 0) {
                       setLogs(prev => ["Please provide both a contact name and a _chat.txt file.", ...prev]);
                       return;
                   }
                   const file = fileInput.files[0];
                   const reader = new FileReader();
                   reader.onload = async (e) => {
                       const text = e.target?.result as string;
                       setLogs(prev => [`Uploading chat payload for ${nameInput.value} (${Math.round(text.length/1024)}KB)...`, ...prev]);
                       try {
                           const electronAPI = (window as any).electronAPI;
                           if (!electronAPI) {
                               setLogs(prev => [`electronAPI missing in frontend.`, ...prev]);
                               return;
                           }
                           const res = await electronAPI.trainPersona(nameInput.value, text);
                           if (res.status === 'success') {
                               setLogs(prev => [`Persona trained successfully!`, ...prev]);
                           } else {
                               setLogs(prev => [`Training failed: ${res.error}`, ...prev]);
                           }
                       } catch(err: any) {
                           setLogs(prev => [`Training IPC error: ${err.message}`, ...prev]);
                       }
                   };
                   reader.readAsText(file);
                }}
                style={{ backgroundColor: '#10b981', color: '#fff', border: 'none', borderRadius: '6px', padding: '8px 16px', cursor: 'pointer', fontWeight: 600 }}
              >
                Train
              </button>
          </div>
        </div>
      </div>
      )}
    </div>
  );
}
