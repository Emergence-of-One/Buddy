import React, { useState, useRef, useEffect } from 'react';
import { 
  Send, Bot, User, Sparkles, RefreshCw, Copy, Check
} from 'lucide-react';
import { ChatMessage, Tab } from '../types';

interface ChatTabProps {
  onNavigateTab?: (tab: Tab) => void;
}

const PRESET_PROMPTS = [
  {
    label: "Marvel Rivals S0/S1 Meta",
    game: "Marvel Rivals",
    prompt: "Compare Season 0 Iron Man (67.2% WR) & Thor (60.8%) vs Season 1 Invisible Woman (213.9 XP/min, 1158 dmg blocked) and recommend optimal team-ups."
  },
  {
    label: "Forza 313 km/h Dead-Heat",
    game: "Forza Horizon",
    prompt: "Analyze the 00:08.809 dead-heat split at 313 km/h. What differential lock and tire pressure prevents wet street snap oversteer?"
  },
  {
    label: "Cyberpunk CB2077-001 Fix",
    game: "Cyberpunk 2077",
    prompt: "What causes the CB2077-001 mirror crash at 0:35 during Brain Wash Kabayan PISCES, and how do I configure Xbox One Quick Resume?"
  },
  {
    label: "KCD Skalitz Paladin Route",
    game: "Kingdom Come: Deliverance",
    prompt: "Explain the Skalitz time-freeze exploit for Level 10 Vitality and 12 stable world-states."
  }
];

let msgSeq = 0;
function createMsgId(prefix: string): string {
  msgSeq += 1;
  return `${prefix}_${Date.now()}_${msgSeq}`;
}

function getTimestamp(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

const INITIAL_MESSAGES: ChatMessage[] = [
  {
    id: "init_1",
    sender: "buddy",
    content: "Sensei Neural Sync initialized. Operating at 400Mbps throughput and 4ms target latency. What discipline are we refining today?",
    timestamp: "LIVE SYNC",
    category: "general"
  }
];

export const ChatTab: React.FC<ChatTabProps> = ({ onNavigateTab }) => {
  const [messages, setMessages] = useState<ChatMessage[]>(INITIAL_MESSAGES);
  const [input, setInput] = useState("");
  const [selectedGame, setSelectedGame] = useState("Marvel Rivals");
  const [isStreaming, setIsStreaming] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isStreaming]);

  const handleSend = async (customPrompt?: string) => {
    const textToSend = customPrompt || input.trim();
    if (!textToSend || isStreaming) return;

    const userMessage: ChatMessage = {
      id: createMsgId("usr"),
      sender: "user",
      content: textToSend,
      timestamp: getTimestamp(),
      category: "general",
      metadata: { game: selectedGame }
    };

    setMessages(prev => [...prev, userMessage]);
    if (!customPrompt) setInput("");
    setIsStreaming(true);

    const botMessageId = createMsgId("buddy");
    const botPlaceholder: ChatMessage = {
      id: botMessageId,
      sender: "buddy",
      content: "",
      timestamp: getTimestamp(),
      category: "telemetry",
      metadata: { game: selectedGame }
    };

    setMessages(prev => [...prev, botPlaceholder]);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: [...messages, userMessage],
          game: selectedGame,
          prompt: textToSend
        })
      });

      if (!response.body) {
        throw new Error("No readable stream response");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      const textAccumulator = { current: "" };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split("\n\n");

        for (const line of lines) {
          if (line.startsWith("data: ")) {
            const dataStr = line.slice(6).trim();
            if (dataStr === "[DONE]") {
              break;
            }
            try {
              const parsed = JSON.parse(dataStr);
              if (parsed.text) {
                textAccumulator.current += parsed.text;
                const updatedText = textAccumulator.current;
                setMessages(prev => prev.map(msg => 
                  msg.id === botMessageId ? { ...msg, content: updatedText } : msg
                ));
              }
            } catch {
              // Non-JSON line or raw string
              if (dataStr && dataStr !== "[DONE]") {
                textAccumulator.current += dataStr;
                const updatedText = textAccumulator.current;
                setMessages(prev => prev.map(msg => 
                  msg.id === botMessageId ? { ...msg, content: updatedText } : msg
                ));
              }
            }
          }
        }
      }
    } catch (err) {
      console.error("Chat SSE stream failure:", err);
      setMessages(prev => prev.map(msg => 
        msg.id === botMessageId 
          ? { ...msg, content: "⚠️ Connection to Sensei Core interrupted. Fallback telemetry restored: Review your primary cooldown discipline and check VOD timestamps." }
          : msg
      ));
    } finally {
      setIsStreaming(false);
    }
  };

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const clearChat = () => {
    setMessages([
      {
        id: createMsgId("init"),
        sender: "buddy",
        content: "Terminal memory cleared. Ready for fresh telemetry ingestion.",
        timestamp: getTimestamp(),
        category: "general"
      }
    ]);
  };

  return (
    <div className="flex flex-col h-[calc(100vh-14rem)] min-h-[550px] max-w-6xl mx-auto rounded-2xl border border-slate-800 bg-slate-950/70 overflow-hidden shadow-2xl backdrop-blur-md">
      {/* Chat Header */}
      <div className="p-4 border-b border-slate-800 bg-slate-900/60 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-white text-sm">Sensei AI Coach Terminal</span>
              <span className="flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-950 text-emerald-400 border border-emerald-800/40">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                SSE Stream Active
              </span>
            </div>
            <div className="text-[11px] text-slate-400 font-mono">
              Model: gemini-3.8-flash • 400Mbps fiber target • 4ms round-trip
            </div>
          </div>
        </div>

        {/* Quick Tab Links & Game Context Selector */}
        <div className="flex items-center gap-2">
          {onNavigateTab && (
            <div className="hidden md:flex items-center gap-1.5 mr-2">
              <button
                onClick={() => onNavigateTab('clinic')}
                className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-mono cursor-pointer transition-colors"
              >
                Clinic VOD
              </button>
              <button
                onClick={() => onNavigateTab('library')}
                className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-mono cursor-pointer transition-colors"
              >
                Meta Ledger
              </button>
            </div>
          )}
          <label className="text-xs text-slate-400 font-mono">Context:</label>
          <select 
            value={selectedGame}
            onChange={(e) => setSelectedGame(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-800 text-xs font-mono text-slate-200 focus:outline-none focus:border-cyan-500 cursor-pointer"
          >
            <option value="Marvel Rivals">Marvel Rivals (47 Heroes)</option>
            <option value="Forza Horizon">Forza Horizon (313 km/h)</option>
            <option value="Cyberpunk 2077">Cyberpunk 2077 (CB2077-001)</option>
            <option value="Kingdom Come: Deliverance">Kingdom Come: Deliverance</option>
            <option value="Dishonored 2">Dishonored 2</option>
            <option value="General Bedrock">Bedrock General</option>
          </select>

          <button 
            onClick={clearChat}
            className="p-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
            title="Clear Chat History"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Preset Prompts Pill Bar */}
      <div className="px-4 py-2 border-b border-slate-800/60 bg-slate-900/30 overflow-x-auto flex gap-2 no-scrollbar">
        {PRESET_PROMPTS.map((item, idx) => (
          <button
            key={idx}
            onClick={() => {
              setSelectedGame(item.game);
              handleSend(item.prompt);
            }}
            disabled={isStreaming}
            className="shrink-0 px-3 py-1 rounded-full border border-slate-700 bg-slate-800/50 hover:bg-cyan-950/40 hover:border-cyan-500/50 text-[11px] text-slate-300 font-mono flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
          >
            <Sparkles className="w-3 h-3 text-cyan-400" />
            {item.label}
          </button>
        ))}
      </div>

      {/* Messages Stream Feed */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.map((msg) => {
          const isUser = msg.sender === "user";
          return (
            <div 
              key={msg.id}
              className={`flex gap-3 max-w-3xl ${isUser ? "ml-auto flex-row-reverse" : "mr-auto"}`}
            >
              <div className={`w-8 h-8 rounded-lg shrink-0 flex items-center justify-center text-xs font-mono ${
                isUser 
                  ? "bg-cyan-600 text-black font-bold" 
                  : "bg-slate-800 border border-slate-700 text-cyan-400"
              }`}>
                {isUser ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
              </div>

              <div className="space-y-1">
                <div className={`p-4 rounded-2xl text-xs md:text-sm leading-relaxed ${
                  isUser 
                    ? "bg-cyan-600/20 border border-cyan-500/40 text-slate-100 rounded-tr-none" 
                    : "bg-slate-900/90 border border-slate-800 text-slate-200 rounded-tl-none"
                }`}>
                  {msg.content ? (
                    <div className="whitespace-pre-wrap font-sans">
                      {msg.content}
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 text-cyan-400 font-mono text-xs">
                      <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping"></span>
                      Sensei streaming response...
                    </div>
                  )}
                </div>

                <div className={`flex items-center gap-2 px-1 text-[10px] font-mono text-slate-500 ${isUser ? "justify-end" : "justify-start"}`}>
                  <span>{msg.timestamp}</span>
                  {msg.metadata?.game && <span>• {msg.metadata.game}</span>}
                  {!isUser && msg.content && (
                    <button 
                      onClick={() => copyToClipboard(msg.content, msg.id)}
                      className="hover:text-slate-300 ml-1 transition-colors cursor-pointer"
                      title="Copy response"
                    >
                      {copiedId === msg.id ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
        <div ref={messagesEndRef} />
      </div>

      {/* Input Bar */}
      <div className="p-4 border-t border-slate-800 bg-slate-900/60">
        <form 
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={`Ask Sensei about ${selectedGame} telemetry, mechanics, or VOD issues...`}
            disabled={isStreaming}
            className="flex-1 px-4 py-3 rounded-xl border border-slate-700 bg-slate-950 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 font-sans"
          />
          <button
            type="submit"
            disabled={!input.trim() || isStreaming}
            className="px-5 py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-black font-bold text-sm flex items-center gap-2 shadow-lg shadow-cyan-500/20 disabled:opacity-40 disabled:pointer-events-none transition-all cursor-pointer"
          >
            {isStreaming ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <>
                <Send className="w-4 h-4" />
                <span className="hidden sm:inline">Send</span>
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
};
