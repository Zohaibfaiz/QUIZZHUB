export function getQuizShareUrl(quizId) {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}/quiz/${quizId}`;
}

export function getQuizInviteMessage(quiz) {
  const url = getQuizShareUrl(quiz.id);
  const lines = [
    `QUIZZHUB Examination Invite: ${quiz.title}`,
    `Subject: ${quiz.subject} | Duration: ${quiz.duration_minutes} mins | Total Marks: ${Number(quiz.total_marks)}`,
    `Direct Exam Link: ${url}`,
    'Please sign in with your assigned student credentials to begin your monitored exam.',
  ];
  return lines.join('\n');
}

export async function copyToClipboard(text) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return true;
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  const ok = document.execCommand('copy');
  textarea.remove();
  return ok;
}
