import { useMemo, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Loader2,
  RefreshCw,
  Search,
} from "lucide-react";
import type { NormalizedCourse } from "../types";

interface CourseSidebarProps {
  courses: NormalizedCourse[];
  selectedCourseId: string | null;
  loading: boolean;
  hasToken: boolean;
  onSelectCourse: (courseId: string) => void;
  onReloadCourses: () => void;
  onDirectCourseJump: (courseId: string) => void;
  onDirectSessionJump: (sessionId: string) => void;
}

export function CourseSidebar({
  courses,
  selectedCourseId,
  loading,
  hasToken,
  onSelectCourse,
  onReloadCourses,
  onDirectCourseJump,
  onDirectSessionJump,
}: CourseSidebarProps) {
  const [query, setQuery] = useState("");
  const [courseTab, setCourseTab] = useState<"all" | "active" | "completed">("all");
  const [directCourseId, setDirectCourseId] = useState("");
  const [directSessionId, setDirectSessionId] = useState("");

  const isCourseCompleted = (c: NormalizedCourse) =>
    c.status === "completed" ||
    (c.progressPercent !== undefined && c.progressPercent >= 100) ||
    (c.totalSessions !== undefined &&
      c.totalSessions > 0 &&
      (c.completedSessions ?? 0) >= c.totalSessions);

  const isCourseInProgress = (c: NormalizedCourse) =>
    !isCourseCompleted(c) &&
    ((c.completedSessions ?? 0) > 0 ||
      (c.progressPercent !== undefined && c.progressPercent > 0) ||
      c.status === "in_progress");

  const activeCount = useMemo(
    () => courses.filter(isCourseInProgress).length,
    [courses]
  );
  const completedCount = useMemo(
    () => courses.filter(isCourseCompleted).length,
    [courses]
  );

  const filteredCourses = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = courses.filter((c) => {
      if (courseTab === "active" && !isCourseInProgress(c)) return false;
      if (courseTab === "completed" && !isCourseCompleted(c)) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.code ?? "").toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q) ||
        (c.categoryName ?? "").toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => (b.completedSessions ?? 0) - (a.completedSessions ?? 0));
  }, [courses, query, courseTab]);

  return (
    <aside className="pane pane-left">
      <div className="pane-header">
        <div className="pane-title">
          <BookOpen size={14} />
          Khóa học ({courses.length})
        </div>
        <button
          type="button"
          className="btn btn-xs"
          onClick={onReloadCourses}
          disabled={loading || !hasToken}
          title="Tải lại danh sách khóa học"
        >
          {loading ? <Loader2 size={12} className="spin" /> : <RefreshCw size={12} />}
          Tải lại
        </button>
      </div>

      <div style={{ padding: "10px 12px 0", flexShrink: 0, display: "flex", flexDirection: "column", gap: 6 }}>
        <div className="input-wrap">
          <input
            type="text"
            className="input"
            placeholder="Tìm theo tên, mã hoặc ID..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ paddingLeft: 30 }}
          />
          <Search
            size={13}
            style={{
              position: "absolute",
              left: 10,
              color: "var(--text-muted)",
              pointerEvents: "none",
            }}
          />
        </div>
        {courses.length > 0 && (
          <div className="btn-group">
            <button
              type="button"
              className={`btn btn-xs ${courseTab === "all" ? "btn-primary" : ""}`}
              onClick={() => setCourseTab("all")}
            >
              Tất cả ({courses.length})
            </button>
            <button
              type="button"
              className={`btn btn-xs ${courseTab === "active" ? "btn-primary" : ""}`}
              onClick={() => setCourseTab("active")}
            >
              Đang học ({activeCount})
            </button>
            <button
              type="button"
              className={`btn btn-xs ${courseTab === "completed" ? "btn-success" : ""}`}
              onClick={() => setCourseTab("completed")}
            >
              Xong ({completedCount})
            </button>
          </div>
        )}
      </div>

      <div className="pane-scroll">
        {loading && courses.length === 0 ? (
          <div className="empty-state">
            <Loader2 size={22} className="spin" />
            <div>Đang tải khóa học từ Rikkei LMS...</div>
          </div>
        ) : filteredCourses.length === 0 ? (
          <div className="empty-state">
            <BookOpen size={24} />
            <div style={{ fontSize: 12.5 }}>
              {hasToken
                ? "Chưa có khóa học nào. Bấm 'Xác thực & Tải khóa học' hoặc nhập ID trực tiếp bên dưới."
                : "Nhập Access Token ở thanh trên rồi bấm 'Xác thực & Tải khóa học'."}
            </div>
          </div>
        ) : (
          filteredCourses.map((course) => {
            const isActive = course.id === selectedCourseId;
            const pct =
              course.progressPercent !== undefined
                ? Math.max(0, Math.min(100, Math.round(course.progressPercent)))
                : null;
            return (
              <button
                key={course.id}
                type="button"
                className={`course-item ${isActive ? "active" : ""}`}
                onClick={() => onSelectCourse(course.id)}
              >
                <div className="course-name">{course.name}</div>
                <div className="course-meta">
                  <span className="code-chip">{course.code || course.id.slice(0, 12)}</span>
                  {course.totalSessions !== undefined ? (
                    <span>
                      {course.completedSessions ?? 0}/{course.totalSessions} sessions
                    </span>
                  ) : pct !== null ? (
                    <span>{pct}%</span>
                  ) : null}
                </div>
                {course.categoryName && (
                  <div style={{ fontSize: 11, color: "var(--text-secondary)" }}>
                    {course.categoryName}
                    {course.semesterName ? ` · ${course.semesterName}` : ""}
                  </div>
                )}
                {pct !== null && (
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${pct}%` }} />
                  </div>
                )}
              </button>
            );
          })
        )}
      </div>

      <div className="direct-jump-box">
        <div
          style={{
            fontSize: 11,
            fontWeight: 700,
            textTransform: "uppercase",
            letterSpacing: "0.05em",
            color: "var(--text-muted)",
          }}
        >
          Mở nhanh bằng ID
        </div>
        <form
          style={{ display: "flex", gap: 5 }}
          onSubmit={(e) => {
            e.preventDefault();
            if (directCourseId.trim()) onDirectCourseJump(directCourseId.trim());
          }}
        >
          <input
            type="text"
            className="input mono"
            placeholder="Course ID..."
            value={directCourseId}
            onChange={(e) => setDirectCourseId(e.target.value)}
          />
          <button
            type="submit"
            className="btn btn-sm"
            disabled={!directCourseId.trim() || !hasToken}
            title="Tải trực tiếp Course ID"
          >
            <ArrowRight size={13} />
          </button>
        </form>

        <form
          style={{ display: "flex", gap: 5 }}
          onSubmit={(e) => {
            e.preventDefault();
            if (directSessionId.trim()) onDirectSessionJump(directSessionId.trim());
          }}
        >
          <input
            type="text"
            className="input mono"
            placeholder="Session ID..."
            value={directSessionId}
            onChange={(e) => setDirectSessionId(e.target.value)}
          />
          <button
            type="submit"
            className="btn btn-sm"
            disabled={!directSessionId.trim() || !hasToken}
            title="Tải trực tiếp Session ID"
          >
            <ArrowRight size={13} />
          </button>
        </form>
      </div>
    </aside>
  );
}
