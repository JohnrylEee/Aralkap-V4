import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateReadingProgress,
  isReadingProgressInput,
} from "./progress-tracking.mjs";

test("counts scrolling over reviewer reading content", () => {
  assert.equal(
    isReadingProgressInput({
      eventType: "wheel",
      isReaderContent: true,
    }),
    true,
  );
  assert.equal(
    isReadingProgressInput({
      eventType: "touchmove",
      isReaderContent: true,
    }),
    true,
  );
});

test("ignores Acassistant activity and non-reading controls", () => {
  for (const eventType of ["wheel", "touchmove", "keydown", "pointerdown"]) {
    assert.equal(
      isReadingProgressInput({
        eventType,
        key: "PageDown",
        isAssistantPanel: true,
        isReaderContent: true,
        isScrollbarDrag: true,
      }),
      false,
    );
  }
  assert.equal(
    isReadingProgressInput({
      eventType: "wheel",
      isInteractiveControl: true,
      isReaderContent: true,
    }),
    false,
  );
  assert.equal(
    isReadingProgressInput({
      eventType: "click",
      isReaderContent: true,
    }),
    false,
  );
});

test("counts keyboard scrolling and scrollbar dragging", () => {
  assert.equal(
    isReadingProgressInput({ eventType: "keydown", key: "PageDown" }),
    true,
  );
  assert.equal(
    isReadingProgressInput({ eventType: "keydown", key: "Enter" }),
    false,
  );
  assert.equal(
    isReadingProgressInput({
      eventType: "pointermove",
      isScrollbarDrag: true,
    }),
    true,
  );
});

test("calculates reading progress from section bounds only", () => {
  assert.equal(calculateReadingProgress(-250, 750, 500), 50);
  assert.equal(calculateReadingProgress(500, 1500, 500), 0);
  assert.equal(calculateReadingProgress(-500, 500, 500), 100);
  assert.equal(calculateReadingProgress(600, 900, 500), 0);
});
