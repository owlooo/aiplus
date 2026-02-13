'use client';

import { useChat } from '@ai-sdk/react';
import { useState, useEffect, useRef } from 'react';
import { Send, X, Loader2, Bot, User } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Markdown } from '@/components/ui/markdown';

interface ChatPanelProps {
  chatType: 'manager' | 'tutor';
  contextId?: string;
  context?: Record<string, unknown>;
  title: string;
  placeholder?: string;
  initialMessage?: string;
  onClose?: () => void;
  className?: string;
}

export function ChatPanel({
  chatType,
  contextId,
  context,
  title,
  placeholder = '메시지를 입력하세요...',
  initialMessage,
  onClose,
  className = '',
}: ChatPanelProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [input, setInput] = useState('');

  const initialMessages = initialMessage
    ? [{
        id: 'init',
        role: 'assistant' as 'assistant' | 'user',
        parts: [{ type: 'text' as const, text: initialMessage }],
      }]
    : [];

  const { messages, sendMessage, status } = useChat({
    id: `${chatType}-${contextId || 'global'}`,
    messages: initialMessages,
  });

  const isLoading = status === 'submitted' || status === 'streaming';

  // 스크롤 자동 하단
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!input.trim() || isLoading) return;
    sendMessage(
      { text: input },
      { body: { chatType, contextId, context } }
    );
    setInput('');
  }

  // 메시지에서 텍스트 추출
  function getMessageText(msg: (typeof messages)[number]): string {
    if (msg.parts) {
      return msg.parts
        .filter((p): p is { type: 'text'; text: string } => p.type === 'text')
        .map(p => p.text)
        .join('');
    }
    return '';
  }

  return (
    <div className={`flex flex-col bg-background border border-border rounded-xl shadow-lg overflow-hidden ${className}`}>
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-muted/30">
        <div className="flex items-center gap-2">
          <div className={`w-7 h-7 rounded-full flex items-center justify-center ${
            chatType === 'manager' ? 'bg-primary/10' : 'bg-accent/10'
          }`}>
            <Bot className={`w-4 h-4 ${chatType === 'manager' ? 'text-primary' : 'text-accent'}`} />
          </div>
          <span className="text-sm font-medium">{title}</span>
        </div>
        {onClose && (
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground transition-colors">
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-3 space-y-3 min-h-0">
        {messages.map((msg) => {
          const text = getMessageText(msg);
          if (!text) return null;

          return (
            <div
              key={msg.id}
              className={`flex gap-2 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              {msg.role === 'assistant' && (
                <div className={`w-6 h-6 rounded-full flex-shrink-0 flex items-center justify-center mt-0.5 ${
                  chatType === 'manager' ? 'bg-primary/10' : 'bg-accent/10'
                }`}>
                  <Bot className={`w-3 h-3 ${chatType === 'manager' ? 'text-primary' : 'text-accent'}`} />
                </div>
              )}
              <div
                className={`max-w-[80%] p-3 rounded-xl text-sm leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-primary text-white rounded-br-sm'
                    : 'bg-muted rounded-bl-sm'
                }`}
              >
                {msg.role === 'assistant' ? (
                  <Markdown content={text} className="prose-xs [&_p]:my-1 [&_pre]:my-1" />
                ) : (
                  text
                )}
              </div>
              {msg.role === 'user' && (
                <div className="w-6 h-6 rounded-full bg-primary/10 flex-shrink-0 flex items-center justify-center mt-0.5">
                  <User className="w-3 h-3 text-primary" />
                </div>
              )}
            </div>
          );
        })}
        {isLoading && messages.length > 0 && messages[messages.length - 1]?.role === 'user' && (
          <div className="flex gap-2 items-start">
            <div className={`w-6 h-6 rounded-full flex-shrink-0 flex items-center justify-center ${
              chatType === 'manager' ? 'bg-primary/10' : 'bg-accent/10'
            }`}>
              <Loader2 className={`w-3 h-3 animate-spin ${chatType === 'manager' ? 'text-primary' : 'text-accent'}`} />
            </div>
            <div className="bg-muted rounded-xl rounded-bl-sm p-3">
              <div className="flex gap-1">
                <div className="w-1.5 h-1.5 bg-muted-foreground/40 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                <div className="w-1.5 h-1.5 bg-muted-foreground/40 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                <div className="w-1.5 h-1.5 bg-muted-foreground/40 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Input */}
      <form onSubmit={handleSubmit} className="px-3 py-3 border-t border-border">
        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={placeholder}
            disabled={isLoading}
            className="flex-1 px-3 py-2 bg-muted border-0 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
          />
          <Button type="submit" disabled={isLoading || !input.trim()} size="sm">
            <Send className="w-4 h-4" />
          </Button>
        </div>
      </form>
    </div>
  );
}
