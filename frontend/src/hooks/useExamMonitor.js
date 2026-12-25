import { useCallback, useEffect, useRef, useState } from 'react';
import { reportSecurityEvent } from '../api/student';

/**
 * Practical browser exam monitoring hook:
 * - Requests fullscreen when enabled & detects fullscreen exits
 * - Detects tab switching (visibilitychange) and window focus loss (blur) with debounce
 * - Restricts & logs copy, cut, paste, and contextmenu where configured
 * Note: Logs indicators of suspicious activity; never claims guaranteed screenshot prevention.
 */
export default function useExamMonitor({
  attemptId,
  enabled,
  securityConfig,
  initialEventCount = 0,
  onWarning,
  onSuspended,
}) {
  const [isFullscreen, setIsFullscreen] = useState(Boolean(document.fullscreenElement));
  const [eventCount, setEventCount] = useState(initialEventCount);
  const [latestWarning, setLatestWarning] = useState(null);

  const hadFullscreenRef = useRef(Boolean(document.fullscreenElement));
  const lastEventTsRef = useRef({});
  const onWarningRef = useRef(onWarning);
  const onSuspendedRef = useRef(onSuspended);
  onWarningRef.current = onWarning;
  onSuspendedRef.current = onSuspended;

  useEffect(() => {
    setEventCount(initialEventCount);
  }, [initialEventCount]);

  const sendEvent = useCallback(
    async (eventType, details) => {
      if (!enabled || !attemptId) return;

      // Debounce identical rapid-fire events (e.g. blur + visibilitychange within 1.5s)
      const now = Date.now();
      const lastSame = lastEventTsRef.current[eventType] || 0;
      const lastTabOrBlur = Math.max(
        lastEventTsRef.current.tab_switch || 0,
        lastEventTsRef.current.window_blur || 0
      );
      if (now - lastSame < 1500) return;
      if (eventType === 'window_blur' && now - lastTabOrBlur < 1500) return;
      lastEventTsRef.current[eventType] = now;

      try {
        const res = await reportSecurityEvent(attemptId, { eventType, details });
        setEventCount(res.suspicious_event_count);

        if (res.suspended || res.attempt_status === 'suspended') {
          if (onSuspendedRef.current) onSuspendedRef.current(res);
          return;
        }
        if (res.warning_issued && res.warning_message) {
          const warnObj = {
            severity: res.warning_severity || 'medium',
            message: res.warning_message,
            count: res.suspicious_event_count,
            threshold: res.suspension_threshold,
          };
          setLatestWarning(warnObj);
          if (onWarningRef.current) onWarningRef.current(warnObj);
        }
      } catch {
        // Never disrupt exam rendering on transient telemetry failure
      }
    },
    [attemptId, enabled]
  );

  const enterFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
        hadFullscreenRef.current = true;
        setIsFullscreen(true);
      }
    } catch {
      // Browser may require an explicit button click gesture — handled cleanly in UI banner
    }
  }, []);

  useEffect(() => {
    if (!enabled || !securityConfig) return undefined;

    const handleFullscreenChange = () => {
      const active = Boolean(document.fullscreenElement);
      setIsFullscreen(active);
      if (active) {
        hadFullscreenRef.current = true;
      } else if (securityConfig.require_fullscreen && hadFullscreenRef.current) {
        sendEvent('fullscreen_exit', 'Student exited browser fullscreen mode during active exam.');
      }
    };

    const handleVisibilityChange = () => {
      if (securityConfig.detect_tab_switch && document.hidden) {
        sendEvent('tab_switch', 'Exam tab lost visibility (switched tab or minimized window).');
      }
    };

    const handleWindowBlur = () => {
      if (securityConfig.detect_tab_switch && !document.hidden) {
        sendEvent('window_blur', 'Browser exam window lost focus.');
      }
    };

    const handleCopy = (e) => {
      if (!securityConfig.restrict_copy_paste) return;
      e.preventDefault();
      sendEvent('copy_attempt', 'Blocked copy/cut action inside exam interface.');
    };

    const handlePaste = (e) => {
      if (!securityConfig.restrict_copy_paste) return;
      e.preventDefault();
      sendEvent('paste_attempt', 'Blocked paste action inside exam interface.');
    };

    const handleContextMenu = (e) => {
      if (!securityConfig.restrict_copy_paste) return;
      e.preventDefault();
      sendEvent('context_menu', 'Blocked right-click context menu inside exam interface.');
    };

    const handleKeyDown = (e) => {
      if (!securityConfig.restrict_copy_paste) return;
      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && ['c', 'v', 'x'].includes(key)) {
        e.preventDefault();
        sendEvent(
          key === 'v' ? 'paste_attempt' : 'copy_attempt',
          `Blocked keyboard shortcut Ctrl+${key.toUpperCase()} inside exam interface.`
        );
      }
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);
    document.addEventListener('copy', handleCopy);
    document.addEventListener('cut', handleCopy);
    document.addEventListener('paste', handlePaste);
    document.addEventListener('contextmenu', handleContextMenu);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
      document.removeEventListener('copy', handleCopy);
      document.removeEventListener('cut', handleCopy);
      document.removeEventListener('paste', handlePaste);
      document.removeEventListener('contextmenu', handleContextMenu);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [enabled, securityConfig, sendEvent]);

  return {
    isFullscreen,
    eventCount,
    latestWarning,
    dismissWarning: () => setLatestWarning(null),
    enterFullscreen,
  };
}
