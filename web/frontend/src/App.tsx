import React, { useState, useEffect, useRef } from 'react';
import { Send, Bot, User, Loader2 } from 'lucide-react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

type Message = {
  role: 'user' | 'assistant';
  content: string;
  type?: 'text' | 'tool_use' | 'approval';
  data?: any;
};

function App() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [status, setStatus] = useState<string>('ready');
  const ws = useRef<WebSocket | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let socket: WebSocket | null = null;
    let reconnectTimer: NodeJS.Timeout;

    const connect = () => {
      socket = new WebSocket('ws://localhost:8000/ws/chat');

      socket.onopen = () => {
        console.log('Connected');
        setLogs(prev => [...prev, `[${new Date().toLocaleTimeString()}] SYSTEM: Connected to server`]);
      };

      socket.onmessage = (event) => {
        const data = JSON.parse(event.data);
        handleMessage(data);
      };

      socket.onclose = () => {
        console.log('Disconnected. Reconnecting...');
        setLogs(prev => [...prev, `[${new Date().toLocaleTimeString()}] SYSTEM: Disconnected. Reconnecting...`]);
        // Try to reconnect after 3 seconds
        reconnectTimer = setTimeout(connect, 3000);
      };

      socket.onerror = (err) => {
        console.error('Socket error:', err);
        socket?.close();
      };

      ws.current = socket;
    };

    connect();

    return () => {
      if (socket) socket.close();
      clearTimeout(reconnectTimer);
    };
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, status]);

  /* New State for Logs */
  const [showLogs, setShowLogs] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);
  const logsEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    logsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs]);

  const addLog = (text: string) => {
    const timestamp = new Date().toLocaleTimeString();
    setLogs(prev => [...prev, `[${timestamp}] ${text}`]);
  };

  const handleMessage = (data: any) => {
    if (data.type === 'token') {
      setMessages(prev => {
        const last = prev[prev.length - 1];
        if (last && last.role === 'assistant' && last.type !== 'tool_use' && last.type !== 'approval') {
          return [...prev.slice(0, -1), { ...last, content: last.content + data.content }];
        } else {
          return [...prev, { role: 'assistant', content: data.content }];
        }
      });
    } else if (data.type === 'system') {
      setMessages(prev => [...prev, { role: 'assistant', content: data.content }]);
      addLog(`SYSTEM: ${data.content}`);
    } else if (data.type === 'status') {
      setStatus(data.content);
      addLog(`STATUS: ${data.content}`);
    } else if (data.type === 'tool_start') {
      const inputStr = JSON.stringify(data.input, null, 2);
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: `Executing: ${data.tool}\nInput: ${inputStr}`,
        type: 'tool_use'
      }]);
      addLog(`TOOL START: ${data.tool} \nINPUT: ${inputStr}`);
    } else if (data.type === 'tool_end') {
      const outputStr = data.output;
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: `Tool Output (${data.tool}):\n${outputStr.slice(0, 200) + (outputStr.length > 200 ? '...' : '')}`,
        type: 'tool_use'
      }]);
      addLog(`TOOL END: ${data.tool} \nOUTPUT: ${outputStr}`);
    } else if (data.type === 'approval') {
      // Handle Approval Request
      const approvalData = data.approval_data;
      // Usually first action request contains description
      const actionReq = approvalData.action_requests?.[0] || {};
      const description = actionReq.description || "Tool action requires approval";

      setMessages(prev => [...prev, {
        role: 'assistant',
        content: description,
        type: 'approval',
        data: data // store full data to reply
      }]);
      addLog(`INTERRUPT: Approval requested for ${description}`);
    } else if (data.type === 'sub_task_start') {
      addLog(`SUB-AGENT START: ${data.task}`);
    } else if (data.type === 'sub_step') {
      addLog(`SUB-AGENT STEP ${data.step}: Observing ${data.current_app}...`);
    }
  };

  const handleApproval = (decision: 'approve' | 'reject', msgData: any) => {
    if (!ws.current || ws.current.readyState !== WebSocket.OPEN) {
      addLog("ERROR: WebSocket not connected. Cannot send approval.");
      return;
    }
    ws.current.send(JSON.stringify({
      type: 'approval_response',
      decision: decision,
      interrupt_id: msgData.interrupt_id
    }));
    addLog(`USER DECISION: ${decision}`);

    // Update UI to show decision was made
    setMessages(prev => prev.map(msg => {
      if (msg === msgData.currentMsg) {
        // Optional: mark as handled
        return { ...msg, handled: true };
      }
      return msg;
    }));
    setStatus('thinking');
  };

  const sendMessage = () => {
    if (!input.trim() || !ws.current || ws.current.readyState !== WebSocket.OPEN) return;

    const text = input;
    setInput('');
    setMessages(prev => [...prev, { role: 'user', content: text }]);
    addLog(`USER: ${text}`);
    ws.current.send(JSON.stringify({ type: 'chat', content: text }));
  };

  return (
    <div className="flex h-screen bg-gray-50 text-gray-900 font-sans overflow-hidden">
      {/* Main Chat Column */}
      <div className="flex-1 flex flex-col h-full min-w-0 transition-all duration-300">
        <header className="bg-white border-b border-gray-200 px-6 py-4 flex items-center gap-3 shrink-0">
          <div className="bg-black text-white p-2 rounded-lg">
            <Bot size={24} />
          </div>
          <h1 className="text-xl font-bold tracking-tight truncate">DeepAgents-AutoGLM Web</h1>
          <div className="ml-auto flex items-center gap-3">
            <button
              onClick={() => setShowLogs(!showLogs)}
              className={cn("px-3 py-1.5 rounded text-sm font-medium border transition-colors",
                showLogs ? "bg-gray-900 text-white border-gray-900" : "bg-white text-gray-700 border-gray-300 hover:bg-gray-50")}
            >
              {showLogs ? 'Hide Logs' : 'Show Logs'}
            </button>
            <span className={cn("inline-block w-2 h-2 rounded-full", ws.current?.readyState === 1 ? "bg-green-500" : "bg-red-500")}></span>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {messages.map((msg, idx) => (
            <div key={idx} className={cn("flex gap-4 max-w-3xl mx-auto", msg.role === 'user' ? "flex-row-reverse" : "")}>
              <div className={cn("w-8 h-8 rounded-full flex items-center justify-center shrink-0", msg.role === 'user' ? "bg-blue-600 text-white" : "bg-gray-200 text-gray-700")}>
                {msg.role === 'user' ? <User size={16} /> : <Bot size={16} />}
              </div>
              <div className={cn("px-5 py-3 rounded-2xl text-sm leading-relaxed shadow-sm max-w-[80%]",
                msg.role === 'user' ? "bg-blue-600 text-white rounded-br-none" : "bg-white border border-gray-100 rounded-bl-none",
                msg.type === 'tool_use' ? "font-mono text-xs bg-gray-50 border-dashed whitespace-pre-wrap" : "",
                msg.type === 'approval' ? "bg-yellow-50 border border-yellow-200" : ""
              )}>
                {msg.type === 'approval' ? (
                  <div className="space-y-3">
                    <div className="font-semibold text-yellow-800 flex items-center gap-2">
                      ⚠️ Approval Required
                    </div>
                    <div className="text-gray-800 whitespace-pre-wrap">{msg.content}</div>
                    <div className="flex gap-2 pt-2">
                      <button
                        onClick={() => handleApproval('approve', msg.data)}
                        className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition shadow-sm"
                      >
                        Approve
                      </button>
                      <button
                        onClick={() => handleApproval('reject', msg.data)}
                        className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition shadow-sm"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                ) : (
                  msg.content
                )}
              </div>
            </div>
          ))}
          {status === 'thinking' && (
            <div className="flex gap-4 max-w-3xl mx-auto">
              <div className="w-8 h-8 rounded-full bg-gray-200 text-gray-700 flex items-center justify-center shrink-0">
                <Loader2 size={16} className="animate-spin" />
              </div>
              <div className="text-gray-400 text-sm flex items-center">Agent is thinking...</div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        <div className="bg-white border-t border-gray-200 p-6 shrink-0">
          <div className="max-w-3xl mx-auto relative">
            <input
              type="text" value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => e.key === 'Enter' && sendMessage()}
              placeholder="Type a message..." className="w-full pl-5 pr-14 py-4 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-black/5 shadow-sm bg-gray-50 focus:bg-white transition-all"
            />
            <button
              onClick={sendMessage} disabled={!input.trim() || status === 'thinking'}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-2 bg-black text-white rounded-lg hover:bg-gray-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              <Send size={18} />
            </button>
          </div>
        </div>
      </div>

      {/* Logs Panel */}
      {showLogs && (
        <div className="w-1/3 bg-[#1e1e1e] text-gray-300 font-mono text-xs flex flex-col border-l border-gray-800 shadow-xl transition-all duration-300">
          <div className="px-4 py-3 border-b border-gray-700 bg-[#252526] text-gray-100 font-semibold flex justify-between items-center">
            <span>Terminal Output</span>
            <button onClick={() => setLogs([])} className="text-gray-500 hover:text-white px-2">Clear</button>
          </div>
          <div className="flex-1 overflow-y-auto p-4 space-y-2">
            {logs.map((log, i) => (
              <div key={i} className="whitespace-pre-wrap break-all border-b border-gray-800 pb-1 mb-1 last:border-0">
                {log}
              </div>
            ))}
            <div ref={logsEndRef} />
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
