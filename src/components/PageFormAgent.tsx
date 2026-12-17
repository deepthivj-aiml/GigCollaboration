import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Circle,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { OwnProfile } from '../lib/profile-validation.ts';
import type {
  AgentAction,
  AgentFormType,
  AgentNeededChoice,
} from '../lib/form-agent.ts';

export type { AgentAction, AgentFormType, AgentNeededChoice };

export interface AgentColumnStatus {
  key: string;
  label: string;
  filled: boolean;
}

export interface AgentQuickAction {
  label: string;
  prompt: string;
}

export interface AgentActionResult {
  ok: boolean;
  message: string;
  linkLabel?: string;
  linkRoute?: string;
}

export interface FormAgentRegistration {
  formType: AgentFormType;
  pageTitle: string;
  columns: AgentColumnStatus[];
  currentValues: Record<string, unknown>;
  contextHint?: string;
  quickActions?: AgentQuickAction[];
  onApplyFields: (updates: Record<string, unknown>) => void;
  onExecuteAction?: (
    action: AgentAction,
    mergedValues: Record<string, unknown>,
  ) => Promise<AgentActionResult | void>;
}

interface RegistrationMeta {
  id: string;
  formType: AgentFormType;
  pageTitle: string;
  columns: AgentColumnStatus[];
  contextHint?: string;
  quickActions?: AgentQuickAction[];
}

interface DynamicRegRefs {
  currentValues: Record<string, unknown>;
  onApplyFields: (updates: Record<string, unknown>) => void;
  onExecuteAction?: (
    action: AgentAction,
    mergedValues: Record<string, unknown>,
  ) => Promise<AgentActionResult | void>;
  contextHint: string;
}

interface FormAgentContextValue {
  registration: RegistrationMeta | null;
  drawerOpen: boolean;
  setDrawerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  openWithPrompt: (prompt: string) => void;
  pendingQuickPrompt: string | null;
  clearPendingQuickPrompt: () => void;
  getCurrentValues: () => Record<string, unknown>;
  applyFields: (updates: Record<string, unknown>) => void;
  executeAction: (
    action: AgentAction,
    mergedValues: Record<string, unknown>,
  ) => Promise<AgentActionResult | void>;
  register: (id: string, reg: FormAgentRegistration) => void;
  unregister: (id: string) => void;
  updateDynamicRefs: (
    id: string,
    currentValues: Record<string, unknown>,
    onApplyFields: (updates: Record<string, unknown>) => void,
    contextHint?: string,
    onExecuteAction?: FormAgentRegistration['onExecuteAction'],
  ) => void;
}

const FormAgentContext = createContext<FormAgentContextValue | null>(null);

export function useAgentControls() {
  const ctx = useContext(FormAgentContext);
  return {
    openAgent: (prompt?: string) => {
      if (!ctx) return;
      if (prompt) {
        ctx.openWithPrompt(prompt);
      } else {
        ctx.setDrawerOpen(true);
      }
    },
  };
}

export function FormAgentProvider({
  children,
  isSignedIn,
  currentUser,
  onSignIn,
  onNavigate,
  globalContextHint = '',
}: {
  children: React.ReactNode;
  isSignedIn: boolean;
  currentUser: OwnProfile | null;
  onSignIn: () => void;
  onNavigate: (hash: string) => void;
  globalContextHint?: string;
}) {
  const [stack, setStack] = useState<RegistrationMeta[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [pendingQuickPrompt, setPendingQuickPrompt] = useState<string | null>(null);
  const dynamicRefsMap = useRef<Map<string, DynamicRegRefs>>(new Map());

  const activeRegistration = stack.length > 0 ? stack[stack.length - 1] : null;
  const activeIdRef = useRef<string | null>(null);
  activeIdRef.current = activeRegistration?.id ?? null;

  const register = useCallback((id: string, reg: FormAgentRegistration) => {
    dynamicRefsMap.current.set(id, {
      currentValues: reg.currentValues,
      onApplyFields: reg.onApplyFields,
      onExecuteAction: reg.onExecuteAction,
      contextHint: reg.contextHint ?? '',
    });
    const nextMeta: RegistrationMeta = {
      id,
      formType: reg.formType,
      pageTitle: reg.pageTitle,
      columns: reg.columns,
      contextHint: reg.contextHint,
      quickActions: reg.quickActions,
    };
    setStack((prev) => {
      const idx = prev.findIndex((item) => item.id === id);
      if (idx === -1) return [...prev, nextMeta];
      const next = [...prev];
      next[idx] = nextMeta;
      return next;
    });
  }, []);

  const unregister = useCallback((id: string) => {
    dynamicRefsMap.current.delete(id);
    setStack((prev) =>
      prev.some((item) => item.id === id) ? prev.filter((item) => item.id !== id) : prev,
    );
  }, []);

  const updateDynamicRefs = useCallback(
    (
      id: string,
      currentValues: Record<string, unknown>,
      onApplyFields: (updates: Record<string, unknown>) => void,
      contextHint?: string,
      onExecuteAction?: FormAgentRegistration['onExecuteAction'],
    ) => {
      const prev = dynamicRefsMap.current.get(id);
      dynamicRefsMap.current.set(id, {
        currentValues,
        onApplyFields,
        onExecuteAction: onExecuteAction ?? prev?.onExecuteAction,
        contextHint: contextHint ?? prev?.contextHint ?? '',
      });
    },
    [],
  );

  const runGlobalFallbackAction = useCallback(
    async (action: AgentAction): Promise<AgentActionResult> => {
      if (action.type === 'navigate' && action.targetRoute) {
        onNavigate(action.targetRoute);
        return {
          ok: true,
          message: `Navigated to ${action.targetRoute}.`,
        };
      }

      if (action.type === 'create_idea') {
        const draft = action.payload ?? {};
        const title = typeof draft.title === 'string' ? draft.title.trim() : '';
        const summary = typeof draft.summary === 'string' ? draft.summary.trim() : '';
        const goal = typeof draft.goal === 'string' ? draft.goal.trim() : '';
        if (title.length < 4 || summary.length < 20 || goal.length < 10) {
          return {
            ok: false,
            message:
              'Please share a project title, brief summary, and goal so I can publish it.',
          };
        }

        const res = await authFetch('/api/ideas', {
          method: 'POST',
          body: JSON.stringify({
            title,
            field: typeof draft.field === 'string' ? draft.field : 'Open Science & Tools',
            summary,
            goal,
            rolesNeeded:
              Array.isArray(draft.rolesNeeded) && draft.rolesNeeded.length > 0
                ? draft.rolesNeeded
                : ['Collaborator'],
            skillsNeeded: Array.isArray(draft.skillsNeeded) ? draft.skillsNeeded : [],
            commitment:
              typeof draft.commitment === 'string' ? draft.commitment : '5-10 hrs/wk',
            compensationType:
              typeof draft.compensationType === 'string' ? draft.compensationType : 'unpaid',
            compensationDetails:
              typeof draft.compensationDetails === 'string' ? draft.compensationDetails : '',
            isDetailsPrivate: Boolean(draft.isDetailsPrivate),
            privateDetails:
              typeof draft.privateDetails === 'string' ? draft.privateDetails : '',
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          return {
            ok: false,
            message: data.error || 'Could not create the project idea.',
          };
        }
        const route = `#/ideas/${encodeURIComponent(data.idea.id)}`;
        onNavigate(route);
        return {
          ok: true,
          message: `Created project "${data.idea.title}".`,
          linkLabel: 'Open project',
          linkRoute: route,
        };
      }

      if (action.type === 'send_request' && action.targetId) {
        const draft = action.payload ?? {};
        const roleApplied =
          typeof draft.roleApplied === 'string' && draft.roleApplied.trim()
            ? draft.roleApplied.trim()
            : 'Collaborator';
        const note =
          typeof draft.note === 'string' && draft.note.trim().length >= 10
            ? draft.note.trim()
            : currentUser?.headline
              ? `Hi! I'm ${currentUser.displayName} (${currentUser.headline}) and I would love to join as ${roleApplied}.`
              : `Hi! I would love to collaborate on this project in the ${roleApplied} role.`;

        const res = await authFetch(
          `/api/ideas/${encodeURIComponent(action.targetId)}/requests`,
          {
            method: 'POST',
            body: JSON.stringify({ roleApplied, note }),
          },
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          return {
            ok: false,
            message: data.error || 'Could not send collaboration request.',
          };
        }
        const route = `#/ideas/${encodeURIComponent(action.targetId)}`;
        onNavigate(route);
        return {
          ok: true,
          message: `Sent collaboration request for role "${roleApplied}".`,
          linkLabel: 'View request status',
          linkRoute: '#/requests',
        };
      }

      if (action.type === 'decide_request' && action.targetId && action.decision) {
        const res = await authFetch(
          `/api/requests/${encodeURIComponent(action.targetId)}/decide`,
          {
            method: 'POST',
            body: JSON.stringify({ decision: action.decision }),
          },
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          return {
            ok: false,
            message: data.error || 'Could not process request decision.',
          };
        }
        return {
          ok: true,
          message:
            action.decision === 'accepted'
              ? 'Request accepted and workspace unlocked.'
              : 'Request declined.',
          linkLabel: action.decision === 'accepted' ? 'Open workspace' : undefined,
          linkRoute:
            action.decision === 'accepted' && data.ideaId
              ? `#/projects/${encodeURIComponent(data.ideaId)}`
              : undefined,
        };
      }

      return {
        ok: false,
        message: 'Open the matching page to complete this action.',
      };
    },
    [currentUser, onNavigate],
  );

  const openWithPrompt = useCallback((prompt: string) => {
    setDrawerOpen(true);
    setPendingQuickPrompt(prompt);
  }, []);

  const clearPendingQuickPrompt = useCallback(() => {
    setPendingQuickPrompt(null);
  }, []);

  const userSummary = currentUser
    ? `Signed-in user: ${currentUser.displayName} (${currentUser.headline || 'Researcher'}; skills: ${currentUser.skills.join(', ') || 'none listed'})`
    : 'Visitor not signed in';

  const effectiveReg: RegistrationMeta = useMemo(
    () =>
      activeRegistration ?? {
        id: 'global-assistant',
        formType: 'assistant',
        pageTitle: 'Colloquium',
        columns: [],
        contextHint: [userSummary, globalContextHint].filter(Boolean).join(' | '),
        quickActions: [
          {
            label: 'Create a project for me',
            prompt:
              'Create a project for me about an open-source research tool, and fill out all details.',
          },
          { label: 'View my requests', prompt: 'Take me to my collaboration requests.' },
          { label: 'Open my projects', prompt: 'Take me to my project workspaces.' },
        ],
      },
    [activeRegistration, globalContextHint, userSummary],
  );

  const value = useMemo<FormAgentContextValue>(
    () => ({
      registration: effectiveReg,
      drawerOpen,
      setDrawerOpen,
      openWithPrompt,
      pendingQuickPrompt,
      clearPendingQuickPrompt,
      getCurrentValues: () => {
        const entry = activeIdRef.current
          ? dynamicRefsMap.current.get(activeIdRef.current)
          : undefined;
        const pageHint = entry?.contextHint ?? '';
        return {
          ...(entry?.currentValues ?? {}),
          __contextHint: [userSummary, pageHint, globalContextHint]
            .filter(Boolean)
            .join(' | '),
        };
      },
      applyFields: (updates) => {
        const entry = activeIdRef.current
          ? dynamicRefsMap.current.get(activeIdRef.current)
          : undefined;
        entry?.onApplyFields(updates);
      },
      executeAction: async (action, mergedValues) => {
        const entry = activeIdRef.current
          ? dynamicRefsMap.current.get(activeIdRef.current)
          : undefined;
        if (entry?.onExecuteAction) {
          const res = await entry.onExecuteAction(action, mergedValues);
          if (res) return res;
        }
        return runGlobalFallbackAction(action);
      },
      register,
      unregister,
      updateDynamicRefs,
    }),
    [
      clearPendingQuickPrompt,
      drawerOpen,
      effectiveReg,
      globalContextHint,
      openWithPrompt,
      pendingQuickPrompt,
      register,
      runGlobalFallbackAction,
      unregister,
      updateDynamicRefs,
      userSummary,
    ],
  );

  return (
    <FormAgentContext.Provider value={value}>
      {children}
      <PageFormAgentDrawer
        isSignedIn={isSignedIn}
        onSignIn={onSignIn}
        onNavigate={onNavigate}
      />
    </FormAgentContext.Provider>
  );
}

export function useRegisterFormAgent(reg: FormAgentRegistration | null) {
  const ctx = useContext(FormAgentContext);
  const id = useId();
  const columnsSignature = reg
    ? `${reg.formType}|${reg.pageTitle}|${reg.columns
        .map((c) => `${c.key}:${c.filled ? '1' : '0'}`)
        .join(',')}`
    : 'none';

  useEffect(() => {
    if (!ctx) return;
    if (!reg) {
      ctx.unregister(id);
      return;
    }
    ctx.register(id, reg);
  }, [columnsSignature, Boolean(ctx), id]);

  useEffect(() => {
    if (!ctx || !reg) return;
    ctx.updateDynamicRefs(
      id,
      reg.currentValues,
      reg.onApplyFields,
      reg.contextHint,
      reg.onExecuteAction,
    );
  });

  useEffect(() => {
    return () => {
      ctx?.unregister(id);
    };
  }, [id]);
}

function buildInitialQuestion(
  formType: AgentFormType,
  columns: AgentColumnStatus[],
): string {
  const missing = columns.filter((c) => !c.filled).map((c) => c.label);
  if (columns.length > 0 && missing.length === 0) {
    return 'All columns on this page are filled. Ask me to refine any field or submit it for you.';
  }

  switch (formType) {
    case 'profile':
      return 'Tell me about your background, skills, and how many hours per week you can commit—I will predict your profile columns and ask if anything is missing.';
    case 'idea':
      return 'Describe your project idea by voice. I will predict the title, field, summary, goal, roles, and skills, and ask you for weekly hours or compensation.';
    case 'publish':
      return 'Tell me your results for the public abstract and any repository, demo, or paper links to publish.';
    case 'request':
      return 'Tell me which role fits you and why you want to collaborate—I will draft and submit your request.';
    case 'workspace':
      return 'Speak to add a milestone, save a shared link, or send a message to your team.';
    case 'report':
      return 'Explain what happened and I will select the reason and fill moderator details.';
    case 'explore':
      return 'Speak to filter projects, create a new project by voice, or request to join one.';
    case 'assistant':
      return 'Tell me what you want to do—create a project, request to join one, manage requests, or open a page.';
  }
}

function getDefaultQuickActions(formType: AgentFormType): AgentQuickAction[] {
  switch (formType) {
    case 'profile':
      return [
        { label: 'Save my profile', prompt: 'Save my profile now.' },
        {
          label: 'Suggest bio from skills',
          prompt: 'Write a concise 2-sentence bio using my headline and skills.',
        },
      ];
    case 'idea':
      return [
        {
          label: 'Draft & create from topic',
          prompt:
            'Create a project for me about an open-source research benchmark with complete fields and publish it.',
        },
        { label: 'Publish this idea', prompt: 'Publish this idea now with the filled columns.' },
      ];
    case 'request':
      return [
        {
          label: 'Draft & send request',
          prompt: 'Draft a tailored introduction note from my profile and send this request for me.',
        },
      ];
    case 'workspace':
      return [
        {
          label: 'Add a milestone',
          prompt: 'Add a milestone called "Complete initial prototype evaluation" due next Friday.',
        },
        {
          label: 'Post team check-in',
          prompt: 'Send a team message asking everyone for an async progress check-in.',
        },
      ];
    case 'publish':
      return [
        { label: 'Save draft', prompt: 'Save the publication draft now.' },
        { label: 'Approve revision', prompt: 'Approve the current publication revision for me.' },
      ];
    case 'explore':
      return [
        {
          label: 'Create project for me',
          prompt:
            'Create a project for me about an open AI & Climate modeling dataset needing Python and ML engineers.',
        },
        {
          label: 'Filter AI projects',
          prompt: 'Filter projects in AI & Machine Learning.',
        },
      ];
    case 'report':
      return [{ label: 'Submit report', prompt: 'Submit this safety report now.' }];
    case 'assistant':
      return [
        {
          label: 'Create project for me',
          prompt: 'Create a project for me about an open scientific software tool.',
        },
        { label: 'Open my projects', prompt: 'Take me to my project workspaces.' },
      ];
  }
}

interface ChatMessage {
  id: string;
  role: 'agent' | 'user';
  text: string;
  updatedKeys?: string[];
  actionReceipt?: AgentActionResult;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] ?? '' : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Could not read recorded audio.'));
    reader.readAsDataURL(blob);
  });
}

function pickSupportedAudioMime(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

type MicPermissionState = 'prompt' | 'granted' | 'denied' | 'unsupported';
type AgentMode = 'voice' | 'chat';

function PageFormAgentDrawer({
  isSignedIn,
  onSignIn,
  onNavigate,
}: {
  isSignedIn: boolean;
  onSignIn: () => void;
  onNavigate: (hash: string) => void;
}) {
  const ctx = useContext(FormAgentContext);
  const registration = ctx?.registration ?? null;
  const open = ctx?.drawerOpen ?? false;
  const setOpen = ctx?.setDrawerOpen ?? (() => {});

  const [mode, setMode] = useState<AgentMode>('voice');
  const [voiceReplyEnabled, setVoiceReplyEnabled] = useState(true);
  const [speaking, setSpeaking] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [neededChoices, setNeededChoices] = useState<AgentNeededChoice[]>([]);
  const [selectedChoices, setSelectedChoices] = useState<Record<string, string>>({});
  const [draftText, setDraftText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [micPermission, setMicPermission] = useState<MicPermissionState>('prompt');
  const [requestingMic, setRequestingMic] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [audioLevels, setAudioLevels] = useState<number[]>(Array(12).fill(0.15));

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const cancelRecordingRef = useRef(false);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const speechSupported =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined';

  const stopSpeech = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
  }, []);

  const speakReply = useCallback(
    (text: string, force = false) => {
      if (!speechSupported) return;
      if (!force && (!voiceReplyEnabled || mode !== 'voice' || !open)) return;
      const clean = text.trim();
      if (!clean) return;
      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(clean);
        utterance.rate = 1.03;
        utterance.pitch = 1.0;
        utterance.onstart = () => setSpeaking(true);
        utterance.onend = () => setSpeaking(false);
        utterance.onerror = () => setSpeaking(false);
        window.speechSynthesis.speak(utterance);
      } catch {
        setSpeaking(false);
      }
    },
    [mode, open, speechSupported, voiceReplyEnabled],
  );

  const stopMediaTracks = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
    setRecording(false);
    setRecordSeconds(0);
    setAudioLevels(Array(12).fill(0.15));
  };

  // Query live browser microphone permission state
  useEffect(() => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setMicPermission('unsupported');
      return;
    }

    let permStatus: PermissionStatus | null = null;
    let active = true;

    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'microphone' as PermissionName })
        .then((status) => {
          if (!active) return;
          permStatus = status;
          setMicPermission(status.state as MicPermissionState);
          status.onchange = () => {
            if (active) setMicPermission(status.state as MicPermissionState);
          };
        })
        .catch(() => {
          if (active) setMicPermission('prompt');
        });
    }

    return () => {
      active = false;
      if (permStatus) permStatus.onchange = null;
    };
  }, []);

  // Reset conversation cleanly when switching pages/forms
  useEffect(() => {
    stopMediaTracks();
    stopSpeech();
    setError(null);
    setNeededChoices([]);
    setSelectedChoices({});
    if (!registration) {
      setMessages([]);
      return;
    }
    setMessages([
      {
        id: 'init',
        role: 'agent',
        text: buildInitialQuestion(registration.formType, registration.columns),
      },
    ]);
  }, [registration?.formType, registration?.pageTitle, stopSpeech]);

  useEffect(() => {
    if (!open || mode !== 'voice' || !voiceReplyEnabled) {
      stopSpeech();
    }
  }, [open, mode, voiceReplyEnabled, stopSpeech]);

  useEffect(() => {
    if (open && mode === 'chat') {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, open, mode]);

  useEffect(() => {
    return () => {
      stopMediaTracks();
      stopSpeech();
    };
  }, [stopSpeech]);

  const submitAnswer = async (payload: {
    textAnswer?: string;
    audioBase64?: string;
    mimeType?: string;
  }) => {
    if (!ctx || !registration) return;
    stopSpeech();
    setSending(true);
    setError(null);
    setSelectedChoices({});

    const rawValues = ctx.getCurrentValues();
    const contextHint =
      typeof rawValues.__contextHint === 'string' ? rawValues.__contextHint : '';
    const cleanValues = { ...rawValues };
    delete cleanValues.__contextHint;

    const history = messages.map((m) => ({ role: m.role, text: m.text }));

    try {
      const res = await authFetch('/api/ai/form-agent', {
        method: 'POST',
        body: JSON.stringify({
          formType: registration.formType,
          currentValues: cleanValues,
          history,
          contextHint,
          ...payload,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Voice agent could not process your input.');
        return;
      }

      const updates =
        data.updates && typeof data.updates === 'object'
          ? (data.updates as Record<string, unknown>)
          : {};
      const updatedKeys = Object.keys(updates);

      if (updatedKeys.length > 0) {
        ctx.applyFields(updates);
      }

      const nextChoices: AgentNeededChoice[] = Array.isArray(data.neededChoices)
        ? (data.neededChoices as AgentNeededChoice[])
        : [];
      setNeededChoices(nextChoices);

      let actionReceipt: AgentActionResult | undefined;
      const action = data.action as AgentAction | undefined;
      if (action && action.type !== 'none' && action.executeNow) {
        const mergedValues = {
          ...cleanValues,
          ...updates,
          ...(action.payload ?? {}),
        };
        const execResult = await ctx.executeAction(action, mergedValues);
        if (execResult) {
          actionReceipt = execResult;
        }
      }

      const userBubbleText =
        (typeof data.transcript === 'string' && data.transcript.trim()) ||
        payload.textAnswer ||
        '(Voice input)';

      setMessages((prev) => [
        ...prev,
        {
          id: `u-${Date.now()}`,
          role: 'user',
          text: userBubbleText,
        },
        {
          id: `a-${Date.now() + 1}`,
          role: 'agent',
          text: data.assistantReply,
          updatedKeys,
          actionReceipt,
        },
      ]);
      setDraftText('');

      if (typeof data.assistantReply === 'string') {
        speakReply(data.assistantReply);
      }
    } catch {
      setError('Could not reach the voice agent. Please try again.');
    } finally {
      setSending(false);
    }
  };

  // Auto-run quick prompts triggered from other buttons on the page
  useEffect(() => {
    if (!ctx?.pendingQuickPrompt || !open || !isSignedIn || sending) return;
    const prompt = ctx.pendingQuickPrompt;
    ctx.clearPendingQuickPrompt();
    void submitAnswer({ textAnswer: prompt });
  }, [ctx?.pendingQuickPrompt, open, isSignedIn, sending]);

  if (!registration) {
    return null;
  }

  const filledCount = registration.columns.filter((c) => c.filled).length;
  const totalCount = registration.columns.length;
  const progressPct = totalCount > 0 ? Math.round((filledCount / totalCount) * 100) : 0;
  const quickActions =
    registration.quickActions && registration.quickActions.length > 0
      ? registration.quickActions
      : getDefaultQuickActions(registration.formType);

  const latestAgentMessage = [...messages].reverse().find((m) => m.role === 'agent');
  const latestUserMessage = [...messages].reverse().find((m) => m.role === 'user');
  const selectedChoiceCount = Object.keys(selectedChoices).length;

  const handleRequestMicPermission = async () => {
    setError(null);
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setMicPermission('unsupported');
      return;
    }

    setRequestingMic(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
      setMicPermission('granted');
    } catch (err: unknown) {
      const isDenied =
        err instanceof Error &&
        (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError');
      if (isDenied) {
        setMicPermission('denied');
        setError(
          'Microphone permission is blocked. Allow microphone access in your browser bar, then tap Retry.',
        );
      } else {
        setError('No working microphone detected. You can switch to Chat or tap choices.');
      }
    } finally {
      setRequestingMic(false);
    }
  };

  const handleTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draftText.trim();
    if (!trimmed || sending) return;
    await submitAnswer({ textAnswer: trimmed });
  };

  const handleChoiceSelect = async (fieldKey: string, option: string) => {
    if (sending) return;
    if (neededChoices.length <= 1) {
      await submitAnswer({ textAnswer: `${fieldKey}: ${option}` });
      return;
    }

    const updated = { ...selectedChoices, [fieldKey]: option };
    setSelectedChoices(updated);

    // When all displayed choice prompts are answered, send them together automatically
    const allAnswered = neededChoices.every((c) => Boolean(updated[c.fieldKey]));
    if (allAnswered) {
      const combined = neededChoices
        .map((c) => `${c.fieldKey}: ${updated[c.fieldKey]}`)
        .join('; ');
      await submitAnswer({ textAnswer: combined });
    }
  };

  const handleConfirmSelectedChoices = async () => {
    if (sending || selectedChoiceCount === 0) return;
    const combined = Object.entries(selectedChoices)
      .map(([key, val]) => `${key}: ${val}`)
      .join('; ');
    await submitAnswer({ textAnswer: combined });
  };

  const startWaveformMonitor = (stream: MediaStream) => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const audioCtx = new AudioCtx();
      audioContextRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);
      const dataArray = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        analyser.getByteFrequencyData(dataArray);
        const bars = Array.from({ length: 12 }, (_, idx) => {
          const val = dataArray[idx * 2] ?? 0;
          return Math.max(0.15, Math.min(1, val / 180));
        });
        setAudioLevels(bars);
        rafRef.current = window.requestAnimationFrame(tick);
      };
      rafRef.current = window.requestAnimationFrame(tick);
    } catch {
      // Waveform optional; recording still proceeds
    }
  };

  const handleStartRecording = async () => {
    setError(null);
    stopSpeech();
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setMicPermission('unsupported');
      setError('Voice recording is unavailable in this browser. Switch to Chat to type.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      setMicPermission('granted');
      mediaStreamRef.current = stream;
      startWaveformMonitor(stream);

      const mimeType = pickSupportedAudioMime();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      cancelRecordingRef.current = false;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        const wasCancelled = cancelRecordingRef.current;
        const recordedType = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: recordedType });
        stopMediaTracks();

        if (wasCancelled) return;
        if (blob.size < 200) {
          setError('Recording was too short. Speak for at least one second.');
          return;
        }
        const base64Data = await blobToBase64(blob);
        await submitAnswer({
          audioBase64: base64Data,
          mimeType: recordedType,
        });
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setRecording(true);
      setRecordSeconds(0);
      timerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch (err: unknown) {
      stopMediaTracks();
      const isDenied =
        err instanceof Error &&
        (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError');
      if (isDenied) {
        setMicPermission('denied');
        setError(
          'Microphone permission was denied. Allow microphone access in your browser bar or switch to Chat.',
        );
      } else {
        setError('Could not start microphone recording. Check your audio input or use Chat.');
      }
    }
  };

  const handleStopAndSendVoice = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      cancelRecordingRef.current = false;
      mediaRecorderRef.current.stop();
    }
  };

  const handleCancelVoice = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      cancelRecordingRef.current = true;
      mediaRecorderRef.current.stop();
    } else {
      stopMediaTracks();
    }
  };

  const handleReset = () => {
    stopMediaTracks();
    stopSpeech();
    setError(null);
    setNeededChoices([]);
    setSelectedChoices({});
    setMessages([
      {
        id: `init-${Date.now()}`,
        role: 'agent',
        text: buildInitialQuestion(registration.formType, registration.columns),
      },
    ]);
  };

  const handleColumnClick = (col: AgentColumnStatus) => {
    setMode('chat');
    setDraftText(col.filled ? `Update ${col.label} to ` : `Set ${col.label}: `);
    window.setTimeout(() => inputRef.current?.focus(), 40);
  };

  const renderNeededChoices = () => {
    if (neededChoices.length === 0) return null;
    return (
      <div className="space-y-2.5">
        {neededChoices.map((choice) => {
          const picked = selectedChoices[choice.fieldKey];
          return (
            <div
              key={choice.fieldKey}
              className="rounded-lg border border-blue-200 bg-blue-50/50 p-3 space-y-2"
            >
              <p className="text-xs font-medium text-stone-900">{choice.question}</p>
              <div className="flex flex-wrap gap-1.5">
                {choice.options.map((opt) => {
                  const isSelected = picked === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      disabled={sending}
                      onClick={() => handleChoiceSelect(choice.fieldKey, opt)}
                      className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-50 ${
                        isSelected
                          ? 'border-blue-800 bg-blue-800 text-white'
                          : 'border-stone-300 bg-white text-stone-800 hover:border-blue-800 hover:text-blue-800'
                      }`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}

        {neededChoices.length > 1 && selectedChoiceCount > 0 && (
          <div className="flex justify-end">
            <button
              type="button"
              disabled={sending}
              onClick={handleConfirmSelectedChoices}
              className="rounded-lg bg-blue-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-900 disabled:opacity-50 whitespace-nowrap"
            >
              Apply selected ({selectedChoiceCount})
            </button>
          </div>
        )}
      </div>
    );
  };

  const renderMicPermissionBanner = () => {
    if (!isSignedIn || micPermission === 'granted' || micPermission === 'unsupported') {
      return null;
    }
    return (
      <div className="rounded-lg border border-stone-200 bg-[#FAF9F6] px-3 py-2.5 flex items-center justify-between gap-2.5">
        <div className="flex items-start gap-2 min-w-0">
          {micPermission === 'denied' ? (
            <ShieldAlert className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
          ) : (
            <Mic className="h-4 w-4 text-blue-800 shrink-0 mt-0.5" aria-hidden="true" />
          )}
          <div className="text-[11px] text-stone-700 leading-snug">
            {micPermission === 'denied' ? (
              <>
                <span className="font-semibold text-stone-900 block">
                  Microphone blocked in browser
                </span>
                Allow mic in the address bar icon, then tap Retry.
              </>
            ) : (
              <>
                <span className="font-semibold text-stone-900 block">
                  Allow microphone access
                </span>
                Speak naturally so I can predict and fill your columns.
              </>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={handleRequestMicPermission}
          disabled={requestingMic}
          className="inline-flex items-center gap-1 rounded-md bg-stone-900 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-stone-800 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <RefreshCw
            className={`h-3 w-3 ${requestingMic ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          {micPermission === 'denied' ? 'Retry mic' : 'Allow mic'}
        </button>
      </div>
    );
  };

  return (
    <div className="fixed bottom-5 right-5 z-[60] flex flex-col items-end gap-3">
      {open && (
        <section
          aria-label="Colloquium Voice Agent"
          className="w-[calc(100vw-2.5rem)] sm:w-[440px] max-h-[86vh] rounded-xl border border-stone-200 bg-white shadow-2xl flex flex-col overflow-hidden"
        >
          {/* Header with Voice / Chat Segmented Toggle */}
          <header className="border-b border-stone-200 bg-[#FAF9F6] px-4 py-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="h-8 w-8 rounded-lg bg-blue-800 text-white flex items-center justify-center shrink-0">
                  {mode === 'voice' ? (
                    <Mic className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Bot className="h-4 w-4" aria-hidden="true" />
                  )}
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-stone-900 truncate">
                    {registration.pageTitle} Agent
                  </h2>
                  <p className="text-xs font-mono tabular-nums text-stone-500">
                    {totalCount > 0
                      ? `${filledCount}/${totalCount} columns ready`
                      : 'Voice-first project & form assistant'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {/* Segmented Voice | Chat Switch */}
                <div
                  role="tablist"
                  aria-label="Agent interaction mode"
                  className="inline-flex items-center rounded-lg border border-stone-200 bg-stone-100 p-0.5 mr-1"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'voice'}
                    onClick={() => setMode('voice')}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                      mode === 'voice'
                        ? 'bg-white text-stone-900 shadow-xs'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    <Mic className="h-3 w-3" aria-hidden="true" />
                    Voice
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'chat'}
                    onClick={() => setMode('chat')}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                      mode === 'chat'
                        ? 'bg-white text-stone-900 shadow-xs'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    <MessageSquare className="h-3 w-3" aria-hidden="true" />
                    Chat
                  </button>
                </div>

                {speechSupported && (
                  <button
                    type="button"
                    onClick={() => setVoiceReplyEnabled((v) => !v)}
                    title={voiceReplyEnabled ? 'Mute spoken replies' : 'Unmute spoken replies'}
                    aria-label={voiceReplyEnabled ? 'Mute spoken replies' : 'Unmute spoken replies'}
                    className="rounded-md p-1.5 text-stone-500 hover:bg-stone-200/70 hover:text-stone-900 transition-colors"
                  >
                    {voiceReplyEnabled ? (
                      <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleReset}
                  title="Restart session"
                  aria-label="Restart agent session"
                  className="rounded-md p-1.5 text-stone-500 hover:bg-stone-200/70 hover:text-stone-900 transition-colors"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close voice agent"
                  className="rounded-md p-1.5 text-stone-500 hover:bg-stone-200/70 hover:text-stone-900 transition-colors"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {totalCount > 0 && (
              <div className="h-1.5 w-full rounded-full bg-stone-200 overflow-hidden">
                <div
                  className="h-full bg-blue-800 transition-[width] duration-200"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            )}
          </header>

          {/* Interactive Column Checklist */}
          {totalCount > 0 && (
            <div className="border-b border-stone-200 px-3.5 py-2 bg-white flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
              {registration.columns.map((col) => (
                <button
                  key={col.key}
                  type="button"
                  onClick={() => handleColumnClick(col)}
                  title={`Click to edit ${col.label} in chat`}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] transition-colors ${
                    col.filled
                      ? 'bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                      : 'bg-stone-100 text-stone-600 hover:bg-stone-200 hover:text-stone-900'
                  }`}
                >
                  {col.filled ? (
                    <CheckCircle2
                      className="h-3 w-3 text-emerald-700 shrink-0"
                      aria-hidden="true"
                    />
                  ) : (
                    <Circle className="h-3 w-3 text-stone-400 shrink-0" aria-hidden="true" />
                  )}
                  <span className={col.filled ? 'font-medium' : ''}>{col.label}</span>
                </button>
              ))}
            </div>
          )}

          {mode === 'voice' ? (
            /* Voice-First Studio View */
            <div className="flex-1 overflow-y-auto p-4 space-y-3.5 bg-white">
              {/* Spoken Prompt Card */}
              <div className="rounded-xl border border-stone-200 bg-[#FAF9F6] p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-stone-500">
                    {speaking ? 'Speaking Prompt' : 'Voice Agent Prompt'}
                  </span>
                  {speechSupported && latestAgentMessage?.text && (
                    <button
                      type="button"
                      onClick={() => speakReply(latestAgentMessage.text, true)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-800 hover:underline whitespace-nowrap"
                    >
                      <Volume2 className="h-3 w-3" aria-hidden="true" />
                      Replay
                    </button>
                  )}
                </div>

                <p className="text-sm text-stone-900 leading-relaxed">
                  {latestAgentMessage?.text ??
                    buildInitialQuestion(registration.formType, registration.columns)}
                </p>

                {latestUserMessage && (
                  <p className="border-t border-stone-200 pt-2 text-xs text-stone-600 italic">
                    Heard: &ldquo;{latestUserMessage.text}&rdquo;
                  </p>
                )}

                {latestAgentMessage?.updatedKeys &&
                  latestAgentMessage.updatedKeys.length > 0 && (
                    <p className="border-t border-stone-200 pt-2 font-mono text-[11px] text-emerald-800">
                      Predicted & filled: {latestAgentMessage.updatedKeys.join(', ')}
                    </p>
                  )}

                {latestAgentMessage?.actionReceipt && (
                  <div
                    className={`rounded-md border px-2.5 py-2 text-xs flex items-center justify-between gap-2 ${
                      latestAgentMessage.actionReceipt.ok
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                        : 'border-amber-200 bg-amber-50 text-amber-900'
                    }`}
                  >
                    <span className="font-medium">
                      {latestAgentMessage.actionReceipt.message}
                    </span>
                    {latestAgentMessage.actionReceipt.linkRoute &&
                      latestAgentMessage.actionReceipt.linkLabel && (
                        <button
                          type="button"
                          onClick={() =>
                            onNavigate(latestAgentMessage.actionReceipt!.linkRoute!)
                          }
                          className="inline-flex items-center gap-1 font-semibold text-blue-800 hover:underline whitespace-nowrap shrink-0"
                        >
                          {latestAgentMessage.actionReceipt.linkLabel}
                          <ArrowRight className="h-3 w-3" aria-hidden="true" />
                        </button>
                      )}
                  </div>
                )}
              </div>

              {/* Missing Input Choice Prompts (Hours, Paid/Unpaid, Roles) */}
              {isSignedIn && renderNeededChoices()}

              {/* Microphone Permission Troubleshooter */}
              {renderMicPermissionBanner()}

              {error && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
                >
                  {error}
                </div>
              )}

              {/* Central Voice Studio Control */}
              <div className="rounded-xl border border-stone-200 bg-[#FAF9F6] p-4 flex flex-col items-center text-center gap-3">
                {!isSignedIn ? (
                  <div className="w-full flex items-center justify-between gap-3 text-left">
                    <span className="text-xs text-stone-600">
                      Sign in to speak or let the agent fill and act for you.
                    </span>
                    <button
                      type="button"
                      onClick={onSignIn}
                      className="rounded-lg bg-blue-800 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-900 whitespace-nowrap shrink-0"
                    >
                      Sign in
                    </button>
                  </div>
                ) : recording ? (
                  <>
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-xs font-semibold tabular-nums text-red-800">
                        0:{String(recordSeconds).padStart(2, '0')}
                      </span>
                      <div className="flex items-center gap-1 h-7" aria-hidden="true">
                        {audioLevels.map((lvl, idx) => (
                          <span
                            key={idx}
                            className="w-1.5 rounded-full bg-red-600 transition-transform duration-75"
                            style={{ height: `${Math.round(lvl * 24)}px` }}
                          />
                        ))}
                      </div>
                    </div>
                    <p className="text-xs text-stone-600">
                      Listening—describe everything naturally in one go.
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleCancelVoice}
                        className="rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleStopAndSendVoice}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-4 py-2 text-xs font-medium text-white hover:bg-red-800 whitespace-nowrap"
                      >
                        <Square className="h-3.5 w-3.5" aria-hidden="true" />
                        Stop & analyze
                      </button>
                    </div>
                  </>
                ) : sending ? (
                  <div className="py-3 flex flex-col items-center gap-2 text-xs text-stone-700">
                    <Loader2
                      className="h-7 w-7 animate-spin text-blue-800"
                      aria-hidden="true"
                    />
                    <span>Analyzing voice & predicting column values...</span>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={
                        micPermission === 'denied'
                          ? handleRequestMicPermission
                          : handleStartRecording
                      }
                      disabled={micPermission === 'unsupported'}
                      aria-label="Tap to speak to Colloquium Voice Agent"
                      className={`h-16 w-16 rounded-full flex items-center justify-center shadow-lg transition-transform active:scale-95 disabled:opacity-45 ${
                        micPermission === 'denied'
                          ? 'bg-amber-600 text-white hover:bg-amber-700'
                          : 'bg-blue-800 text-white hover:bg-blue-900'
                      }`}
                    >
                      {micPermission === 'denied' ? (
                        <MicOff className="h-7 w-7" aria-hidden="true" />
                      ) : (
                        <Mic className="h-7 w-7" aria-hidden="true" />
                      )}
                    </button>
                    <div>
                      <p className="text-xs font-semibold text-stone-900">
                        {micPermission === 'denied'
                          ? 'Microphone blocked—tap to retry'
                          : 'Tap microphone to speak'}
                      </p>
                      <p className="mt-0.5 text-[11px] text-stone-500">
                        I will predict columns and ask if hours or pay are needed.
                      </p>
                    </div>
                  </>
                )}
              </div>

              {/* Quick Voice-Ready Prompts & Optional Chat Switch */}
              {isSignedIn && !recording && quickActions.length > 0 && (
                <div className="space-y-1.5">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-stone-500 block">
                    Quick Start Prompts
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {quickActions.map((qa) => (
                      <button
                        key={qa.label}
                        type="button"
                        disabled={sending}
                        onClick={() => submitAnswer({ textAnswer: qa.prompt })}
                        className="rounded-md border border-stone-200 bg-[#FAF9F6] px-2.5 py-1 text-[11px] font-medium text-stone-700 hover:border-blue-800 hover:text-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap"
                      >
                        {qa.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-1 flex justify-center">
                <button
                  type="button"
                  onClick={() => setMode('chat')}
                  className="text-xs text-stone-500 hover:text-blue-800 underline underline-offset-2"
                >
                  Prefer typing? Switch to Chat
                </button>
              </div>
            </div>
          ) : (
            /* Optional Chat Mode View */
            <>
              <div className="flex-1 overflow-y-auto p-4 space-y-3 min-h-[200px] max-h-[300px]">
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`rounded-lg px-3.5 py-2.5 text-xs leading-relaxed ${
                      msg.role === 'agent'
                        ? 'border border-stone-200 bg-[#FAF9F6] text-stone-800 mr-5'
                        : 'bg-blue-800 text-white ml-6'
                    }`}
                  >
                    <p className="whitespace-pre-line">{msg.text}</p>
                    {msg.updatedKeys && msg.updatedKeys.length > 0 && (
                      <p className="mt-2 pt-1.5 border-t border-stone-200 font-mono text-[11px] text-emerald-800">
                        Predicted & filled: {msg.updatedKeys.join(', ')}
                      </p>
                    )}
                    {msg.actionReceipt && (
                      <div
                        className={`mt-2 rounded-md border px-2.5 py-2 text-[11px] flex items-center justify-between gap-2 ${
                          msg.actionReceipt.ok
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                            : 'border-amber-200 bg-amber-50 text-amber-900'
                        }`}
                      >
                        <span className="font-medium">{msg.actionReceipt.message}</span>
                        {msg.actionReceipt.linkRoute && msg.actionReceipt.linkLabel && (
                          <button
                            type="button"
                            onClick={() => onNavigate(msg.actionReceipt!.linkRoute!)}
                            className="inline-flex items-center gap-1 font-semibold text-blue-800 hover:underline whitespace-nowrap shrink-0"
                          >
                            {msg.actionReceipt.linkLabel}
                            <ArrowRight className="h-3 w-3" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
                {isSignedIn && renderNeededChoices()}
                {sending && (
                  <div className="rounded-lg border border-stone-200 bg-[#FAF9F6] px-3.5 py-2.5 text-xs text-stone-600 inline-flex items-center gap-2">
                    <Loader2
                      className="h-3.5 w-3.5 animate-spin text-blue-800"
                      aria-hidden="true"
                    />
                    Analyzing & predicting columns...
                  </div>
                )}
                <div ref={scrollEndRef} />
              </div>

              {isSignedIn && !recording && quickActions.length > 0 && (
                <div className="border-t border-stone-100 bg-white px-3.5 py-2 flex flex-wrap gap-1.5">
                  {quickActions.map((qa) => (
                    <button
                      key={qa.label}
                      type="button"
                      disabled={sending}
                      onClick={() => submitAnswer({ textAnswer: qa.prompt })}
                      className="rounded-md border border-stone-200 bg-[#FAF9F6] px-2.5 py-1 text-[11px] font-medium text-stone-700 hover:border-blue-800 hover:text-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap"
                    >
                      {qa.label}
                    </button>
                  ))}
                </div>
              )}

              <div className="px-3.5 pb-2 space-y-2">
                {renderMicPermissionBanner()}
                {error && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
                  >
                    {error}
                  </div>
                )}
              </div>

              <div className="border-t border-stone-200 bg-[#FAF9F6] p-3">
                {!isSignedIn ? (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs text-stone-600">
                      Sign in to message or use the voice agent.
                    </span>
                    <button
                      type="button"
                      onClick={onSignIn}
                      className="rounded-lg bg-blue-800 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-900 whitespace-nowrap shrink-0"
                    >
                      Sign in
                    </button>
                  </div>
                ) : recording ? (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono text-xs font-semibold tabular-nums text-red-800">
                        0:{String(recordSeconds).padStart(2, '0')}
                      </span>
                      <div className="flex items-center gap-0.5 h-5" aria-hidden="true">
                        {audioLevels.map((lvl, idx) => (
                          <span
                            key={idx}
                            className="w-1 rounded-full bg-red-600 transition-transform duration-75 origin-bottom"
                            style={{ height: `${Math.round(lvl * 18)}px` }}
                          />
                        ))}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={handleCancelVoice}
                        className="rounded px-2.5 py-1 text-xs font-medium text-stone-600 hover:bg-white"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleStopAndSendVoice}
                        className="inline-flex items-center gap-1 rounded-md bg-red-700 px-3 py-1 text-xs font-medium text-white hover:bg-red-800"
                      >
                        <Square className="h-3 w-3" aria-hidden="true" />
                        Stop & send
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleTextSubmit} className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={
                        micPermission === 'denied'
                          ? handleRequestMicPermission
                          : handleStartRecording
                      }
                      disabled={sending || micPermission === 'unsupported'}
                      title={
                        micPermission === 'denied'
                          ? 'Retry microphone permission'
                          : 'Speak your answer'
                      }
                      aria-label="Speak answer"
                      className={`inline-flex items-center justify-center rounded-lg border p-2 transition-colors shrink-0 disabled:opacity-45 ${
                        micPermission === 'denied'
                          ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                          : 'border-stone-300 bg-white text-stone-700 hover:border-blue-800 hover:text-blue-800'
                      }`}
                    >
                      {micPermission === 'denied' ? (
                        <MicOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Mic className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                    <input
                      ref={inputRef}
                      type="text"
                      value={draftText}
                      disabled={sending}
                      onChange={(e) => setDraftText(e.target.value)}
                      placeholder="Type to predict columns or run actions..."
                      aria-label="Message Colloquium agent"
                      className="flex-1 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs text-stone-900 placeholder:text-stone-400 focus:border-blue-800 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={sending || !draftText.trim()}
                      aria-label="Send message"
                      className="inline-flex items-center justify-center rounded-lg bg-blue-800 p-2 text-white hover:bg-blue-900 disabled:opacity-45 shrink-0 transition-colors"
                    >
                      <Send className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </form>
                )}
              </div>
            </>
          )}
        </section>
      )}

      {/* Floating Launcher Button */}
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label={`Open ${registration.pageTitle} Voice Agent`}
        className="inline-flex items-center gap-2.5 rounded-xl border border-stone-800 bg-stone-900 px-4 py-3 text-sm font-medium text-white shadow-xl hover:bg-stone-800 hover:-translate-y-0.5 transition-all duration-150"
      >
        <span className="h-6 w-6 rounded-md bg-blue-700 flex items-center justify-center shrink-0">
          <Mic className="h-3.5 w-3.5 text-white" aria-hidden="true" />
        </span>
        <span className="whitespace-nowrap">Voice Agent</span>
        {totalCount > 0 && (
          <span className="border-l border-stone-700 pl-2 font-mono text-xs tabular-nums text-stone-300">
            {filledCount}/{totalCount}
          </span>
        )}
      </button>
    </div>
  );
}

