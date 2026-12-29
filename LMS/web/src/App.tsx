import { useCallback, useEffect, useRef, useState } from "react";
import { Copy, X } from "lucide-react";
import {
  checkPublicConnectivity,
  fetchCourseDetail,
  fetchCourses,
  fetchLessonDetail,
  fetchQuizDetail,
  fetchSessionDetail,
  getCatalog,
  getHealth,
  loadEnvTokens,
  refreshAuthToken,
  runFlashcardAction,
  runRawEndpoint,
  runSilentAiQuizAction,
  runSingleAction,
  saveEnvTokens,
  streamCourseAutoSync,
  streamCourseFlashcardsSync,
  streamUnlockSession,
  verifyToken,
} from "./api";
import { CourseSidebar } from "./components/CourseSidebar";
import { LogDrawer } from "./components/LogDrawer";
import { PayloadStudio } from "./components/PayloadStudio";
import { QuizModal } from "./components/QuizModal";
import { SessionWorkspace } from "./components/SessionWorkspace";
import { TokenBar } from "./components/TokenBar";
import {
  DEFAULT_PAYLOAD_TEMPLATES,
  DEFAULT_UNLOCK_STEPS,
  tryParseJsonObject,
} from "./presets";
import type {
  AiConfig,
  ApiEnvStatus,
  ApiTraceEntry,
  ConnectionConfig,
  CourseMeta,
  CourseSyncConfig,
  CourseSyncRunState,
  EndpointDescriptor,
  NormalizedCourse,
  NormalizedLesson,
  NormalizedPractice,
  NormalizedSession,
  PayloadTemplates,
  StudentProfile,
  UnlockRunState,
  UnlockStepConfig,
} from "./types";

const STORAGE_KEYS = {
  config: "rikkei_unlocker_config_v1",
  templates: "rikkei_unlocker_payloads_v3",
  steps: "rikkei_unlocker_steps_v2",
  ai: "rikkei_unlocker_ai_v1",
  courseSync: "rikkei_unlocker_course_sync_v3",
};

const DEFAULT_COURSE_SYNC_CONFIG: CourseSyncConfig = {
  maxSessions: 0,
  waitForVideoDone: true,
  videoRetryIntervalSec: 5,
  maxVideoWaitSec: 360,
  autoWatchEnabled: false,
  autoWatchIntervalSec: 60,
  autoRunOnNewSession: true,
};

const INITIAL_COURSE_SYNC_RUN: CourseSyncRunState = {
  running: false,
  courseId: null,
  currentSessionLabel: "",
  currentStepLabel: "",
  sessionsProcessed: 0,
  sessionsCompletedNow: 0,
  completedTotal: 0,
  totalSessions: 0,
  executed: 0,
  succeeded: 0,
  failed: 0,
  skipped: 0,
  waitingMessage: null,
  done: false,
  aborted: false,
};

const DEFAULT_AI_CONFIG: AiConfig = {
  provider: "gemini",
  apiKey: "",
  baseUrl: "https://generativelanguage.googleapis.com/v1beta",
  model: "auto-fastest",
  autoSubmitInModal: false,
  fastMode: true,
  autoFallback: true,
};

const DEFAULT_CONFIG: ConnectionConfig = {
  accessToken: "",
  refreshToken: "",
  baseUrl: "https://lms-student.rikkei.edu.vn",
  delayMs: 50,
};

const INITIAL_RUN_STATE: UnlockRunState = {
  running: false,
  sessionId: null,
  sessionName: "",
  totalLessons: 0,
  currentIndex: 0,
  currentLabel: "",
  executed: 0,
  succeeded: 0,
  failed: 0,
  skipped: 0,
  done: false,
  aborted: false,
};

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return { ...fallback, ...JSON.parse(raw) };
  } catch {
    return fallback;
  }
}

export default function App() {
  const [config, setConfig] = useState<ConnectionConfig>(() =>
    readStorage(STORAGE_KEYS.config, DEFAULT_CONFIG)
  );
  const [templates, setTemplates] = useState<PayloadTemplates>(() =>
    readStorage(STORAGE_KEYS.templates, DEFAULT_PAYLOAD_TEMPLATES)
  );
  const [stepConfig, setStepConfig] = useState<UnlockStepConfig>(() =>
    readStorage(STORAGE_KEYS.steps, DEFAULT_UNLOCK_STEPS)
  );
  const [aiConfig, setAiConfig] = useState<AiConfig>(() => {
    const saved = readStorage(STORAGE_KEYS.ai, DEFAULT_AI_CONFIG);
    if (
      saved.provider === "gemini" &&
      (saved.model === "gemini-2.5-pro" || saved.model === "gemini-2.0-flash")
    ) {
      return { ...saved, model: "auto-fastest", fastMode: true, autoFallback: true };
    }
    return saved;
  });

  const isAiReady =
    aiConfig.provider === "ollama"
      ? Boolean(aiConfig.baseUrl.trim() && aiConfig.model.trim())
      : Boolean(aiConfig.apiKey.trim() && aiConfig.model.trim());

  const [envStatus, setEnvStatus] = useState<ApiEnvStatus | null>(null);
  const [catalog, setCatalog] = useState<EndpointDescriptor[]>([]);
  const [profile, setProfile] = useState<StudentProfile | null>(null);

  const [courses, setCourses] = useState<NormalizedCourse[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [courseMeta, setCourseMeta] = useState<CourseMeta | null>(null);
  const [courseRaw, setCourseRaw] = useState<unknown>(null);
  const [sessions, setSessions] = useState<NormalizedSession[]>([]);

  const [verifying, setVerifying] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [savingEnv, setSavingEnv] = useState(false);
  const [testingPublic, setTestingPublic] = useState(false);
  const [loadingCourses, setLoadingCourses] = useState(false);
  const [loadingCourseDetail, setLoadingCourseDetail] = useState(false);
  const [loadingSessionIds, setLoadingSessionIds] = useState<Record<string, boolean>>({});
  const [busyActionKey, setBusyActionKey] = useState<string | null>(null);
  const [runningRaw, setRunningRaw] = useState(false);

  const [syncConfig, setSyncConfig] = useState<CourseSyncConfig>(() =>
    readStorage(STORAGE_KEYS.courseSync, DEFAULT_COURSE_SYNC_CONFIG)
  );
  const [courseSyncRun, setCourseSyncRun] = useState<CourseSyncRunState>(
    INITIAL_COURSE_SYNC_RUN
  );
  const [lastAutoWatchAt, setLastAutoWatchAt] = useState<string | null>(null);
  const [syncingFlashcards, setSyncingFlashcards] = useState(false);
  const courseSyncAbortRef = useRef<AbortController | null>(null);
  const knownSessionIdsRef = useRef<Set<string>>(new Set());
  const knownLessonIdsRef = useRef<Set<string>>(new Set());

  const [unlockRun, setUnlockRun] = useState<UnlockRunState>(INITIAL_RUN_STATE);
  const abortRef = useRef<AbortController | null>(null);

  const [logs, setLogs] = useState<ApiTraceEntry[]>([]);
  const [toast, setToast] = useState<{ kind: "info" | "success" | "error"; text: string } | null>(
    null
  );
  const [rawModal, setRawModal] = useState<{ title: string; data: unknown } | null>(null);
  const [quizModal, setQuizModal] = useState<{
    lesson: NormalizedLesson;
    sessionId: string;
    autoSolve?: boolean;
  } | null>(null);

  const showToast = useCallback((kind: "info" | "success" | "error", text: string) => {
    setToast({ kind, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  const appendTraces = useCallback((traces?: ApiTraceEntry[]) => {
    if (!traces || traces.length === 0) return;
    setLogs((prev) => [...traces.slice().reverse(), ...prev].slice(0, 300));
  }, []);

  // Persist user settings in browser localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.config, JSON.stringify(config));
    } catch {
      // ignore storage quota
    }
  }, [config]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.templates, JSON.stringify(templates));
    } catch {
      // ignore
    }
  }, [templates]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.steps, JSON.stringify(stepConfig));
    } catch {
      // ignore
    }
  }, [stepConfig]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.ai, JSON.stringify(aiConfig));
    } catch {
      // ignore
    }
  }, [aiConfig]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.courseSync, JSON.stringify(syncConfig));
    } catch {
      // ignore
    }
  }, [syncConfig]);

  // Initial health & catalog load
  useEffect(() => {
    getHealth()
      .then((res) => {
        if (res.ok) setEnvStatus(res.envStatus);
      })
      .catch(() => {});

    getCatalog()
      .then((res) => {
        if (res.ok) setCatalog(res.endpoints);
      })
      .catch(() => {});
  }, []);

  const handleLoadCourses = useCallback(
    async (activeConfig: ConnectionConfig = config) => {
      if (!activeConfig.accessToken.trim()) return;
      setLoadingCourses(true);
      try {
        const res = await fetchCourses(activeConfig);
        appendTraces(res.traces);
        if (res.ok && res.courses) {
          setCourses(res.courses);
          showToast("success", `Đã tải ${res.courses.length} khóa học từ Rikkei LMS.`);
        } else {
          showToast("error", res.error || "Không tải được danh sách khóa học.");
        }
      } catch (err) {
        showToast("error", err instanceof Error ? err.message : String(err));
      } finally {
        setLoadingCourses(false);
      }
    },
    [config, appendTraces, showToast]
  );

  const handleVerify = async () => {
    setVerifying(true);
    try {
      const res = await verifyToken(config);
      appendTraces(res.traces);
      if (res.ok && res.profile) {
        setProfile(res.profile);
        showToast("success", `Xác thực thành công: ${res.profile.fullName || res.profile.email}`);
        await handleLoadCourses(config);
      } else {
        setProfile(null);
        showToast("error", res.error || "Token không hợp lệ hoặc đã hết hạn.");
      }
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : String(err));
    } finally {
      setVerifying(false);
    }
  };

  const handleRefreshToken = async () => {
    setRefreshing(true);
    try {
      const res = await refreshAuthToken(config);
      appendTraces(res.traces);
      if (res.ok && res.accessToken) {
        const updated: ConnectionConfig = {
          ...config,
          accessToken: res.accessToken,
          refreshToken: res.refreshToken || config.refreshToken,
        };
        setConfig(updated);
        showToast("success", "Đã làm mới Access Token thành công!");
      } else {
        showToast("error", res.error || "Làm mới token thất bại.");
      }
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : String(err));
    } finally {
      setRefreshing(false);
    }
  };

  const handleLoadEnv = async () => {
    try {
      const res = await loadEnvTokens();
      if (res.ok) {
        setEnvStatus(res.envStatus);
        if (!res.accessToken && !res.refreshToken) {
          showToast("info", "File api/.env chưa có token thật (hoặc chưa được tạo).");
          return;
        }
        setConfig((prev) => ({
          ...prev,
          accessToken: res.accessToken || prev.accessToken,
          refreshToken: res.refreshToken || prev.refreshToken,
          baseUrl: res.baseUrl || prev.baseUrl,
          delayMs: res.delayMs ?? prev.delayMs,
        }));
        showToast("success", "Đã nạp token từ api/.env vào phiên web.");
      }
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : String(err));
    }
  };

  const handleSaveEnv = async () => {
    setSavingEnv(true);
    try {
      const res = await saveEnvTokens(config);
      if (res.ok && res.envStatus) {
        setEnvStatus(res.envStatus);
        showToast("success", "Đã lưu cấu hình & token vào ../api/.env.");
      } else {
        showToast("error", res.error || "Không lưu được vào api/.env.");
      }
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : String(err));
    } finally {
      setSavingEnv(false);
    }
  };

  const handleTestPublic = async () => {
    setTestingPublic(true);
    try {
      const res = await checkPublicConnectivity(config);
      appendTraces(res.traces);
      if (res.ok) {
        showToast(
          "success",
          `Kết nối api_client.ts thành công! Public API trả về ${res.courses.length} khóa học mẫu.`
        );
      } else {
        showToast("error", res.error || "Không kết nối được tới LMS API.");
      }
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : String(err));
    } finally {
      setTestingPublic(false);
    }
  };

  const handleClearBrowserSession = () => {
    localStorage.removeItem(STORAGE_KEYS.config);
    setConfig(DEFAULT_CONFIG);
    setProfile(null);
    setCourses([]);
    setSelectedCourseId(null);
    setSessions([]);
    setCourseRaw(null);
    showToast("info", "Đã xóa token khỏi phiên trình duyệt.");
  };

  const handleSelectCourse = useCallback(
    async (courseId: string): Promise<NormalizedSession[] | null> => {
      setSelectedCourseId(courseId);
      setLoadingCourseDetail(true);
      try {
        const res = await fetchCourseDetail(config, courseId);
        appendTraces(res.traces);
        if (res.ok && res.sessions) {
          setSessions(res.sessions);
          setCourseMeta(res.courseMeta ?? null);
          setCourseRaw(res.raw);
          knownSessionIdsRef.current = new Set(res.sessions.map((s) => s.id));
          knownLessonIdsRef.current = new Set(
            res.sessions.flatMap((s) => s.lessons.map((l) => l.id))
          );
          return res.sessions;
        } else {
          setSessions([]);
          setCourseMeta(null);
          setCourseRaw(res.raw ?? null);
          showToast("error", res.error || "Không tải được danh sách sessions của khóa học.");
          return null;
        }
      } catch (err) {
        showToast("error", err instanceof Error ? err.message : String(err));
        return null;
      } finally {
        setLoadingCourseDetail(false);
      }
    },
    [config, appendTraces, showToast]
  );

  const handleLoadSessionDetail = useCallback(
    async (sessionId: string): Promise<{ lessons: NormalizedLesson[]; practices: NormalizedPractice[] } | null> => {
      setLoadingSessionIds((prev) => ({ ...prev, [sessionId]: true }));
      try {
        const res = await fetchSessionDetail(config, sessionId);
        appendTraces(res.traces);
        if (res.ok) {
          const loadedLessons = res.lessons ?? [];
          const loadedPractices = res.practices ?? [];
          setSessions((prev) => {
            const exists = prev.some((s) => s.id === sessionId);
            if (!exists) {
              return [
                {
                  id: sessionId,
                  name: `Session ${sessionId}`,
                  position: 1,
                  locked: false,
                  completed: false,
                  completedLessons: loadedLessons.filter((l) => l.completed).length,
                  totalLessons: loadedLessons.length,
                  lessons: loadedLessons,
                  practices: loadedPractices,
                  raw: res.raw,
                },
              ];
            }
            return prev.map((s) => {
              if (s.id !== sessionId) return s;
              // CRITICAL FIX: Merge loadedLessons WITH existing progressDetail lessons
              // so `Tải bài` NEVER wipes videoCompleted/readingCompleted/quizCompleted/quizLockedUntil/durationTime!
              const existingById = new Map(s.lessons.map((l) => [l.id, l]));
              const mergedLessons: NormalizedLesson[] =
                loadedLessons.length > 0
                  ? loadedLessons.map((inc) => {
                      const prevL = existingById.get(inc.id);
                      if (!prevL) return inc;
                      return {
                        ...inc,
                        status: prevL.status ?? inc.status,
                        locked: prevL.locked,
                        completed: prevL.completed || inc.completed,
                        durationTime:
                          inc.durationTime && inc.durationTime > 0
                            ? inc.durationTime
                            : prevL.durationTime,
                        hasVideo: prevL.hasVideo || inc.hasVideo,
                        hasReading: prevL.hasReading || inc.hasReading,
                        hasQuiz: prevL.hasQuiz || inc.hasQuiz,
                        quizId: inc.quizId ?? prevL.quizId,
                        videoCompleted: prevL.videoCompleted ?? inc.videoCompleted,
                        readingCompleted: prevL.readingCompleted ?? inc.readingCompleted,
                        quizCompleted: prevL.quizCompleted ?? inc.quizCompleted,
                        videoWatchPercent: prevL.videoWatchPercent ?? inc.videoWatchPercent,
                        quizBestScore: prevL.quizBestScore ?? inc.quizBestScore,
                        quizAttempts: prevL.quizAttempts ?? inc.quizAttempts,
                        quizLockedUntil: prevL.quizLockedUntil ?? inc.quizLockedUntil,
                        progressCreatedAt: prevL.progressCreatedAt ?? inc.progressCreatedAt,
                        videoMinWatchPercent:
                          inc.videoMinWatchPercent ?? prevL.videoMinWatchPercent,
                        flashcardDeckId: inc.flashcardDeckId ?? prevL.flashcardDeckId,
                      };
                    })
                  : s.lessons;

              return {
                ...s,
                lessons: mergedLessons,
                practices: loadedPractices.length > 0 ? loadedPractices : s.practices,
                totalLessons: Math.max(s.totalLessons, mergedLessons.length),
                completedLessons: Math.max(
                  s.completedLessons,
                  mergedLessons.filter((l) => l.completed).length
                ),
                raw: { sessionSummary: s.raw, detail: res.raw },
              };
            });
          });
          return { lessons: loadedLessons, practices: loadedPractices };
        }
        showToast("error", res.error || `Không tải được bài học của session ${sessionId}`);
        return null;
      } catch (err) {
        showToast("error", err instanceof Error ? err.message : String(err));
        return null;
      } finally {
        setLoadingSessionIds((prev) => ({ ...prev, [sessionId]: false }));
      }
    },
    [config, appendTraces, showToast]
  );

  const handleDirectSessionJump = async (sessionId: string) => {
    setSelectedCourseId(null);
    setCourseRaw(null);
    setSessions([]);
    await handleLoadSessionDetail(sessionId);
  };

  const parseAllPayloadTemplates = () => {
    const video = tryParseJsonObject(templates.video);
    const reading = tryParseJsonObject(templates.reading);
    const quiz = tryParseJsonObject(templates.quiz);
    const practice = tryParseJsonObject(templates.practice);

    if (!video.ok) return { ok: false as const, error: `Video JSON lỗi: ${video.error}` };
    if (!reading.ok) return { ok: false as const, error: `Reading JSON lỗi: ${reading.error}` };
    if (!quiz.ok) return { ok: false as const, error: `Quiz JSON lỗi: ${quiz.error}` };
    if (!practice.ok) return { ok: false as const, error: `Practice JSON lỗi: ${practice.error}` };

    return {
      ok: true as const,
      value: {
        video: video.value,
        reading: reading.value,
        quiz: quiz.value,
        practice: practice.value,
      },
    };
  };

  const handleLessonStudy = async (lesson: NormalizedLesson) => {
    setBusyActionKey(`study:${lesson.id}`);
    try {
      const res = await fetchLessonDetail(config, lesson.id);
      appendTraces(res.traces);
      if (res.ok) {
        if (res.lesson) {
          setSessions((prev) =>
            prev.map((s) => ({
              ...s,
              lessons: s.lessons.map((l) =>
                l.id === lesson.id ? { ...l, ...res.lesson!, raw: res.raw } : l
              ),
            }))
          );
        }
        setRawModal({ title: `Study Detail · ${lesson.name}`, data: res.raw });
      } else {
        showToast("error", res.error || "Không tải được chi tiết bài học.");
      }
    } finally {
      setBusyActionKey(null);
    }
  };

  const handleLessonAction = async (
    action: "open" | "video" | "reading" | "quiz",
    lesson: NormalizedLesson,
    sessionId: string
  ) => {
    let payload: Record<string, unknown> | undefined;
    if (action !== "open") {
      const parsed = tryParseJsonObject(templates[action]);
      if (!parsed.ok) {
        showToast("error", `Payload ${action} chưa hợp lệ: ${parsed.error}`);
        return;
      }
      payload = parsed.value;
    }

    setBusyActionKey(`${action}:${lesson.id}`);
    try {
      let resolvedDuration = lesson.durationTime;
      // Fix: if clicking single-lesson Video when durationTime isn't loaded yet, fetch Study Detail first so we send the real video.durationTime!
      if (action === "video" && (!resolvedDuration || resolvedDuration <= 0)) {
        const detail = await fetchLessonDetail(config, lesson.id);
        appendTraces(detail.traces);
        if (detail.ok && detail.lesson?.durationTime && detail.lesson.durationTime > 0) {
          resolvedDuration = detail.lesson.durationTime;
        }
      }

      const res = await runSingleAction(config, action, {
        lessonId: lesson.id,
        sessionId,
        courseId: selectedCourseId ?? undefined,
        duration: resolvedDuration,
        quizId: lesson.quizId,
        payload,
      });
      appendTraces(res.traces);
      if (res.ok) {
        if (res.warning) {
          showToast("info", res.warning);
        } else {
          showToast("success", `Đã gửi ${action.toUpperCase()} cho "${lesson.name}".`);
        }
        if (selectedCourseId) {
          handleSelectCourse(selectedCourseId);
        }
      } else {
        showToast("error", `${action.toUpperCase()} thất bại: ${res.error}`);
      }
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : String(err));
    } finally {
      setBusyActionKey(null);
    }
  };

  const handlePracticeAction = async (practice: NormalizedPractice, sessionId: string) => {
    const parsed = tryParseJsonObject(templates.practice);
    if (!parsed.ok) {
      showToast("error", `Payload practice chưa hợp lệ: ${parsed.error}`);
      return;
    }

    setBusyActionKey(`practice:${practice.id}`);
    try {
      const res = await runSingleAction(config, "practice", {
        sessionId,
        practiceId: practice.id,
        courseId: selectedCourseId ?? undefined,
        payload: parsed.value,
      });
      appendTraces(res.traces);
      if (res.ok) {
        showToast("success", `Đã gửi Practice "${practice.name}".`);
      } else {
        showToast("error", `Practice thất bại: ${res.error}`);
      }
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : String(err));
    } finally {
      setBusyActionKey(null);
    }
  };

  const handleSilentAiQuiz = async (lesson: NormalizedLesson, sessionId: string) => {
    if (!isAiReady) {
      showToast("error", "Chưa cấu hình AI Key ở tab AI Quiz bên phải.");
      return;
    }
    setBusyActionKey(`ai-quiz:${lesson.id}`);
    try {
      const res = await runSilentAiQuizAction(config, {
        lessonId: lesson.id,
        sessionId,
        courseId: selectedCourseId ?? undefined,
        courseName: selectedCourse?.name ?? courseMeta?.name,
        lessonName: lesson.name,
        quizId: lesson.quizId,
        aiConfig,
      });
      appendTraces(res.traces);
      if (res.ok) {
        showToast(
          res.passed ? "success" : "info",
          `AI (${res.usedModel}) đã nộp Quiz "${lesson.name}": ${res.score ?? "?"}% (${res.correctCount ?? "?"}/${res.totalCount ?? "?"})${res.passed ? " — ĐẠT ✓" : " — CHƯA ĐẠT"}`
        );
        if (selectedCourseId) {
          await handleSelectCourse(selectedCourseId);
        }
      } else {
        showToast("error", res.error || `AI Giải Quiz "${lesson.name}" thất bại.`);
      }
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : String(err));
    } finally {
      setBusyActionKey(null);
    }
  };

  const handleFlashcardAction = async (session: NormalizedSession) => {
    if (!session.flashcardDeckId) return;
    setBusyActionKey(`flashcard:${session.id}`);
    try {
      const res = await runFlashcardAction(config, {
        deckId: session.flashcardDeckId,
        sessionName: `S${session.position} · ${session.name}`,
      });
      appendTraces(res.traces);
      if (res.ok) {
        setSessions((prev) =>
          prev.map((s) =>
            s.id === session.id
              ? {
                  ...s,
                  flashcardKnownCount: res.knownAfter ?? s.flashcardCardCount,
                  flashcardCardCount: res.totalCount ?? s.flashcardCardCount,
                }
              : s
          )
        );
        showToast(
          "success",
          res.alreadyCompleted
            ? `Flashcard S${session.position} đã hoàn thành sẵn (${res.knownAfter}/${res.totalCount} thẻ).`
            : `Đã unlock xong Flashcard S${session.position}: ${res.knownAfter}/${res.totalCount} thẻ (+${res.markedNow}).`
        );
      } else {
        showToast("error", res.error || `Unlock Flashcard S${session.position} thất bại.`);
      }
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : String(err));
    } finally {
      setBusyActionKey(null);
    }
  };

  const handleSyncAllFlashcards = async () => {
    if (!selectedCourseId || syncingFlashcards) return;
    setSyncingFlashcards(true);
    const controller = new AbortController();
    try {
      let summaryText = "Đã hoàn tất unlock Flashcard các buổi đã mở.";
      await streamCourseFlashcardsSync(
        config,
        selectedCourseId,
        (ev) => {
          if (ev.trace) appendTraces([ev.trace]);
          if (ev.type === "deck-done" && ev.sessionId) {
            setSessions((prev) =>
              prev.map((s) =>
                s.id === ev.sessionId
                  ? {
                      ...s,
                      flashcardKnownCount: ev.knownAfter ?? s.flashcardCardCount,
                      flashcardCardCount: ev.totalCount ?? s.flashcardCardCount,
                    }
                  : s
              )
            );
          } else if (ev.type === "done") {
            summaryText = `Đã unlock ${ev.completedDecks}/${ev.totalDecks} bộ Flashcard (+${ev.totalCardsMarked} thẻ, ${((ev.durationMs ?? 0) / 1000).toFixed(1)}s).`;
          }
        },
        controller.signal
      );
      showToast("success", summaryText);
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : String(err));
    } finally {
      setSyncingFlashcards(false);
    }
  };

  const handleInspectQuiz = async (quizId: string) => {
    setBusyActionKey(`quiz-get:${quizId}`);
    try {
      const res = await fetchQuizDetail(config, quizId);
      appendTraces(res.traces);
      if (res.ok) {
        setRawModal({ title: `Quiz Detail (${quizId})`, data: res.quiz });
      } else {
        showToast("error", res.error || "Không tải được chi tiết quiz.");
      }
    } finally {
      setBusyActionKey(null);
    }
  };

  const handleUnlockSession = async (
    session: NormalizedSession,
    selectedLessonIds?: Set<string>
  ) => {
    const parsedTemplates = parseAllPayloadTemplates();
    if (!parsedTemplates.ok) {
      showToast("error", parsedTemplates.error);
      return;
    }

    let lessonsToRun = session.lessons;
    let practicesToRun = session.practices;

    // Auto-fetch session detail if lessons haven't been loaded yet
    if (lessonsToRun.length === 0) {
      const loaded = await handleLoadSessionDetail(session.id);
      if (loaded) {
        lessonsToRun = loaded.lessons;
        practicesToRun = loaded.practices;
      }
    }

    if (selectedLessonIds && selectedLessonIds.size > 0 && session.lessons.length > 0) {
      lessonsToRun = lessonsToRun.filter((l) => selectedLessonIds.has(l.id));
    }

    if (lessonsToRun.length === 0 && practicesToRun.length === 0) {
      showToast("info", "Session này chưa có bài học hoặc practice nào được chọn để chạy.");
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;

    setUnlockRun({
      running: true,
      sessionId: session.id,
      sessionName: session.name,
      totalLessons: lessonsToRun.length,
      currentIndex: 0,
      currentLabel: "Đang khởi tạo chuỗi request qua api_client.ts...",
      executed: 0,
      succeeded: 0,
      failed: 0,
      skipped: 0,
      done: false,
      aborted: false,
    });

    let lastVideoWarning: string | null = null;

    try {
      await streamUnlockSession(
        config,
        {
          sessionId: session.id,
          courseId: selectedCourseId ?? undefined,
          courseName: selectedCourse?.name,
          flashcardDeckId: session.flashcardDeckId,
          lessons: lessonsToRun,
          practices: practicesToRun,
          steps: stepConfig,
          payloadTemplates: parsedTemplates.value,
          aiConfig: isAiReady ? aiConfig : null,
          useAiForQuiz: isAiReady && stepConfig.submitQuiz,
        },
        (event) => {
          if (event.type === "step" && event.trace) {
            appendTraces([event.trace]);
            if (event.warning) lastVideoWarning = event.warning;
            setUnlockRun((prev) => ({
              ...prev,
              currentIndex: event.index ?? prev.currentIndex,
              currentLabel: event.warning
                ? `${event.trace!.label} — ⚠ ${event.warning}`
                : event.trace!.label,
              executed: prev.executed + 1,
              succeeded: prev.succeeded + (event.trace!.ok ? 1 : 0),
              failed: prev.failed + (event.trace!.ok ? 0 : 1),
            }));
          } else if (event.type === "wait" || event.type === "status") {
            setUnlockRun((prev) => ({
              ...prev,
              currentIndex: event.index ?? prev.currentIndex,
              currentLabel: event.message ?? prev.currentLabel,
            }));
          } else if (event.type === "skip") {
            setUnlockRun((prev) => ({
              ...prev,
              currentIndex: event.index ?? prev.currentIndex,
              currentLabel: `Bỏ qua: ${event.lessonName} (${event.reason})`,
              skipped: prev.skipped + 1,
            }));
          } else if (event.type === "done") {
            setUnlockRun((prev) => ({
              ...prev,
              running: false,
              done: true,
              aborted: Boolean(event.aborted),
              executed: event.executed ?? prev.executed,
              succeeded: event.succeeded ?? prev.succeeded,
              failed: event.failed ?? prev.failed,
              skipped: event.skipped ?? prev.skipped,
              durationMs: event.durationMs,
              currentLabel: event.aborted
                ? "Đã dừng theo yêu cầu người dùng."
                : event.stoppedOnError
                  ? "Đã dừng sớm do gặp lỗi (stopOnError=true)."
                  : "Hoàn tất chuỗi API — đang kiểm tra trạng thái mở khóa...",
            }));
          }
        },
        controller.signal
      );

      // Refresh course progress to verify if next session unlocked
      let refreshedSession: NormalizedSession | undefined;
      if (selectedCourseId) {
        const updatedSessions = await handleSelectCourse(selectedCourseId);
        refreshedSession = updatedSessions?.find((s) => s.id === session.id);
      } else {
        await handleLoadSessionDetail(session.id);
      }

      const pendingQuizLesson = refreshedSession?.lessons.find(
        (l) => !l.completed && l.hasQuiz && !l.quizCompleted
      );

      if (refreshedSession?.completed) {
        showToast("success", `Đã hoàn thành "${session.name}" và mở khóa buổi tiếp theo!`);
      } else if (lastVideoWarning) {
        showToast("info", lastVideoWarning);
      } else if (pendingQuizLesson && !isAiReady) {
        showToast(
          "info",
          `Chưa có AI Key — Mở Quiz "${pendingQuizLesson.name}" để chọn đáp án thủ công.`
        );
        setQuizModal({ lesson: pendingQuizLesson, sessionId: session.id });
      } else if (pendingQuizLesson) {
        showToast(
          "info",
          `Quiz "${pendingQuizLesson.name}" chưa đạt hoặc đang bị chặn bởi Bài đọc — xem chi tiết ở Live Log bên dưới.`
        );
      } else {
        showToast("success", `Đã chạy xong Unlock Session "${session.name}" và cập nhật tiến độ.`);
      }
    } catch (err) {
      const isAbort = err instanceof DOMException && err.name === "AbortError";
      setUnlockRun((prev) => ({
        ...prev,
        running: false,
        done: true,
        aborted: isAbort,
        currentLabel: isAbort
          ? "Đã dừng chuỗi unlock."
          : `Lỗi: ${err instanceof Error ? err.message : String(err)}`,
      }));
      if (isAbort) {
        showToast("info", "Đã dừng chạy Unlock Session.");
      } else {
        showToast("error", err instanceof Error ? err.message : String(err));
      }
    } finally {
      abortRef.current = null;
    }
  };

  const handleAbortUnlock = () => {
    abortRef.current?.abort();
  };

  const handleStartCourseSync = useCallback(async () => {
    if (!selectedCourseId) return;
    if (courseSyncRun.running || unlockRun.running) return;

    const parsedTemplates = parseAllPayloadTemplates();
    if (!parsedTemplates.ok) {
      showToast("error", parsedTemplates.error);
      return;
    }

    const controller = new AbortController();
    courseSyncAbortRef.current = controller;

    const currentCourseName =
      courses.find((c) => c.id === selectedCourseId)?.name ?? courseMeta?.name;

    setCourseSyncRun({
      running: true,
      courseId: selectedCourseId,
      currentSessionLabel: "Đang đồng bộ danh sách session...",
      currentStepLabel: "Kết nối API Rikkei LMS qua api_client.ts...",
      sessionsProcessed: 0,
      sessionsCompletedNow: 0,
      completedTotal: sessions.filter((s) => s.completed).length,
      totalSessions: sessions.length,
      executed: 0,
      succeeded: 0,
      failed: 0,
      skipped: 0,
      waitingMessage: null,
      done: false,
      aborted: false,
    });

    try {
      await streamCourseAutoSync(
        config,
        {
          courseId: selectedCourseId,
          courseName: currentCourseName,
          syncConfig,
          steps: {
            ...stepConfig,
            // In full course sync, automatically include quiz whenever AI is ready!
            submitQuiz: stepConfig.submitQuiz || isAiReady,
          },
          payloadTemplates: parsedTemplates.value,
          aiConfig: isAiReady ? aiConfig : null,
          useAiForQuiz: isAiReady,
        },
        (event) => {
          if (event.trace) {
            appendTraces([event.trace]);
          }
          if (event.type === "sync" && event.sessions) {
            setSessions(event.sessions);
            if (event.courseMeta) setCourseMeta(event.courseMeta);
            knownSessionIdsRef.current = new Set(event.sessions.map((s) => s.id));
            setCourseSyncRun((prev) => ({
              ...prev,
              completedTotal: event.completedSessions ?? prev.completedTotal,
              totalSessions: event.totalSessions ?? prev.totalSessions,
              waitingMessage: null,
            }));
          } else if (event.type === "session-start") {
            setCourseSyncRun((prev) => ({
              ...prev,
              currentSessionLabel: `S${event.position} · ${event.sessionName}`,
              currentStepLabel: `Bắt đầu xử lý Buổi ${event.position} (${event.totalLessons ?? 0} bài học)...`,
              sessionsProcessed: event.sessionIndex ?? prev.sessionsProcessed + 1,
              waitingMessage: null,
            }));
          } else if (event.type === "step" && event.trace) {
            setCourseSyncRun((prev) => ({
              ...prev,
              currentStepLabel: event.warning
                ? `${event.trace!.label} — ⚠ ${event.warning}`
                : event.trace!.label,
              executed: prev.executed + 1,
              succeeded: prev.succeeded + (event.trace!.ok ? 1 : 0),
              failed: prev.failed + (event.trace!.ok ? 0 : 1),
              waitingMessage: null,
            }));
          } else if (event.type === "wait") {
            setCourseSyncRun((prev) => ({
              ...prev,
              waitingMessage: event.message ?? "Đang chờ server xác nhận video.done...",
            }));
          } else if (event.type === "skip") {
            setCourseSyncRun((prev) => ({
              ...prev,
              skipped: prev.skipped + 1,
              currentStepLabel: `Bỏ qua: ${event.lessonName} (${event.reason})`,
            }));
          } else if (event.type === "status" && event.message) {
            setCourseSyncRun((prev) => ({
              ...prev,
              currentStepLabel: event.message!,
              waitingMessage: null,
            }));
          } else if (event.type === "session-done") {
            setCourseSyncRun((prev) => ({
              ...prev,
              sessionsCompletedNow:
                prev.sessionsCompletedNow + (event.completed ? 1 : 0),
              waitingMessage: null,
            }));
          } else if (event.type === "done") {
            setCourseSyncRun((prev) => ({
              ...prev,
              running: false,
              done: true,
              aborted: Boolean(event.aborted),
              sessionsProcessed: event.sessionsProcessed ?? prev.sessionsProcessed,
              sessionsCompletedNow:
                event.sessionsCompletedNow ?? prev.sessionsCompletedNow,
              executed: event.executed ?? prev.executed,
              succeeded: event.succeeded ?? prev.succeeded,
              failed: event.failed ?? prev.failed,
              skipped: event.skipped ?? prev.skipped,
              durationMs: event.durationMs,
              waitingMessage: null,
              currentStepLabel: event.aborted
                ? "Đã dừng đồng bộ theo yêu cầu."
                : `Hoàn tất: đã xử lý ${event.sessionsProcessed ?? 0} buổi, hoàn thành thêm ${event.sessionsCompletedNow ?? 0} buổi.`,
            }));
          }
        },
        controller.signal
      );

      // Final refresh of course list + current course progress
      await handleSelectCourse(selectedCourseId);
      showToast("success", "Đã hoàn tất phiên đồng bộ tự động toàn khóa!");
    } catch (err) {
      const isAbort = err instanceof DOMException && err.name === "AbortError";
      setCourseSyncRun((prev) => ({
        ...prev,
        running: false,
        done: true,
        aborted: isAbort,
        waitingMessage: null,
        currentStepLabel: isAbort
          ? "Đã dừng đồng bộ."
          : `Lỗi đồng bộ: ${err instanceof Error ? err.message : String(err)}`,
      }));
      if (isAbort) {
        showToast("info", "Đã dừng đồng bộ toàn khóa.");
      } else {
        showToast("error", err instanceof Error ? err.message : String(err));
      }
    } finally {
      courseSyncAbortRef.current = null;
    }
  }, [
    aiConfig,
    appendTraces,
    config,
    courseMeta?.name,
    courseSyncRun.running,
    courses,
    handleSelectCourse,
    isAiReady,
    selectedCourseId,
    sessions,
    showToast,
    stepConfig,
    syncConfig,
    templates,
    unlockRun.running,
  ]);

  const handleAbortCourseSync = () => {
    courseSyncAbortRef.current?.abort();
  };

  // Periodic Auto-Watch for newly published / newly unlocked sessions
  useEffect(() => {
    if (!syncConfig.autoWatchEnabled || !selectedCourseId || !config.accessToken.trim()) {
      return;
    }

    const intervalMs = Math.max(30, syncConfig.autoWatchIntervalSec) * 1000;
    const timer = setInterval(async () => {
      if (courseSyncRun.running || unlockRun.running) return;
      try {
        const res = await fetchCourseDetail(config, selectedCourseId);
        if (!res.ok || !res.sessions) return;

        const nowLabel = new Date().toLocaleTimeString("vi-VN", { hour12: false });
        setLastAutoWatchAt(nowLabel);

        const prevIds = knownSessionIdsRef.current;
        const prevLessonIds = knownLessonIdsRef.current;
        const newlyAdded = res.sessions.filter((s) => !prevIds.has(s.id));
        const allLessonsNow = res.sessions.flatMap((s) => s.lessons);
        const newlyAddedLessons = allLessonsNow.filter((l) => !prevLessonIds.has(l.id));
        const hasPendingUnlocked = res.sessions.some((s) => !s.locked && !s.completed);

        setSessions(res.sessions);
        if (res.courseMeta) setCourseMeta(res.courseMeta);
        knownSessionIdsRef.current = new Set(res.sessions.map((s) => s.id));
        knownLessonIdsRef.current = new Set(allLessonsNow.map((l) => l.id));

        if (newlyAdded.length > 0 || newlyAddedLessons.length > 0) {
          showToast(
            "info",
            `Phát hiện ${newlyAdded.length} buổi mới & ${newlyAddedLessons.length} bài mới — đang tự động đồng bộ!`
          );
          if (syncConfig.autoRunOnNewSession) {
            handleStartCourseSync();
          }
        } else if (hasPendingUnlocked && syncConfig.autoRunOnNewSession) {
          handleStartCourseSync();
        }
      } catch {
        // silent poll retry
      }
    }, intervalMs);

    return () => clearInterval(timer);
  }, [
    config,
    courseSyncRun.running,
    handleStartCourseSync,
    selectedCourseId,
    showToast,
    syncConfig.autoRunOnNewSession,
    syncConfig.autoWatchEnabled,
    syncConfig.autoWatchIntervalSec,
    unlockRun.running,
  ]);

  const handleRunRaw = async (params: {
    method: string;
    endpointPath: string;
    body?: unknown;
    requireAuth: boolean;
  }) => {
    setRunningRaw(true);
    try {
      const res = await runRawEndpoint(config, params);
      appendTraces(res.traces);
      if (res.ok) {
        showToast("success", `${params.method} ${params.endpointPath} -> OK`);
      } else {
        showToast("error", res.error || "Raw request thất bại.");
      }
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : String(err));
    } finally {
      setRunningRaw(false);
    }
  };

  const selectedCourse = courses.find((c) => c.id === selectedCourseId) ?? null;

  return (
    <div className="app-shell">
      <TokenBar
        config={config}
        onChangeConfig={setConfig}
        profile={profile}
        envStatus={envStatus}
        endpointCount={catalog.length}
        verifying={verifying}
        refreshing={refreshing}
        savingEnv={savingEnv}
        testingPublic={testingPublic}
        onVerify={handleVerify}
        onRefreshToken={handleRefreshToken}
        onLoadEnv={handleLoadEnv}
        onSaveEnv={handleSaveEnv}
        onTestPublic={handleTestPublic}
        onClearBrowserSession={handleClearBrowserSession}
      />

      {toast && (
        <div
          style={{
            position: "fixed",
            top: 66,
            right: 18,
            zIndex: 80,
            maxWidth: 460,
            boxShadow: "0 12px 32px rgba(0,0,0,0.45)",
          }}
          className={`alert alert-${toast.kind}`}
        >
          <span style={{ flex: 1 }}>{toast.text}</span>
          <button
            type="button"
            className="btn btn-xs btn-ghost"
            style={{ padding: 2 }}
            onClick={() => setToast(null)}
          >
            <X size={13} />
          </button>
        </div>
      )}

      <div className="workspace-body">
        <CourseSidebar
          courses={courses}
          selectedCourseId={selectedCourseId}
          loading={loadingCourses}
          hasToken={Boolean(config.accessToken.trim())}
          onSelectCourse={handleSelectCourse}
          onReloadCourses={() => handleLoadCourses(config)}
          onDirectCourseJump={handleSelectCourse}
          onDirectSessionJump={handleDirectSessionJump}
        />

        <SessionWorkspace
          course={selectedCourse}
          courseMeta={courseMeta}
          courseId={selectedCourseId}
          courseRaw={courseRaw}
          sessions={sessions}
          loadingCourse={loadingCourseDetail}
          loadingSessionIds={loadingSessionIds}
          busyActionKey={busyActionKey}
          stepConfig={stepConfig}
          syncConfig={syncConfig}
          courseSyncRun={courseSyncRun}
          lastAutoWatchAt={lastAutoWatchAt}
          isAiReady={isAiReady}
          onChangeStepConfig={setStepConfig}
          onChangeSyncConfig={setSyncConfig}
          onStartCourseSync={handleStartCourseSync}
          onAbortCourseSync={handleAbortCourseSync}
          onSyncAllFlashcards={handleSyncAllFlashcards}
          syncingFlashcards={syncingFlashcards}
          unlockRun={unlockRun}
          onReloadCourse={() => {
            if (selectedCourseId) handleSelectCourse(selectedCourseId);
          }}
          onLoadSessionDetail={handleLoadSessionDetail}
          onUnlockSession={handleUnlockSession}
          onAbortUnlock={handleAbortUnlock}
          onLessonStudy={handleLessonStudy}
          onLessonAction={handleLessonAction}
          onPracticeAction={handlePracticeAction}
          onFlashcardAction={handleFlashcardAction}
          onSilentAiQuiz={handleSilentAiQuiz}
          onOpenQuizModal={(lesson, sessionId, autoSolve) =>
            setQuizModal({ lesson, sessionId, autoSolve })
          }
          onInspectQuiz={handleInspectQuiz}
          onInspectRaw={(title, data) => setRawModal({ title, data })}
        />

        <PayloadStudio
          templates={templates}
          onChangeTemplates={setTemplates}
          aiConfig={aiConfig}
          onChangeAiConfig={setAiConfig}
          isAiReady={isAiReady}
          catalog={catalog}
          runningRaw={runningRaw}
          onRunRaw={handleRunRaw}
        />
      </div>

      <LogDrawer logs={logs} onClearLogs={() => setLogs([])} />

      {quizModal && (
        <QuizModal
          config={config}
          aiConfig={aiConfig}
          isAiReady={isAiReady}
          courseName={selectedCourse?.name}
          lesson={quizModal.lesson}
          sessionId={quizModal.sessionId}
          courseId={selectedCourseId ?? undefined}
          autoSolveOnOpen={Boolean(quizModal.autoSolve)}
          onClose={() => setQuizModal(null)}
          onTraces={appendTraces}
          onSubmittedSuccess={() => {
            if (selectedCourseId) {
              handleSelectCourse(selectedCourseId);
            }
          }}
        />
      )}

      {rawModal && (
        <div className="modal-backdrop" onClick={() => setRawModal(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="pane-header">
              <div style={{ fontWeight: 700, fontSize: 13.5 }}>{rawModal.title}</div>
              <div className="btn-group">
                <button
                  type="button"
                  className="btn btn-xs"
                  onClick={() =>
                    navigator.clipboard?.writeText(JSON.stringify(rawModal.data, null, 2))
                  }
                >
                  <Copy size={12} />
                  Copy JSON
                </button>
                <button
                  type="button"
                  className="btn btn-xs"
                  onClick={() => setRawModal(null)}
                >
                  <X size={13} />
                  Đóng
                </button>
              </div>
            </div>
            <div style={{ padding: 14, overflow: "auto", flex: 1 }}>
              <pre className="json-pre">{JSON.stringify(rawModal.data, null, 2)}</pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
