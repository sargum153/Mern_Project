"use client";
import React, { useState, useCallback, useEffect, useRef } from 'react';
import Image from "next/image";
// -----------------------------------------------------------------
// 1. REAL SOCKET.IO CLIENT IMPORT:
import { io } from 'socket.io-client';
// -----------------------------------------------------------------

const SERVER_URL = 'http://localhost:4000'; // Match the Node.js server port

interface Message {
  id: number;
  senderId: string;
  text: string;
}

export default function Home() {
  const socketRef = useRef<any>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const [isConnected, setIsConnected] = useState(false);
  const [statusMessage, setStatusMessage] = useState('Disconnected');
  const [loading, setLoading] = useState(false);
  const [userCount, setUserCount] = useState(0);
  const [messages, setMessages] = useState<Message[]>([]);
  const [messageInput, setMessageInput] = useState('');

  // Scroll to the latest message
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(scrollToBottom, [messages]);

  // Effect to clean up the socket when the component unmounts
  useEffect(() => {
    return () => {
      if (socketRef.current && socketRef.current.connected) {
        socketRef.current.disconnect();
      }
    };
  }, []);
  
  // ------------------------------------------------------------------
  // Connection/Disconnection Handlers
  // ------------------------------------------------------------------

  const updateStatus = (status: string) => {
    setStatusMessage(status);
    setLoading(status.includes('...'));
    setIsConnected(status === 'Connected');
  };

  const handleConnect = useCallback(() => {
    if (isConnected || loading) return;

    updateStatus('Connecting...');
    setMessages([{ id: Date.now(), senderId: 'System', text: 'Connecting to server...' }]);

    try {
        // --- REAL SOCKET.IO CONNECTION LOGIC ---
        socketRef.current = io(SERVER_URL); 

        const socket = socketRef.current;

        // On successful connection
        socket.on('connect', () => {
            updateStatus('Connected');
            setMessages(prev => [...prev, { id: Date.now(), senderId: 'System', text: `Connected! Socket ID: ${socket.id}` }]);
            // Optional: Emit an event to request pairing or join a 'stanger' room
            socket.emit('requestPairing'); 
        });

        // Listen for user count updates
        socket.on('userCountUpdate', (count: number) => {
            setUserCount(count);
        });

        // Listen for new chat messages
        socket.on('message', (message: { senderId: string, text: string }) => {
            setMessages(prev => [...prev, { id: Date.now(), senderId: message.senderId, text: message.text }]);
        });

        // Handle connection errors and unexpected disconnections
        socket.on('disconnect', () => {
            updateStatus('Disconnected');
            setMessages(prev => [...prev, { id: Date.now(), senderId: 'System', text: 'Server disconnected or connection lost.' }]);
            socketRef.current = null;
        });
        
        socket.on('connect_error', (err: Error) => {
            console.error("Connection Error:", err.message);
            updateStatus('Disconnected');
            setMessages(prev => [...prev, { id: Date.now(), senderId: 'System', text: 'Connection failed. Ensure the Node server is running.' }]);
        });


    } catch (error) {
        console.error("Connection attempt failed:", error);
        updateStatus('Disconnected');
        setMessages(prev => [...prev, { id: Date.now(), senderId: 'System', text: 'Connection failed. Check server status.' }]);
    }
  }, [isConnected, loading]);

  const handleDisconnect = useCallback(() => {
    if (!isConnected || loading) return;

    updateStatus('Disconnecting...');
    
    // Simulate latency before disconnection completes
    setTimeout(() => {
        if (socketRef.current && socketRef.current.connected) {
            socketRef.current.disconnect();
        }
        socketRef.current = null;
        setUserCount(0);
        updateStatus('Disconnected');
        setMessages(prev => [...prev, { id: Date.now(), senderId: 'System', text: 'Manually disconnected.' }]);
    }, 1000);
    
  }, [isConnected, loading]);
  
  // ------------------------------------------------------------------
  // Chat Handlers
  // ------------------------------------------------------------------

  const handleSendMessage = useCallback((e?: React.FormEvent) => {
    e?.preventDefault();
    const text = messageInput.trim();
    if (!text || !isConnected || !socketRef.current) return;

    // 1. Add message to local state
    const userMessage: Message = { 
        id: Date.now(), 
        senderId: 'Me', 
        text 
    };
    setMessages(prev => [...prev, userMessage]);

    // 2. Emit message to server
    socketRef.current.emit('sendMessage', { 
        text, 
        userId: socketRef.current.id,
        // In a real chat app, you'd include the recipient's ID or room ID here.
    });

    // 3. Clear input
    setMessageInput('');
  }, [messageInput, isConnected]);

  // Constants for styling
  const STATUS_COLOR = {
    'Disconnected': 'bg-gray-500',
    'Connected': 'bg-green-500',
    'Connecting...': 'bg-yellow-500',
    'Disconnecting...': 'bg-red-500',
  };

  const getStatusIcon = () => {
    if (loading) {
      return (
        <svg className="animate-spin h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
        </svg>
      );
    }
    return (
      <svg 
        className={`h-5 w-5 ${isConnected ? 'text-white' : 'text-gray-200'}`} 
        fill="none" 
        viewBox="0 0 24 24" 
        stroke="currentColor"
      >
        {isConnected ? (
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
        ) : (
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
        )}
      </svg>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 font-sans dark:bg-gray-900 p-4">
      <main className="flex w-full max-w-lg flex-col rounded-xl shadow-2xl bg-white dark:bg-gray-800 h-[80vh] min-h-[500px]">
        
        {/* Header and Connection Status */}
        <header className="flex flex-col p-4 border-b border-gray-200 dark:border-gray-700">
          <h1 className="text-2xl font-extrabold text-center text-indigo-500 mb-2">
            Stanger Chat
          </h1>
          <div className="flex items-center justify-between text-sm text-gray-600 dark:text-gray-400">
            <div className="flex items-center">
              <span className={`h-2.5 w-2.5 rounded-full mr-2 ${STATUS_COLOR[statusMessage]} transition-colors`}></span>
              <span className="font-semibold">{statusMessage}</span>
            </div>
            <span>Clients Online: {userCount}</span>
          </div>
          
          {/* Connection Buttons */}
          <div className="flex mt-3 space-x-3">
            <button
              onClick={handleConnect}
              disabled={isConnected || loading}
              className={`flex-1 flex items-center justify-center py-2 px-4 rounded-lg text-white font-medium text-sm transition-colors duration-200
                ${isConnected || loading
                  ? 'bg-gray-600 cursor-not-allowed'
                  : 'bg-green-600 hover:bg-green-500'
                }
              `}
            >
              {getStatusIcon()}
              <span className='ml-2'>Connect</span>
            </button>
            <button
              onClick={handleDisconnect}
              disabled={!isConnected || loading}
              className={`flex-1 flex items-center justify-center py-2 px-4 rounded-lg text-white font-medium text-sm transition-colors duration-200
                ${!isConnected || loading
                  ? 'bg-gray-600 cursor-not-allowed'
                  : 'bg-red-600 hover:bg-red-500'
                }
              `}
            >
              {(loading && statusMessage === 'Disconnecting...') ? getStatusIcon() : null}
              <span className='ml-2'>Disconnect</span>
            </button>
          </div>
        </header>

        {/* Message Window */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-gray-50 dark:bg-gray-900/50">
          {messages.map((msg) => (
            <div key={msg.id} className={`flex ${msg.senderId === 'Me' ? 'justify-end' : 'justify-start'}`}>
              <div 
                className={`max-w-xs md:max-w-md px-4 py-2 rounded-xl text-white shadow 
                  ${msg.senderId === 'Me' 
                    ? 'bg-indigo-500 rounded-br-none' 
                    : msg.senderId === 'System' 
                      ? 'bg-gray-500 text-xs italic'
                      : 'bg-indigo-700 rounded-bl-none'
                  }
                `}
              >
                {msg.senderId !== 'Me' && msg.senderId !== 'System' && (
                    <div className='font-bold text-xs mb-1'>{msg.senderId}</div>
                )}
                {msg.text}
              </div>
            </div>
          ))}
          <div ref={messagesEndRef} />
        </div>

        {/* Message Input */}
        <footer className="p-4 border-t border-gray-200 dark:border-gray-700">
          <form onSubmit={handleSendMessage} className="flex space-x-3">
            <input
              type="text"
              value={messageInput}
              onChange={(e) => setMessageInput(e.target.value)}
              placeholder={isConnected ? "Type a message..." : "Connect to chat..."}
              disabled={!isConnected || loading}
              className="flex-1 p-3 rounded-lg border border-gray-300 dark:border-gray-600 dark:bg-gray-700 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              type="submit"
              disabled={!isConnected || loading || messageInput.trim() === ''}
              className={`p-3 rounded-lg text-white font-bold transition-colors duration-200 
                ${!isConnected || loading || messageInput.trim() === ''
                  ? 'bg-gray-500 cursor-not-allowed'
                  : 'bg-indigo-600 hover:bg-indigo-500'
                }
              `}
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M14 5l7 7m0 0l-7 7m7-7H3" />
              </svg>
            </button>
          </form>
        </footer>
      </main>
    </div>
  );
}