import { createContext, useContext, useState, useCallback, useRef } from 'react';
import type { ReactNode } from 'react';
import type { GenerationMode, BilingualResult, SSEEvent, PageContext } from '@aigc/shared';
import { startGeneration, continueChat, fetchMessages } from '@/lib/api';
import type { MessageItem } from '@/lib/api';

interface GenerationState {
  loading: boolean;
  streamText: string;
  messages: MessageItem[];
  conversationId: string | null;
  mode: GenerationMode;
  disconnected: boolean;
}

interface GenerationContextValue extends GenerationState {
  setMode: (mode: GenerationMode) => void;
  generate: (promptBrief: string, assetText?: string, assetIds?: string[], pageContext?: PageContext) => void;
  chat: (text: string, intent?: string) => void;
  recover: () => Promise<void>;
  reset: () => void;
  setDisconnected: (v: boolean) => void;
}

const STORAGE_KEY = 'last_conversation_id';

const GenerationContext = createContext<GenerationContextValue | null>(null);

export function GenerationProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<GenerationState>({
    loading: false,
    streamText: '',
    messages: [],
    conversationId: null,
    mode: 'text2img',
    disconnected: false,
  });

  // use ref to avoid stale closures in SSE callbacks
  const stateRef = useRef(state);
  stateRef.current = state;

  const update = useCallback((partial: Partial<GenerationState>) => {
    setState(prev => {
      const next = { ...prev, ...partial };
      stateRef.current = next;
      return next;
    });
  }, []);

  const setMode = useCallback((mode: GenerationMode) => {
    update({ mode });
  }, [update]);

  const setDisconnected = useCallback((v: boolean) => {
    update({ disconnected: v });
  }, [update]);

  const reset = useCallback(() => {
    update({
      conversationId: null,
      messages: [],
      streamText: '',
      loading: false,
      disconnected: false,
    });
    chrome.storage.local.remove(STORAGE_KEY);
  }, [update]);

  const generate = useCallback((
    promptBrief: string,
    assetText?: string,
    assetIds?: string[],
    pageContext?: PageContext,
  ) => {
    const userMsg: MessageItem = {
      id: `temp-user-${Date.now()}`,
      role: 'user',
      content_text: promptBrief,
      content_json: null,
      created_at: new Date().toISOString(),
    };

    update({
      loading: true,
      streamText: '',
      messages: [userMsg],
      conversationId: null,
      disconnected: false,
    });

    startGeneration(
      stateRef.current.mode,
      promptBrief,
      assetText,
      assetIds ?? [],
      (event: SSEEvent) => {
        switch (event.type) {
          case 'message.delta':
            setState(prev => ({ ...prev, streamText: prev.streamText + event.delta }));
            break;
          case 'message.end':
            setState(prev => ({
              ...prev,
              messages: [...prev.messages, {
                id: event.message_id,
                role: 'assistant',
                content_text: '',
                content_json: event.result,
                created_at: new Date().toISOString(),
              }],
              streamText: '',
            }));
            break;
          case 'error':
            update({ loading: false });
            break;
        }
      },
      (headers: Headers) => {
        const cid = headers.get('X-Conversation-Id');
        update({ loading: false, conversationId: cid });
        if (cid) chrome.storage.local.set({ [STORAGE_KEY]: cid });
      },
      (_err) => {
        update({ loading: false, disconnected: true });
      },
      pageContext as Record<string, string | undefined> | undefined,
    );
  }, [update]);

  const chat = useCallback((text: string, intent?: string) => {
    const cid = stateRef.current.conversationId;
    if (!cid || !text.trim()) return;

    const userMsg: MessageItem = {
      id: `temp-user-${Date.now()}`,
      role: 'user',
      content_text: text.trim(),
      content_json: null,
      created_at: new Date().toISOString(),
    };

    setState(prev => ({
      ...prev,
      loading: true,
      streamText: '',
      disconnected: false,
      messages: [...prev.messages, userMsg],
    }));

    continueChat(
      cid,
      text.trim(),
      intent,
      (event: SSEEvent) => {
        switch (event.type) {
          case 'message.delta':
            setState(prev => ({ ...prev, streamText: prev.streamText + event.delta }));
            break;
          case 'message.end':
            setState(prev => ({
              ...prev,
              messages: [...prev.messages, {
                id: event.message_id,
                role: 'assistant',
                content_text: '',
                content_json: event.result,
                created_at: new Date().toISOString(),
              }],
              streamText: '',
            }));
            break;
          case 'error':
            update({ loading: false });
            break;
        }
      },
      () => {
        update({ loading: false });
      },
      (_err) => {
        update({ loading: false, disconnected: true });
      },
    );
  }, [update]);

  const recover = useCallback(async () => {
    const cid = stateRef.current.conversationId;
    if (!cid) return;
    update({ loading: true });
    try {
      const res = await fetchMessages(cid);
      if (res.messages.length > 0) {
        update({ messages: res.messages, streamText: '', disconnected: false, loading: false });
      } else {
        update({ loading: false });
      }
    } catch {
      update({ loading: false });
    }
  }, [update]);

  // restore conversation on mount
  useState(() => {
    chrome.storage.local.get(STORAGE_KEY, async (data) => {
      const cid = data[STORAGE_KEY];
      if (!cid) return;
      try {
        const res = await fetchMessages(cid);
        if (res.messages.length > 0) {
          update({ conversationId: cid, messages: res.messages });
        }
      } catch { /* silent */ }
    });
  });

  return (
    <GenerationContext.Provider
      value={{
        ...state,
        setMode,
        generate,
        chat,
        recover,
        reset,
        setDisconnected,
      }}
    >
      {children}
    </GenerationContext.Provider>
  );
}

export function useGeneration() {
  const ctx = useContext(GenerationContext);
  if (!ctx) throw new Error('useGeneration must be used within GenerationProvider');
  return ctx;
}
