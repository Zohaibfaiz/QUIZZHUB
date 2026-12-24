from enum import Enum


class UserRole(str, Enum):
    ADMIN = "admin"
    STUDENT = "student"


class QuizStatus(str, Enum):
    DRAFT = "draft"
    SCHEDULED = "scheduled"
    PUBLISHED = "published"
    ACTIVE = "active"
    COMPLETED = "completed"
    EXPIRED = "expired"
    ARCHIVED = "archived"


class QuestionType(str, Enum):
    MCQ = "mcq"
    TRUE_FALSE = "true_false"
    MULTI_SELECT = "multi_select"


class QuestionSource(str, Enum):
    MANUAL = "manual"
    IMPORT = "import"
    AI = "ai"


class AttemptStatus(str, Enum):
    IN_PROGRESS = "in_progress"
    SUSPENDED = "suspended"
    APPROVED_TO_RESUME = "approved_to_resume"
    SUBMITTED = "submitted"
    DISQUALIFIED = "disqualified"


class SecurityEventType(str, Enum):
    TAB_SWITCH = "tab_switch"
    FULLSCREEN_EXIT = "fullscreen_exit"
    WINDOW_BLUR = "window_blur"
    COPY_ATTEMPT = "copy_attempt"
    PASTE_ATTEMPT = "paste_attempt"
    CONTEXT_MENU = "context_menu"
    QUIZ_INTERRUPTION = "quiz_interruption"
    MANUAL_FLAG = "manual_flag"


class ReapprovalStatus(str, Enum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"


class WarningSeverity(str, Enum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"


class NotificationType(str, Enum):
    INFO = "info"
    QUIZ_ASSIGNED = "quiz_assigned"
    WARNING = "warning"
    SUSPENSION = "suspension"
    REAPPROVAL_REQUEST = "reapproval_request"
    REAPPROVAL_DECISION = "reapproval_decision"
    RESULT_RELEASED = "result_released"
