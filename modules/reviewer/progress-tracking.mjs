const READING_SCROLL_KEYS = new Set([
  "ArrowDown",
  "ArrowUp",
  "PageDown",
  "PageUp",
  "Home",
  "End",
  " ",
]);

export function isReadingProgressInput({
  eventType,
  key,
  isAssistantPanel,
  isInteractiveControl,
  isReaderContent,
  isScrollbarDrag,
}) {
  if (isAssistantPanel || isInteractiveControl) return false;
  if (eventType === "keydown") return READING_SCROLL_KEYS.has(key);
  if (eventType === "wheel" || eventType === "touchmove") return isReaderContent;
  if (eventType === "pointerdown" || eventType === "pointermove") {
    return isScrollbarDrag;
  }
  return false;
}

export function calculateReadingProgress(firstSectionTop, lastSectionBottom, viewportHeight) {
  const scrollableHeight =
    lastSectionBottom - firstSectionTop - viewportHeight;
  if (scrollableHeight <= 0) {
    return firstSectionTop < viewportHeight && lastSectionBottom > 0 ? 100 : 0;
  }

  return Math.max(
    0,
    Math.min(
      100,
      Math.round((-firstSectionTop / scrollableHeight) * 100),
    ),
  );
}
