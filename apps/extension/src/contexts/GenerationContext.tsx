import { createContext, useContext, useState, useCallback, useRef, useEffect } from 'react';
import type { ReactNode } from 'react';
import type { GenerationMode, BilingualResult, SSEEvent, PageContext, ComplianceResult } from '@aigc/shared';
import { startGeneration, continueChat, fetchMessages } from '@/lib/api';
import type { MessageItem } from '@/lib/api';
import { mergeAssistantShotImageIntoMessages } from '@/lib/assistant-message';
import { useToast } from '@/contexts/ToastContext';

interface GenerationState {
  loading: boolean;
  streamText: string;
  messages: MessageItem[];
  conversationId: string | null;
  mode: GenerationMode;
  disconnected: boolean;
  complianceLoading: boolean;
  complianceResult: ComplianceResult | null;
}

interface GenerationContextValue extends GenerationState {
  setMode: (mode: GenerationMode) => void;
  generate: (promptBrief: string, assetText?: string, assetIds?: string[], pageContext?: PageContext) => void;
  chat: (text: string, intent?: string) => void;
  recover: () => Promise<void>;
  reset: () => void;
  setDisconnected: (v: boolean) => void;
  /** 分镜「生成画面」成功后合并 URL / asset 到本地消息（已与 PATCH 持久化配合） */
  mergeAssistantShotImage: (messageId: string, shotNo: number, imageUrl: string, assetId?: string | null) => void;
}

const STORAGE_KEY = 'last_conversation_id';

const GenerationContext = createContext<GenerationContextValue | null>(null);

export function GenerationProvider({ children }: { children: ReactNode }) {
  const { toast } = useToast();
  const [state, setState] = useState<GenerationState>({
    loading: false,
    streamText: '',
    messages: [],
    conversationId: null,
    mode: 'image',
    disconnected: false,
    complianceLoading: false,
    complianceResult: null,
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
      complianceLoading: false,
      complianceResult: null,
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
      content_json:
        assetIds && assetIds.length > 0 ? { asset_ids: assetIds } : null,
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
          case 'compliance.start':
            update({ complianceLoading: true, complianceResult: null });
            break;
          case 'compliance.end':
            update({ complianceLoading: false, complianceResult: event.compliance });
            break;
          case 'error':
            toast((event as { message?: string }).message || '生成失败', 'error');
            update({ loading: false, complianceLoading: false });
            break;
        }
      },
      (headers: Headers) => {
        const cid = headers.get('X-Conversation-Id');
        update({ loading: false, conversationId: cid });
        if (cid) chrome.storage.local.set({ [STORAGE_KEY]: cid });
      },
      (err) => {
        toast(err, 'error');
        update({ loading: false, disconnected: true });
        // 自动恢复轮询
        autoRecoverAfterDisconnect();
      },
      pageContext as Record<string, string | undefined> | undefined,
    );
  }, [update, toast]);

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
          case 'compliance.start':
            update({ complianceLoading: true, complianceResult: null });
            break;
          case 'compliance.end':
            update({ complianceLoading: false, complianceResult: event.compliance });
            break;
          case 'error':
            toast((event as { message?: string }).message || '对话失败', 'error');
            update({ loading: false, complianceLoading: false });
            break;
        }
      },
      () => {
        update({ loading: false });
      },
      (err) => {
        toast(err, 'error');
        update({ loading: false, disconnected: true });
        autoRecoverAfterDisconnect();
      },
    );
  }, [update, toast]);

  // 断连后自动轮询恢复
  const autoRecoverTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const autoRecoverAfterDisconnect = useCallback(() => {
    if (autoRecoverTimerRef.current) return;
    let attempts = 0;
    const maxAttempts = 10;
    autoRecoverTimerRef.current = setInterval(async () => {
      attempts++;
      const cid = stateRef.current.conversationId;
      if (!cid || !stateRef.current.disconnected || attempts > maxAttempts) {
        if (autoRecoverTimerRef.current) clearInterval(autoRecoverTimerRef.current);
        autoRecoverTimerRef.current = null;
        return;
      }
      try {
        const res = await fetchMessages(cid);
        const hasAssistant = res.messages.some((m) => m.role === 'assistant');
        if (hasAssistant) {
          update({ messages: res.messages, streamText: '', disconnected: false, loading: false });
          toast('已自动恢复结果', 'success');
          if (autoRecoverTimerRef.current) clearInterval(autoRecoverTimerRef.current);
          autoRecoverTimerRef.current = null;
        }
      } catch { /* silent */ }
    }, 3000);
  }, [update, toast]);

  const mergeAssistantShotImage = useCallback(
    (messageId: string, shotNo: number, imageUrl: string, assetId?: string | null) => {
      setState((prev) => {
        const next = {
          ...prev,
          messages: mergeAssistantShotImageIntoMessages(prev.messages, messageId, shotNo, imageUrl, assetId),
        };
        stateRef.current = next;
        return next;
      });
    },
    [],
  );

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

  useEffect(() => {
    return () => {
      if (autoRecoverTimerRef.current) clearInterval(autoRecoverTimerRef.current);
    };
  }, []);

  useEffect(() => {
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
  }, [update]);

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
        mergeAssistantShotImage,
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
