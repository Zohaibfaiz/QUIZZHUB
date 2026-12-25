from pydantic import BaseModel


class AnalyticsOverviewKPIs(BaseModel):
    total_evaluated: int
    average_score_pct: float
    highest_score_pct: float
    lowest_score_pct: float
    pass_percentage: float
    failure_percentage: float
    total_security_events: int
    total_suspensions: int


class QuizWiseAnalyticsItem(BaseModel):
    quiz_id: int
    title: str
    subject: str
    attempts_evaluated: int
    average_score_pct: float
    highest_score_pct: float
    lowest_score_pct: float
    pass_percentage: float
    failure_percentage: float
    suspicious_events: int


class StudentWiseAnalyticsItem(BaseModel):
    student_id: int
    full_name: str
    registration_number: str
    department: str | None = None
    evaluated_quizzes: int
    average_score_pct: float
    highest_score_pct: float
    lowest_score_pct: float
    passed_count: int
    suspicious_events: int
    warnings_count: int


class QuestionWiseAnalyticsItem(BaseModel):
    question_id: int
    quiz_id: int
    quiz_title: str
    statement: str
    question_type: str
    source: str
    max_marks: float
    total_responses: int
    correct_responses: int
    accuracy_pct: float
    average_marks_awarded: float


class EventTypeStatItem(BaseModel):
    event_type: str
    label: str
    count: int


class QuizFilterOption(BaseModel):
    quiz_id: int
    title: str


class AdminAnalyticsResponse(BaseModel):
    selected_quiz_id: int | None = None
    kpis: AnalyticsOverviewKPIs
    quiz_options: list[QuizFilterOption]
    quiz_wise: list[QuizWiseAnalyticsItem]
    student_wise: list[StudentWiseAnalyticsItem]
    question_wise: list[QuestionWiseAnalyticsItem]
    suspicious_by_type: list[EventTypeStatItem]
    pass_fail_chart: list[dict[str, str | int]]
