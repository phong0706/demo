export interface DecodedJwtInfo {
  validJwt: boolean;
  header?: Record<string, unknown>;
  payload?: Record<string, unknown>;
  exp?: number;
  iat?: number;
  isExpired?: boolean;
  expiresInSeconds?: number;
  email?: string;
  sub?: string;
  fullName?: string;
}

export interface ApiEnvStatus {
  envPath: string;
  apiClientPath: string;
  exists: boolean;
  hasAccessToken: boolean;
  hasRefreshToken: boolean;
  accessTokenPreview: string | null;
  refreshTokenPreview: string | null;
  baseUrl: string;
  delayMs: number;
  maxRequests: number;
  accessJwt: DecodedJwtInfo | null;
}

export interface ApiTraceEntry {
  id: string;
  timestamp: string;
  label: string;
  method: string;
  endpoint: string;
  requestBody?: unknown;
  status: number;
  ok: boolean;
  durationMs: number;
  response?: unknown;
  error?: string;
  messageCode?: string;
}

export interface StudentProfile {
  id: string;
  studentCode?: string;
  fullName: string;
  email: string;
  phone?: string | null;
  avatar?: string | null;
  userType?: string;
  [key: string]: unknown;
}

export interface CourseMeta {
  id: string;
  name?: string;
  accessMode?: string;
  openLearning?: boolean;
}

export interface NormalizedCourse {
  id: string;
  name: string;
  code?: string;
  cover?: string | null;
  description?: string;
  semesterName?: string;
  categoryName?: string;
  status?: string;
  totalSessions?: number;
  completedSessions?: number;
  progressPercent?: number;
  raw: unknown;
}

export interface NormalizedPractice {
  id: string;
  name: string;
  status?: string;
  locked: boolean;
  completed: boolean;
  raw: unknown;
}

export interface NormalizedLesson {
  id: string;
  sessionId?: string;
  name: string;
  position: number;
  type?: string;
  status?: string;
  locked: boolean;
  completed: boolean;
  durationTime?: number;
  hasVideo: boolean;
  hasReading: boolean;
  hasQuiz: boolean;
  videoRequired?: boolean;
  readingRequired?: boolean;
  quizRequired?: boolean;
  quizId?: string;
  videoCompleted?: boolean;
  readingCompleted?: boolean;
  quizCompleted?: boolean;
  videoWatchPercent?: number;
  quizBestScore?: number;
  quizAttempts?: number;
  quizLockedUntil?: string;
  progressCreatedAt?: string;
  videoMinWatchPercent?: number;
  flashcardDeckId?: string;
  raw: unknown;
}

export interface NormalizedSession {
  id: string;
  courseId?: string;
  name: string;
  position: number;
  status?: string;
  locked: boolean;
  completed: boolean;
  autoPassedEmpty?: boolean;
  progressPercent?: number;
  completedLessons: number;
  totalLessons: number;
  flashcardDeckId?: string;
  flashcardDeckName?: string;
  flashcardCardCount?: number;
  flashcardKnownCount?: number;
  lessons: NormalizedLesson[];
  practices: NormalizedPractice[];
  raw: unknown;
}

export interface EndpointDescriptor {
  id: string;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  service: string;
  baseUrl: string;
  path: string;
  category: string;
  requiresAuth: boolean;
  readOnly: boolean;
  description: string;
}

export type AiProvider = "gemini" | "openai" | "ollama";

export interface AiConfig {
  provider: AiProvider;
  apiKey: string;
  baseUrl: string;
  model: string;
  autoSubmitInModal: boolean;
  fastMode: boolean;
  autoFallback: boolean;
}

export interface QuizAnswerPayload {
  questionId: string;
  selectedOptionIds?: string[];
  orderedBlockIds?: string[];
  blankAnswers?: Array<{ blankId?: string; index?: number; value: string } | string>;
  matchedPairs?: Array<{ leftId: string; rightId: string }>;
}

export interface ConnectionConfig {
  accessToken: string;
  refreshToken: string;
  baseUrl: string;
  delayMs: number;
}

export type PayloadKind = "video" | "reading" | "quiz" | "practice";

export interface PayloadTemplates {
  video: string;
  reading: string;
  quiz: string;
  practice: string;
}

export interface UnlockStepConfig {
  fetchStudyDetail: boolean;
  openLesson: boolean;
  submitVideo: boolean;
  submitReading: boolean;
  submitQuiz: boolean;
  submitPractice: boolean;
  submitFlashcard: boolean;
  skipCompleted: boolean;
  forceAllLessonSteps: boolean;
  stopOnError: boolean;
}

export interface CourseSyncConfig {
  maxSessions: number;
  waitForVideoDone: boolean;
  videoRetryIntervalSec: number;
  maxVideoWaitSec: number;
  autoWatchEnabled: boolean;
  autoWatchIntervalSec: number;
  autoRunOnNewSession: boolean;
}

export interface CourseSyncRunState {
  running: boolean;
  courseId: string | null;
  currentSessionLabel: string;
  currentStepLabel: string;
  sessionsProcessed: number;
  sessionsCompletedNow: number;
  completedTotal: number;
  totalSessions: number;
  executed: number;
  succeeded: number;
  failed: number;
  skipped: number;
  waitingMessage: string | null;
  done: boolean;
  aborted: boolean;
  durationMs?: number;
}

export interface UnlockRunState {
  running: boolean;
  sessionId: string | null;
  sessionName: string;
  totalLessons: number;
  currentIndex: number;
  currentLabel: string;
  executed: number;
  succeeded: number;
  failed: number;
  skipped: number;
  done: boolean;
  aborted: boolean;
  durationMs?: number;
}
