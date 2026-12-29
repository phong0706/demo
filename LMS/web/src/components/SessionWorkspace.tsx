import { useState } from "react";
import {
  BookOpenCheck,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Code2,
  Copy,
  FileText,
  HelpCircle,
  Layers,
  Loader2,
  Lock,
  Play,
  Radio,
  RefreshCw,
  Square,
  Unlock,
  Video,
  Wrench,
  Zap,
} from "lucide-react";
import type {
  CourseMeta,
  CourseSyncConfig,
  CourseSyncRunState,
  NormalizedCourse,
  NormalizedLesson,
  NormalizedPractice,
  NormalizedSession,
  UnlockRunState,
  UnlockStepConfig,
} from "../types";

interface SessionWorkspaceProps {
  course: NormalizedCourse | null;
  courseMeta: CourseMeta | null;
  courseId: string | null;
  courseRaw: unknown;
  sessions: NormalizedSession[];
  loadingCourse: boolean;
  loadingSessionIds: Record<string, boolean>;
  busyActionKey: string | null;
  stepConfig: UnlockStepConfig;
  syncConfig: CourseSyncConfig;
  courseSyncRun: CourseSyncRunState;
  lastAutoWatchAt: string | null;
  isAiReady: boolean;
  onChangeStepConfig: (next: UnlockStepConfig) => void;
  onChangeSyncConfig: (next: CourseSyncConfig) => void;
  onStartCourseSync: () => void;
  onAbortCourseSync: () => void;
  onSyncAllFlashcards: () => void;
  syncingFlashcards: boolean;
  unlockRun: UnlockRunState;
  onReloadCourse: () => void;
  onLoadSessionDetail: (sessionId: string) => void;
  onUnlockSession: (
    session: NormalizedSession,
    selectedLessonIds?: Set<string>
  ) => void;
  onAbortUnlock: () => void;
  onLessonStudy: (lesson: NormalizedLesson) => void;
  onLessonAction: (
    action: "open" | "video" | "reading" | "quiz",
    lesson: NormalizedLesson,
    sessionId: string
  ) => void;
  onPracticeAction: (practice: NormalizedPractice, sessionId: string) => void;
  onFlashcardAction: (session: NormalizedSession) => void;
  onSilentAiQuiz: (lesson: NormalizedLesson, sessionId: string) => void;
  onOpenQuizModal: (
    lesson: NormalizedLesson,
    sessionId: string,
    autoSolve?: boolean
  ) => void;
  onInspectQuiz: (quizId: string) => void;
  onInspectRaw: (title: string, data: unknown) => void;
}

function formatQuizLockTime(lockedUntil?: string): string | null {
  if (!lockedUntil) return null;
  const ts = Date.parse(lockedUntil);
  if (!Number.isFinite(ts) || ts <= Date.now()) return null;
  return new Date(ts).toLocaleTimeString("vi-VN", { hour12: false });
}

function formatDuration(sec?: number): string | null {
  if (!sec || sec <= 0) return null;
  const mins = Math.floor(sec / 60);
  const rem = Math.round(sec % 60);
  if (mins === 0) return `${rem}s`;
  return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`;
}

export function SessionWorkspace({
  course,
  courseMeta,
  courseId,
  courseRaw,
  sessions,
  loadingCourse,
  loadingSessionIds,
  busyActionKey,
  stepConfig,
  syncConfig,
  courseSyncRun,
  lastAutoWatchAt,
  isAiReady,
  onChangeStepConfig,
  onChangeSyncConfig,
  onStartCourseSync,
  onAbortCourseSync,
  onSyncAllFlashcards,
  syncingFlashcards,
  unlockRun,
  onReloadCourse,
  onLoadSessionDetail,
  onUnlockSession,
  onAbortUnlock,
  onLessonStudy,
  onLessonAction,
  onPracticeAction,
  onFlashcardAction,
  onSilentAiQuiz,
  onOpenQuizModal,
  onInspectQuiz,
  onInspectRaw,
}: SessionWorkspaceProps) {
  const [expandedSessions, setExpandedSessions] = useState<Record<string, boolean>>({});
  const [selectedLessonsBySession, setSelectedLessonsBySession] = useState<
    Record<string, Record<string, boolean>>
  >({});

  const toggleExpand = (session: NormalizedSession) => {
    const nextOpen = !expandedSessions[session.id];
    setExpandedSessions((prev) => ({ ...prev, [session.id]: nextOpen }));
    if (nextOpen && session.lessons.length === 0 && !loadingSessionIds[session.id]) {
      onLoadSessionDetail(session.id);
    }
  };

  const getSelectedSet = (session: NormalizedSession): Set<string> => {
    const map = selectedLessonsBySession[session.id];
    if (!map) {
      return new Set(session.lessons.map((l) => l.id));
    }
    return new Set(
      Object.entries(map)
        .filter(([, checked]) => checked)
        .map(([id]) => id)
    );
  };

  const toggleLessonSelect = (session: NormalizedSession, lessonId: string) => {
    setSelectedLessonsBySession((prev) => {
      const current = prev[session.id] ?? Object.fromEntries(session.lessons.map((l) => [l.id, true]));
      return {
        ...prev,
        [session.id]: {
          ...current,
          [lessonId]: !current[lessonId],
        },
      };
    });
  };

  const selectSessionLessons = (session: NormalizedSession, mode: "all" | "incomplete" | "none") => {
    const map: Record<string, boolean> = {};
    for (const l of session.lessons) {
      if (mode === "all") map[l.id] = true;
      else if (mode === "incomplete") map[l.id] = !l.completed;
      else map[l.id] = false;
    }
    setSelectedLessonsBySession((prev) => ({ ...prev, [session.id]: map }));
  };

  const toggleStep = <K extends keyof UnlockStepConfig>(key: K) => {
    onChangeStepConfig({ ...stepConfig, [key]: !stepConfig[key] });
  };

  const totalSessions = sessions.length;
  const completedSessions = sessions.filter((s) => s.completed).length;
  const lockedSessions = sessions.filter((s) => s.locked).length;
  const isSequential =
    courseMeta?.accessMode?.toUpperCase() === "SEQUENTIAL" ||
    (lockedSessions > 0 && courseMeta?.openLearning !== true);
  const currentActiveSession =
    sessions.find((s) => !s.locked && !s.completed) ?? null;
  const nextLockedSession =
    sessions.find((s) => s.locked) ?? null;
  const blockingQuizLesson =
    currentActiveSession?.lessons.find(
      (l) => !l.completed && l.hasQuiz && !l.quizCompleted
    ) ?? null;
  const blockingVideoPending =
    currentActiveSession?.lessons.some(
      (l) => !l.completed && l.hasVideo && !l.videoCompleted
    ) ?? false;

  const anyRunning = unlockRun.running || courseSyncRun.running || syncingFlashcards;
  const unlockedFlashcardCount = sessions.filter(
    (s) => !s.locked && Boolean(s.flashcardDeckId)
  ).length;

  return (
    <main className="pane pane-center">
      <div className="pane-header">
        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
          <Layers size={15} style={{ color: "var(--accent)", flexShrink: 0 }} />
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontWeight: 700,
                fontSize: 13.5,
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {course?.name || (courseId ? `Course ${courseId}` : "Chọn một khóa học hoặc Session")}
            </div>
          </div>
          {totalSessions > 0 && (
            <div className="btn-group">
              <span className="badge badge-success">
                {completedSessions}/{totalSessions} hoàn thành
              </span>
              {lockedSessions > 0 && (
                <span className="badge badge-danger">
                  <Lock size={11} />
                  {lockedSessions} đang khóa
                </span>
              )}
            </div>
          )}
        </div>

        <div className="btn-group">
          {courseRaw !== null && courseRaw !== undefined && (
            <button
              type="button"
              className="btn btn-xs"
              onClick={() => onInspectRaw(`Course Raw JSON (${course?.name ?? courseId})`, courseRaw)}
            >
              <Code2 size={12} />
              Raw Course
            </button>
          )}
          {courseId && (
            <button
              type="button"
              className="btn btn-xs"
              onClick={onReloadCourse}
              disabled={loadingCourse}
            >
              {loadingCourse ? <Loader2 size={12} className="spin" /> : <RefreshCw size={12} />}
              Tải lại tiến độ
            </button>
          )}
        </div>
      </div>

      <div className="pane-scroll">
        {/* Full Course Auto-Sync & New Session Watcher Bar */}
        {courseId && sessions.length > 0 && (
          <section
            className="runner-bar"
            style={{
              borderColor: courseSyncRun.running
                ? "var(--accent)"
                : syncConfig.autoWatchEnabled
                  ? "var(--success-border)"
                  : "var(--border-strong)",
              background:
                "linear-gradient(180deg, rgba(16, 22, 36, 0.98) 0%, rgba(14, 24, 42, 0.92) 100%)",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                flexWrap: "wrap",
              }}
            >
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 7, fontWeight: 700, fontSize: 13.5 }}>
                  <Zap
                    size={15}
                    style={{ color: "var(--accent)" }}
                  />
                  1-Click UNLOCK Toàn Khóa (Sync · Reading AI · Video · AI Quiz Ngầm · Flashcard)
                </div>
                <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 2 }}>
                  Bấm 1 nút duy nhất: tự đồng bộ buổi mới, giải Bài đọc (kể cả câu tự luận chấm AI), tự giải & nộp Quiz ngầm không bật popup, unlock Flashcard song song và tự chờ video.done.
                </div>
              </div>

              <div className="btn-group">
                {courseSyncRun.running ? (
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={onAbortCourseSync}
                  >
                    <Square size={14} />
                    Dừng UNLOCK
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ padding: "8px 16px", fontSize: 13.5, fontWeight: 700 }}
                    disabled={anyRunning}
                    onClick={onStartCourseSync}
                    title="1 nút chạy trọn gói: Sync + Reading AI + AI Quiz ngầm + Flashcard + Video cho tất cả buổi"
                  >
                    <Zap size={15} />
                    UNLOCK TẤT CẢ
                  </button>
                )}
                {unlockedFlashcardCount > 0 && !courseSyncRun.running && (
                  <button
                    type="button"
                    className="btn btn-xs"
                    disabled={anyRunning}
                    onClick={onSyncAllFlashcards}
                    title="Chỉ chạy riêng Flashcard cho các buổi đã mở"
                  >
                    {syncingFlashcards ? (
                      <Loader2 size={12} className="spin" />
                    ) : (
                      <Layers size={12} />
                    )}
                    Riêng {unlockedFlashcardCount} Flashcard
                  </button>
                )}
              </div>
            </div>

            <div className="runner-toggles" style={{ alignItems: "center" }}>
              <label className="check-pill">
                <span>Số buổi/lượt:</span>
                <select
                  className="select"
                  style={{ width: 112, padding: "3px 6px", fontSize: 11.5 }}
                  value={syncConfig.maxSessions}
                  onChange={(e) =>
                    onChangeSyncConfig({
                      ...syncConfig,
                      maxSessions: Number(e.target.value) || 0,
                    })
                  }
                >
                  <option value={0}>Tất cả còn lại</option>
                  <option value={1}>1 buổi</option>
                  <option value={3}>3 buổi</option>
                  <option value={5}>5 buổi</option>
                  <option value={10}>10 buổi</option>
                </select>
              </label>

              <label
                className="check-pill"
                title="Nếu server trả video.done=false do chưa đủ thời gian xem tối thiểu, tự động chờ và gửi lại cho đến khi video.done=true"
              >
                <input
                  type="checkbox"
                  checked={syncConfig.waitForVideoDone}
                  onChange={(e) =>
                    onChangeSyncConfig({
                      ...syncConfig,
                      waitForVideoDone: e.target.checked,
                    })
                  }
                />
                Tự chờ video.done (mỗi {syncConfig.videoRetryIntervalSec}s, tối đa {syncConfig.maxVideoWaitSec}s)
              </label>

              <label
                className="check-pill"
                title="Tự động kiểm tra định kỳ qua token để phát hiện buổi mới thêm hoặc buổi mới mở khóa"
              >
                <input
                  type="checkbox"
                  checked={syncConfig.autoWatchEnabled}
                  onChange={(e) =>
                    onChangeSyncConfig({
                      ...syncConfig,
                      autoWatchEnabled: e.target.checked,
                    })
                  }
                />
                <Radio
                  size={12}
                  style={{
                    color: syncConfig.autoWatchEnabled ? "var(--success)" : "var(--text-muted)",
                  }}
                />
                Theo dõi session mới mỗi
                <select
                  className="select"
                  style={{ width: 82, padding: "2px 5px", fontSize: 11.5 }}
                  value={syncConfig.autoWatchIntervalSec}
                  onChange={(e) =>
                    onChangeSyncConfig({
                      ...syncConfig,
                      autoWatchIntervalSec: Number(e.target.value) || 60,
                    })
                  }
                >
                  <option value={60}>60s</option>
                  <option value={180}>3 phút</option>
                  <option value={300}>5 phút</option>
                </select>
              </label>

              {syncConfig.autoWatchEnabled && (
                <label className="check-pill">
                  <input
                    type="checkbox"
                    checked={syncConfig.autoRunOnNewSession}
                    onChange={(e) =>
                      onChangeSyncConfig({
                        ...syncConfig,
                        autoRunOnNewSession: e.target.checked,
                      })
                    }
                  />
                  Tự chạy khi có buổi mới/chưa xong
                </label>
              )}

              {syncConfig.autoWatchEnabled && lastAutoWatchAt && (
                <span className="badge badge-success">
                  <Clock size={10} />
                  Sync gần nhất: {lastAutoWatchAt}
                </span>
              )}
            </div>

            {!isAiReady && (
              <div style={{ fontSize: 11.5, color: "var(--warning)" }}>
                ⚠ Chưa cấu hình AI API Key ở tab <b>AI Quiz</b> bên phải — đồng bộ toàn khóa vẫn chạy được Video & Reading, nhưng sẽ bỏ qua các buổi có Quiz bắt buộc.
              </div>
            )}

            {(courseSyncRun.running || courseSyncRun.done) &&
              courseSyncRun.courseId === courseId && (
                <div className="run-status-banner">
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      flexWrap: "wrap",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 7, fontWeight: 600 }}>
                      {courseSyncRun.running ? (
                        <Loader2 size={14} className="spin" style={{ color: "var(--accent)" }} />
                      ) : (
                        <CheckCircle2 size={14} style={{ color: "var(--success)" }} />
                      )}
                      <span>
                        {courseSyncRun.running
                          ? `Đang đồng bộ: ${courseSyncRun.currentSessionLabel || "Đang tải..."}`
                          : "Hoàn tất phiên đồng bộ toàn khóa"}
                      </span>
                    </div>

                    <div className="btn-group">
                      <span className="badge badge-accent">
                        Tiến độ: {courseSyncRun.completedTotal || completedSessions}/{courseSyncRun.totalSessions || totalSessions} buổi
                      </span>
                      <span className="badge badge-success">
                        Xong thêm: +{courseSyncRun.sessionsCompletedNow} buổi
                      </span>
                      <span className="badge badge-success">OK: {courseSyncRun.succeeded}</span>
                      {courseSyncRun.failed > 0 && (
                        <span className="badge badge-danger">Lỗi: {courseSyncRun.failed}</span>
                      )}
                      {courseSyncRun.durationMs !== undefined && (
                        <span className="badge">
                          {(courseSyncRun.durationMs / 1000).toFixed(1)}s
                        </span>
                      )}
                    </div>
                  </div>

                  <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                    {courseSyncRun.waitingMessage || courseSyncRun.currentStepLabel}
                  </div>

                  {(courseSyncRun.totalSessions || totalSessions) > 0 && (
                    <div className="progress-track">
                      <div
                        className="progress-fill"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.round(
                              ((courseSyncRun.completedTotal || completedSessions) /
                                (courseSyncRun.totalSessions || totalSessions)) *
                                100
                            )
                          )}%`,
                        }}
                      />
                    </div>
                  )}
                </div>
              )}
          </section>
        )}

        {/* Sequential Frontier Guide Banner */}
        {isSequential && currentActiveSession && nextLockedSession && (
          <div
            className="alert alert-info"
            style={{
              marginBottom: 12,
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 10,
            }}
          >
            <div style={{ minWidth: 240, flex: 1 }}>
              <div style={{ fontWeight: 700, marginBottom: 2 }}>
                Khóa học tuần tự (SEQUENTIAL) — Cần hoàn thành Buổi {currentActiveSession.position} để mở khóa Buổi {nextLockedSession.position}
              </div>
              <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                Buổi đang mở: <b>S{currentActiveSession.position} · {currentActiveSession.name}</b>
                {blockingVideoPending
                  ? " · Còn Video chưa xong"
                  : blockingQuizLesson
                    ? " · Video đã xong ✓ — Chỉ còn Quiz bắt buộc chưa đạt!"
                    : ""}
              </div>
            </div>

            <div className="btn-group">
              {blockingVideoPending && (
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={anyRunning}
                  onClick={() => {
                    setExpandedSessions((prev) => ({
                      ...prev,
                      [currentActiveSession.id]: true,
                    }));
                    onUnlockSession(currentActiveSession);
                  }}
                >
                  <Play size={13} />
                  Chạy Video S{currentActiveSession.position}
                </button>
              )}
              {blockingQuizLesson && (() => {
                const lockStr = formatQuizLockTime(blockingQuizLesson.quizLockedUntil);
                return (
                <>
                  {lockStr ? (
                    <span className="badge badge-danger" title="Quiz đã hết lượt làm lại và đang bị khóa tạm thời">
                      <Lock size={11} />
                      Quiz khóa đến {lockStr}
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      disabled={anyRunning || busyActionKey !== null}
                      onClick={() => {
                        if (isAiReady) {
                          onSilentAiQuiz(blockingQuizLesson, currentActiveSession.id);
                        } else {
                          onOpenQuizModal(blockingQuizLesson, currentActiveSession.id, false);
                        }
                      }}
                      title="1 click AI tự giải Reading + Quiz ngầm không bật popup"
                    >
                      {busyActionKey === `ai-quiz:${blockingQuizLesson.id}` ? (
                        <Loader2 size={13} className="spin" />
                      ) : (
                        <Bot size={13} />
                      )}
                      {isAiReady
                        ? `1-Click AI Giải S${currentActiveSession.position} → Mở S${nextLockedSession.position}`
                        : `Làm Quiz S${currentActiveSession.position}`}
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-xs"
                    disabled={anyRunning}
                    onClick={() => onOpenQuizModal(blockingQuizLesson, currentActiveSession.id, false)}
                    title="Mở giao diện xem/chọn đáp án thủ công"
                  >
                    Xem Quiz
                  </button>
                </>
                );
              })()}
            </div>
          </div>
        )}

        {/* Runner Config Bar */}
        <section className="runner-bar">
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              flexWrap: "wrap",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600, fontSize: 12.5 }}>
              <Zap size={14} style={{ color: "var(--accent)" }} />
              Cấu hình chuỗi Unlock Session (chạy tuần tự từng bài học)
            </div>
            <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
              Payload lấy từ khung bên phải (Payload JSON)
            </span>
          </div>

          <div className="runner-toggles">
            <label className="check-pill" title="Gọi GET /v1/student/progress/lessons/:id để lấy durationTime & loại nội dung trước khi submit">
              <input
                type="checkbox"
                checked={stepConfig.fetchStudyDetail}
                onChange={() => toggleStep("fetchStudyDetail")}
              />
              1. Study Detail
            </label>
            <label className="check-pill" title="Gọi POST /v1/student/progress/lessons/:id/open">
              <input
                type="checkbox"
                checked={stepConfig.openLesson}
                onChange={() => toggleStep("openLesson")}
              />
              2. Open Lesson
            </label>
            <label className="check-pill" title="Gọi POST /v1/student/progress/lessons/:id/video">
              <input
                type="checkbox"
                checked={stepConfig.submitVideo}
                onChange={() => toggleStep("submitVideo")}
              />
              3. Video
            </label>
            <label className="check-pill" title="Gọi POST /v1/student/progress/lessons/:id/reading">
              <input
                type="checkbox"
                checked={stepConfig.submitReading}
                onChange={() => toggleStep("submitReading")}
              />
              4. Reading
            </label>
            <label
              className="check-pill"
              title="Khi đã cấu hình AI Quiz ở cột phải, bước này tự lấy đề Quiz → gọi AI giải → nộp lên LMS"
            >
              <input
                type="checkbox"
                checked={stepConfig.submitQuiz}
                onChange={() => toggleStep("submitQuiz")}
              />
              5. {isAiReady ? "AI Tự Làm Quiz" : "Quiz"}
              {isAiReady && (
                <span className="badge badge-success" style={{ padding: "0 5px", fontSize: 9.5 }}>
                  AI
                </span>
              )}
            </label>
            <label className="check-pill" title="Gọi POST /v1/student/progress/sessions/:sid/practices/:pid">
              <input
                type="checkbox"
                checked={stepConfig.submitPractice}
                onChange={() => toggleStep("submitPractice")}
              />
              6. Practice
            </label>
            <label
              className="check-pill"
              title="Tự động đánh dấu thuộc toàn bộ thẻ Flashcard (PUT /v1/student/flashcard-decks/:deckId/progress) nếu buổi học có bộ Flashcard"
            >
              <input
                type="checkbox"
                checked={stepConfig.submitFlashcard}
                onChange={() => toggleStep("submitFlashcard")}
              />
              7. Flashcard
              <span className="badge badge-purple" style={{ padding: "0 5px", fontSize: 9.5 }}>
                Auto
              </span>
            </label>
          </div>

          <div
            className="runner-toggles"
            style={{ paddingTop: 6, borderTop: "1px dashed var(--border)" }}
          >
            <label className="check-pill">
              <input
                type="checkbox"
                checked={stepConfig.skipCompleted}
                onChange={() => toggleStep("skipCompleted")}
              />
              Bỏ qua bài đã hoàn thành
            </label>
            <label
              className="check-pill"
              title="Nếu bật, luôn gọi tất cả các bước đã chọn bất kể metadata bài học có báo hasVideo/hasReading hay không"
            >
              <input
                type="checkbox"
                checked={stepConfig.forceAllLessonSteps}
                onChange={() => toggleStep("forceAllLessonSteps")}
              />
              Ép chạy mọi bước bật cho từng bài
            </label>
            <label className="check-pill">
              <input
                type="checkbox"
                checked={stepConfig.stopOnError}
                onChange={() => toggleStep("stopOnError")}
              />
              Dừng ngay khi gặp lỗi
            </label>
          </div>

          {(unlockRun.running || unlockRun.done) && unlockRun.sessionId && (
            <div className="run-status-banner">
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  flexWrap: "wrap",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600 }}>
                  {unlockRun.running ? (
                    <Loader2 size={14} className="spin" style={{ color: "var(--accent)" }} />
                  ) : (
                    <CheckCircle2 size={14} style={{ color: "var(--success)" }} />
                  )}
                  <span>
                    {unlockRun.running ? "Đang chạy Unlock:" : "Hoàn tất:"}{" "}
                    {unlockRun.sessionName}
                  </span>
                </div>

                <div className="btn-group">
                  <span className="badge badge-success">OK: {unlockRun.succeeded}</span>
                  {unlockRun.failed > 0 && (
                    <span className="badge badge-danger">Lỗi: {unlockRun.failed}</span>
                  )}
                  {unlockRun.skipped > 0 && (
                    <span className="badge badge-warning">Bỏ qua: {unlockRun.skipped}</span>
                  )}
                  {unlockRun.durationMs !== undefined && (
                    <span className="badge">{(unlockRun.durationMs / 1000).toFixed(1)}s</span>
                  )}
                  {unlockRun.running && (
                    <button
                      type="button"
                      className="btn btn-xs btn-danger"
                      onClick={onAbortUnlock}
                    >
                      <Square size={11} />
                      Dừng chạy
                    </button>
                  )}
                </div>
              </div>

              <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                {unlockRun.currentLabel}
              </div>

              {unlockRun.totalLessons > 0 && (
                <div className="progress-track">
                  <div
                    className="progress-fill"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round(
                          ((unlockRun.done ? unlockRun.totalLessons : unlockRun.currentIndex + 1) /
                            unlockRun.totalLessons) *
                            100
                        )
                      )}%`,
                    }}
                  />
                </div>
              )}
            </div>
          )}
        </section>

        {/* Course / Sessions Content */}
        {loadingCourse ? (
          <div className="empty-state">
            <Loader2 size={26} className="spin" style={{ color: "var(--accent)" }} />
            <div>Đang tải danh sách Sessions & tiến độ khóa học...</div>
          </div>
        ) : sessions.length === 0 ? (
          <div className="empty-state">
            <Unlock size={34} style={{ opacity: 0.45 }} />
            <div style={{ fontSize: 14, fontWeight: 600, color: "var(--text-secondary)" }}>
              Chưa có Session nào để hiển thị
            </div>
            <div style={{ maxWidth: 460, fontSize: 12.5 }}>
              1) Dán JWT Access Token ở thanh trên và bấm <b>Xác thực & Tải khóa học</b>.<br />
              2) Chọn một khóa học ở cột trái (hoặc dán thẳng Course ID / Session ID).<br />
              3) Bấm <b>Unlock Session</b> để chạy tuần tự tiến độ hoặc thao tác từng bài học.
            </div>
          </div>
        ) : (
          sessions.map((session) => {
            const isExpanded = Boolean(expandedSessions[session.id]);
            const isLoadingSession = Boolean(loadingSessionIds[session.id]);
            const isThisRunning = unlockRun.running && unlockRun.sessionId === session.id;
            const selectedSet = getSelectedSet(session);
            const pct =
              session.progressPercent !== undefined
                ? Math.max(0, Math.min(100, Math.round(session.progressPercent)))
                : session.totalLessons > 0
                  ? Math.round((session.completedLessons / session.totalLessons) * 100)
                  : 0;

            return (
              <div
                key={session.id}
                className={`session-card ${session.locked ? "locked" : ""} ${
                  session.completed ? "completed" : ""
                }`}
              >
                <div
                  className="session-header"
                  onClick={() => toggleExpand(session)}
                >
                  <div className="session-title-area">
                    {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                    <span className="session-pos">S{session.position}</span>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="session-name" title={session.name}>
                        {session.name}
                      </div>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                          marginTop: 2,
                          flexWrap: "wrap",
                        }}
                      >
                        <span className="code-chip">{session.id}</span>
                        <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                          {session.completedLessons}/{session.totalLessons} bài học · {pct}%
                        </span>
                        {session.practices.length > 0 && (
                          <span className="badge badge-purple">
                            {session.practices.length} practice
                          </span>
                        )}
                        {session.flashcardDeckId && (
                          <span
                            className={`badge ${
                              session.flashcardKnownCount !== undefined &&
                              session.flashcardCardCount !== undefined &&
                              session.flashcardKnownCount >= session.flashcardCardCount
                                ? "badge-success"
                                : "badge-purple"
                            }`}
                            title={`Flashcard Deck ID: ${session.flashcardDeckId}`}
                          >
                            Flashcard{" "}
                            {session.flashcardKnownCount !== undefined
                              ? `${session.flashcardKnownCount}/${session.flashcardCardCount ?? "?"}`
                              : `${session.flashcardCardCount ?? "?"} thẻ`}
                            {session.flashcardKnownCount !== undefined &&
                            session.flashcardCardCount !== undefined &&
                            session.flashcardKnownCount >= session.flashcardCardCount
                              ? " ✓"
                              : ""}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div
                    className="btn-group"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {session.completed ? (
                      <span className="badge badge-success">
                        <CheckCircle2 size={11} />
                        Hoàn thành
                      </span>
                    ) : session.locked ? (
                      <span className="badge badge-danger">
                        <Lock size={11} />
                        Đang khóa
                      </span>
                    ) : (
                      <span className="badge badge-accent">
                        <Unlock size={11} />
                        Đang mở
                      </span>
                    )}

                    <button
                      type="button"
                      className="btn btn-xs"
                      onClick={() => {
                        setExpandedSessions((prev) => ({ ...prev, [session.id]: true }));
                        onLoadSessionDetail(session.id);
                      }}
                      disabled={isLoadingSession}
                      title="Tải chi tiết bài học & practice của session"
                    >
                      {isLoadingSession ? (
                        <Loader2 size={12} className="spin" />
                      ) : (
                        <RefreshCw size={12} />
                      )}
                      Tải bài
                    </button>

                    {session.flashcardDeckId && !session.locked && (
                      <button
                        type="button"
                        className="btn btn-xs btn-success"
                        disabled={busyActionKey !== null || anyRunning}
                        onClick={() => onFlashcardAction(session)}
                        title={`Tự động hoàn thành toàn bộ thẻ Flashcard của S${session.position} (${session.flashcardDeckId})`}
                      >
                        {busyActionKey === `flashcard:${session.id}` ? (
                          <Loader2 size={12} className="spin" />
                        ) : (
                          <Layers size={12} />
                        )}
                        Flashcard
                      </button>
                    )}

                    <button
                      type="button"
                      className="btn btn-xs"
                      onClick={() => onInspectRaw(`Session Raw · ${session.name}`, session.raw)}
                    >
                      <Code2 size={12} />
                      Raw
                    </button>

                    {session.locked && isSequential ? (
                      <span
                        className="badge"
                        title={
                          currentActiveSession
                            ? `Server khóa tuần tự — cần hoàn thành S${currentActiveSession.position} trước`
                            : "Session đang bị server khóa tuần tự"
                        }
                      >
                        <Lock size={11} />
                        {currentActiveSession
                          ? `Cần xong S${currentActiveSession.position} trước`
                          : "Đang khóa tuần tự"}
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-xs btn-primary"
                        disabled={anyRunning}
                        onClick={() => {
                          setExpandedSessions((prev) => ({ ...prev, [session.id]: true }));
                          onUnlockSession(
                            session,
                            session.lessons.length > 0 ? selectedSet : undefined
                          );
                        }}
                        title="Chạy chuỗi API tiến độ tuần tự cho các bài học trong session này"
                      >
                        {isThisRunning ? (
                          <Loader2 size={12} className="spin" />
                        ) : (
                          <Play size={12} />
                        )}
                        {session.completed ? "Chạy lại" : "Unlock Session"}
                      </button>
                    )}
                  </div>
                </div>

                {isExpanded && (
                  <div className="session-body">
                    {isLoadingSession ? (
                      <div style={{ padding: 14, color: "var(--text-muted)", display: "flex", alignItems: "center", gap: 8 }}>
                        <Loader2 size={14} className="spin" />
                        Đang tải danh sách bài học trong session...
                      </div>
                    ) : session.lessons.length === 0 ? (
                      <div style={{ padding: 10, color: "var(--text-muted)", fontSize: 12.5 }}>
                        Chưa tìm thấy bài học trong session này. Bấm <b>Tải bài</b> để gọi API{" "}
                        <code>/v1/student/lessons/session/:sessionId</code> hoặc xem <b>Raw</b> để kiểm tra cấu trúc trả về.
                      </div>
                    ) : (
                      <>
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 8,
                            flexWrap: "wrap",
                            paddingBottom: 4,
                          }}
                        >
                          <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                            Đã chọn <b>{selectedSet.size}</b>/{session.lessons.length} bài học cho lệnh Unlock Session
                          </div>
                          <div className="btn-group">
                            <button
                              type="button"
                              className="btn btn-xs btn-ghost"
                              onClick={() => selectSessionLessons(session, "all")}
                            >
                              Chọn tất cả
                            </button>
                            <button
                              type="button"
                              className="btn btn-xs btn-ghost"
                              onClick={() => selectSessionLessons(session, "incomplete")}
                            >
                              Chỉ chưa xong
                            </button>
                            <button
                              type="button"
                              className="btn btn-xs btn-ghost"
                              onClick={() => selectSessionLessons(session, "none")}
                            >
                              Bỏ chọn
                            </button>
                          </div>
                        </div>

                        {session.lessons.map((lesson) => {
                          const checked = selectedSet.has(lesson.id);
                          const dur = formatDuration(lesson.durationTime);
                          return (
                            <div
                              key={lesson.id}
                              className={`lesson-row ${lesson.completed ? "completed" : ""}`}
                            >
                              <div className="lesson-left">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleLessonSelect(session, lesson.id)}
                                  style={{ accentColor: "var(--accent)", cursor: "pointer" }}
                                />
                                <div style={{ minWidth: 0 }}>
                                  <div className="lesson-name">
                                    <span style={{ color: "var(--text-muted)", marginRight: 6 }}>
                                      #{lesson.position}
                                    </span>
                                    {lesson.name}
                                  </div>
                                  <div className="lesson-sub">
                                    <span
                                      className="code-chip"
                                      style={{ cursor: "pointer" }}
                                      title="Bấm để sao chép Lesson ID"
                                      onClick={() => navigator.clipboard?.writeText(lesson.id)}
                                    >
                                      {lesson.id} <Copy size={9} style={{ verticalAlign: "middle" }} />
                                    </span>
                                    {lesson.completed ? (
                                      <span className="badge badge-success">Done</span>
                                    ) : lesson.locked ? (
                                      <span className="badge badge-danger">Locked</span>
                                    ) : (
                                      <span className="badge">Pending</span>
                                    )}
                                    {lesson.hasVideo && (
                                      <span
                                        className={`badge ${
                                          lesson.videoCompleted ? "badge-success" : "badge-accent"
                                        }`}
                                      >
                                        <Video size={10} /> Video
                                        {dur ? ` ${dur}` : ""}
                                        {lesson.videoCompleted ? " ✓" : " ✗"}
                                      </span>
                                    )}
                                    {lesson.hasReading && (
                                      <span
                                        className={`badge ${
                                          lesson.readingCompleted ? "badge-success" : "badge-purple"
                                        }`}
                                      >
                                        <FileText size={10} /> Reading
                                        {lesson.readingCompleted ? " ✓" : " ✗"}
                                      </span>
                                    )}
                                    {lesson.hasQuiz && (() => {
                                      const lockStr = formatQuizLockTime(lesson.quizLockedUntil);
                                      return (
                                        <span
                                          className={`badge ${
                                            lesson.quizCompleted
                                              ? "badge-success"
                                              : lockStr
                                                ? "badge-danger"
                                                : "badge-warning"
                                          }`}
                                          title={lockStr ? `Quiz bị khóa đến ${lockStr}` : undefined}
                                        >
                                          {lockStr ? <Lock size={10} /> : <HelpCircle size={10} />}{" "}
                                          Quiz
                                          {lesson.quizCompleted
                                            ? " ✓"
                                            : lockStr
                                              ? ` khóa ${lockStr}`
                                              : " ✗"}
                                        </span>
                                      );
                                    })()}
                                  </div>
                                </div>
                              </div>

                              <div className="btn-group">
                                <button
                                  type="button"
                                  className="btn btn-xs"
                                  disabled={busyActionKey !== null || anyRunning}
                                  onClick={() => onLessonStudy(lesson)}
                                  title="GET /v1/student/progress/lessons/:id"
                                >
                                  {busyActionKey === `study:${lesson.id}` ? (
                                    <Loader2 size={11} className="spin" />
                                  ) : (
                                    <BookOpenCheck size={11} />
                                  )}
                                  Study
                                </button>

                                <button
                                  type="button"
                                  className="btn btn-xs"
                                  disabled={busyActionKey !== null || anyRunning}
                                  onClick={() => onLessonAction("open", lesson, session.id)}
                                  title="POST /v1/student/progress/lessons/:id/open"
                                >
                                  {busyActionKey === `open:${lesson.id}` ? (
                                    <Loader2 size={11} className="spin" />
                                  ) : (
                                    <Unlock size={11} />
                                  )}
                                  Open
                                </button>

                                <button
                                  type="button"
                                  className="btn btn-xs"
                                  disabled={busyActionKey !== null || anyRunning}
                                  onClick={() => onLessonAction("video", lesson, session.id)}
                                  title="POST /v1/student/progress/lessons/:id/video"
                                >
                                  {busyActionKey === `video:${lesson.id}` ? (
                                    <Loader2 size={11} className="spin" />
                                  ) : (
                                    <Video size={11} />
                                  )}
                                  Video
                                </button>

                                <button
                                  type="button"
                                  className="btn btn-xs"
                                  disabled={busyActionKey !== null || anyRunning}
                                  onClick={() => onLessonAction("reading", lesson, session.id)}
                                  title="POST /v1/student/progress/lessons/:id/reading"
                                >
                                  {busyActionKey === `reading:${lesson.id}` ? (
                                    <Loader2 size={11} className="spin" />
                                  ) : (
                                    <FileText size={11} />
                                  )}
                                  Reading
                                </button>

                                {lesson.hasQuiz && (
                                  <>
                                    {isAiReady && (
                                      <button
                                        type="button"
                                        className="btn btn-xs btn-primary"
                                        disabled={
                                          busyActionKey !== null ||
                                          anyRunning ||
                                          Boolean(formatQuizLockTime(lesson.quizLockedUntil))
                                        }
                                        onClick={() => onSilentAiQuiz(lesson, session.id)}
                                        title={
                                          formatQuizLockTime(lesson.quizLockedUntil)
                                            ? `Quiz đang bị khóa đến ${formatQuizLockTime(lesson.quizLockedUntil)}`
                                            : "1 click AI tự giải & nộp Quiz ngầm (tự qua Bài đọc nếu thiếu, không bật popup)"
                                        }
                                      >
                                        {busyActionKey === `ai-quiz:${lesson.id}` ? (
                                          <Loader2 size={11} className="spin" />
                                        ) : (
                                          <Bot size={11} />
                                        )}
                                        AI Quiz
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      className="btn btn-xs btn-success"
                                      disabled={busyActionKey !== null || anyRunning}
                                      onClick={() => onOpenQuizModal(lesson, session.id)}
                                      title="Mở giao diện xem/làm Quiz thủ công"
                                    >
                                      <HelpCircle size={11} />
                                      Mở Quiz
                                    </button>
                                  </>
                                )}

                                <button
                                  type="button"
                                  className="btn btn-xs"
                                  disabled={busyActionKey !== null || anyRunning}
                                  onClick={() => onLessonAction("quiz", lesson, session.id)}
                                  title="POST /v1/student/progress/lessons/:id/quiz (dùng Payload JSON bên phải)"
                                >
                                  {busyActionKey === `quiz:${lesson.id}` ? (
                                    <Loader2 size={11} className="spin" />
                                  ) : (
                                    <HelpCircle size={11} />
                                  )}
                                  Quiz JSON
                                </button>

                                {lesson.quizId && (
                                  <button
                                    type="button"
                                    className="btn btn-xs btn-ghost"
                                    onClick={() => onInspectQuiz(lesson.quizId!)}
                                    title={`GET /v1/student/quizzes/${lesson.quizId}`}
                                  >
                                    Xem Quiz
                                  </button>
                                )}

                                <button
                                  type="button"
                                  className="btn btn-xs btn-ghost"
                                  onClick={() => onInspectRaw(`Lesson Raw · ${lesson.name}`, lesson.raw)}
                                  title="Xem raw JSON bài học"
                                >
                                  <Code2 size={11} />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </>
                    )}

                    {session.practices.length > 0 && (
                      <div style={{ marginTop: 6, paddingTop: 8, borderTop: "1px dashed var(--border)" }}>
                        <div
                          style={{
                            fontSize: 11.5,
                            fontWeight: 600,
                            color: "var(--purple)",
                            marginBottom: 6,
                            display: "flex",
                            alignItems: "center",
                            gap: 5,
                          }}
                        >
                          <Wrench size={12} />
                          Practices trong Session ({session.practices.length})
                        </div>
                        {session.practices.map((practice) => (
                          <div
                            key={practice.id}
                            className={`lesson-row ${practice.completed ? "completed" : ""}`}
                            style={{ marginBottom: 6 }}
                          >
                            <div>
                              <div className="lesson-name">{practice.name}</div>
                              <div className="lesson-sub">
                                <span className="code-chip">{practice.id}</span>
                                {practice.completed ? (
                                  <span className="badge badge-success">Done</span>
                                ) : (
                                  <span className="badge">Pending</span>
                                )}
                              </div>
                            </div>
                            <div className="btn-group">
                              <button
                                type="button"
                                className="btn btn-xs btn-success"
                                disabled={busyActionKey !== null || anyRunning}
                                onClick={() => onPracticeAction(practice, session.id)}
                              >
                                {busyActionKey === `practice:${practice.id}` ? (
                                  <Loader2 size={11} className="spin" />
                                ) : (
                                  <Wrench size={11} />
                                )}
                                Submit Practice
                              </button>
                              <button
                                type="button"
                                className="btn btn-xs btn-ghost"
                                onClick={() => onInspectRaw(`Practice Raw · ${practice.name}`, practice.raw)}
                              >
                                <Code2 size={11} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </main>
  );
}
