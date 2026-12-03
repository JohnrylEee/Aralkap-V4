import { auth, db, geminiApiKey, geminiModel } from "../../firebase-config.js";
import { hasCompleteStudentInformation } from "../student/student-information.js";
import { recordDailyActivity } from "../dashboard/user-streak.js";
import {
  onAuthStateChanged,
  reload,
  signOut,
} from "https://www.gstatic.com/firebasejs/11.0.0/firebase-auth.js";
import {
  collection,
  getDocs,
  orderBy,
  query,
} from "https://www.gstatic.com/firebasejs/11.0.0/firebase-firestore.js";

const form = document.getElementById("quiz-form");
const reviewerSelect = document.getElementById("quiz-reviewer");
const status = document.getElementById("quiz-status");
const generateButton = document.getElementById("generate-quiz");
const editor = document.getElementById("quiz-editor");
const nav = document.getElementById("question-nav");
const answerGrid = document.getElementById("answer-grid");
const palette = ["blue", "peach", "cream", "navy"];
let currentUser = null;
let reviewers = [];
let questions = [];
let activeIndex = 0;
let answered = new Set();
let score = 0;

document.querySelectorAll("[data-account-signout]").forEach((button) => {
  button.addEventListener("click", async () => {
    await signOut(auth);
    window.location.href = "../login.html";
  });
});

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    window.location.href = "../login.html";
    return;
  }
  try {
    await reload(user);
    if (!user.emailVerified || !(await hasCompleteStudentInformation(user))) {
      window.location.href = "../signup.html?signup=verify";
      return;
    }
    currentUser = user;
    await loadReviewers();
  } catch (error) {
    setStatus(error.message || "Could not load your reviewers.", true);
  }
});

function setStatus(message, isError = false) {
  status.textContent = message;
  status.classList.toggle("is-error", isError);
}

async function loadReviewers() {
  const reviewerQuery = query(
    collection(db, "users", currentUser.uid, "reviewers"),
    orderBy("createdAt", "desc"),
  );
  const snapshot = await getDocs(reviewerQuery);
  reviewers = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
  reviewerSelect.replaceChildren();
  if (!reviewers.length) {
    reviewerSelect.add(new Option("Create a reviewer first", ""));
    reviewerSelect.disabled = true;
    generateButton.disabled = true;
    setStatus(
      "Your saved reviewers will appear here. Create one on the Reviewers page first.",
    );
    return;
  }
  reviewerSelect.add(new Option("Choose a reviewer", ""));
  reviewers.forEach((reviewer) =>
    reviewerSelect.add(
      new Option(reviewer.title || "Study reviewer", reviewer.id),
    ),
  );
  const requestedReviewerId = new URLSearchParams(window.location.search).get("reviewer");
  if (reviewers.some((reviewer) => reviewer.id === requestedReviewerId)) {
    reviewerSelect.value = requestedReviewerId;
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const reviewer = reviewers.find((item) => item.id === reviewerSelect.value);
  const count = Number(document.getElementById("quiz-count").value);
  if (!reviewer) {
    setStatus("Choose one of your saved reviewers.", true);
    return;
  }
  if (count < 1 || count > 20) {
    setStatus("Choose 1–20 questions.", true);
    return;
  }
  if (!geminiApiKey || geminiApiKey === "PASTE_YOUR_GEMINI_API_KEY_HERE") {
    setStatus(
      "Add a Gemini API key in the existing Firebase config before generating quizzes.",
      true,
    );
    return;
  }
  generateButton.disabled = true;
  setStatus("Generating your quiz…");
  try {
    const intensity = document.getElementById("quiz-intensity").value;
    questions = await generateQuestions(reviewer, count, intensity);
    activeIndex = 0;
    score = 0;
    answered = new Set();
    renderQuiz(reviewer.title || "Practice quiz");
    editor.hidden = false;
    editor.scrollIntoView({ behavior: "smooth", block: "start" });
    setStatus(
      "Quiz ready. It exists only for this session and has not been saved.",
    );
  } catch (error) {
    setStatus(error.message || "Could not generate the quiz.", true);
  } finally {
    generateButton.disabled = false;
  }
});

async function generateQuestions(reviewer, count, intensity) {
  const sectionSource = (reviewer.sections || [])
    .map((section) => `${section.heading || "Section"}\n${section.content || ""}\n${(section.bullets || []).join("\n")}`)
    .join("\n\n");
  const source = `Title: ${reviewer.title || "Study reviewer"}\nSummary: ${reviewer.summary || ""}\nKey points: ${(reviewer.keyPoints || []).join("\n- ")}\nTerms: ${(reviewer.terms || []).map((item) => `${item.term}: ${item.definition}`).join("\n")}\nSections:\n${sectionSource}`;
  const level =
    intensity === "intensive"
      ? "Make questions challenging and test connections and careful understanding."
      : "Use a balanced mix of recall and understanding questions.";
  const prompt = `Create exactly ${count} multiple-choice study questions from the reviewer below. Return one JSON object: {"questions":[{"question":"string","options":["string","string","string","string"],"answerIndex":0,"explanation":"string"}]}. Each question must have exactly four concise options and one correct answer. answerIndex is zero-based. ${level} Use only the supplied reviewer.\n\nREVIEWER:\n${source}`;
  let lastError;
  const models = [
    ...new Set([
      geminiModel,
      "gemini-3.1-flash-lite",
      "gemini-3.8-flash",
      "gemini-2.5-flash",
    ]),
  ];
  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(geminiApiKey)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ role: "user", parts: [{ text: prompt }] }],
              generationConfig: {
                temperature: 0.25,
                maxOutputTokens: Math.min(5000, 500 + count * 180),
              },
            }),
          },
        );
        const data = await response.json();
        if (!response.ok) {
          lastError = new Error(
            data.error?.message || `AI request failed (${response.status}).`,
          );
          if (response.status === 404) break;
          if (
            [429, 500, 502, 503, 504].includes(response.status) &&
            attempt === 0
          ) {
            setStatus("AI is busy. Retrying once…");
            await new Promise((resolve) => setTimeout(resolve, 800));
            continue;
          }
          break;
        }
        const raw =
          data.candidates?.[0]?.content?.parts
            ?.map((part) => part.text || "")
            .join("")
            .trim() || "";
        const cleaned = raw.replace(/^```(?:json)?\s*|\s*```$/g, "").trim();
        const first = cleaned.indexOf("{");
        const last = cleaned.lastIndexOf("}");
        if (first < 0 || last < first)
          throw new Error(
            "The AI response did not contain a usable quiz. Please try again.",
          );
        const result = JSON.parse(cleaned.slice(first, last + 1));
        const valid = (result.questions || [])
          .filter(
            (item) =>
              typeof item.question === "string" &&
              Array.isArray(item.options) &&
              item.options.length === 4 &&
              Number.isInteger(item.answerIndex) &&
              item.answerIndex >= 0 &&
              item.answerIndex < 4,
          )
          .slice(0, count);
        if (!valid.length)
          throw new Error(
            "The AI could not create questions from this reviewer.",
          );
        return valid;
      } catch (error) {
        lastError = error;
        if (
          error instanceof SyntaxError ||
          ![429, 500, 502, 503, 504].some((code) =>
            String(error.message).includes(String(code)),
          )
        )
          break;
      }
    }
  }
  throw lastError || new Error("AI is busy. Please try again in a moment.");
}

function renderQuiz(title) {
  document.getElementById("quiz-title").textContent = title;
  document.getElementById("question-total").textContent =
    `${questions.length} ${questions.length === 1 ? "Question" : "Questions"}`;
  nav.replaceChildren();
  questions.forEach((item, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "ak-quiz-nav-item";
    button.addEventListener("click", () => {
      activeIndex = index;
      renderQuestion();
    });
    const number = document.createElement("span");
    number.className = "ak-quiz-nav-number";
    number.textContent = `${index + 1}`;
    const title = document.createElement("span");
    title.className = "ak-quiz-nav-title";
    title.textContent = item.question;
    button.append(number, title);
    nav.append(button);
  });
  document.getElementById("next-question").onclick = () => {
    if (activeIndex < questions.length - 1) {
      activeIndex += 1;
      renderQuestion();
    }
  };
  renderQuestion();
}

function renderQuestion() {
  const item = questions[activeIndex];
  document
    .querySelectorAll(".ak-quiz-nav-item")
    .forEach((button, index) =>
      button.classList.toggle("is-active", index === activeIndex),
    );
  document.getElementById("question-position").textContent =
    `QUESTION ${activeIndex + 1} OF ${questions.length}`;
  document.getElementById("question-prompt").textContent = item.question;
  document.getElementById("quiz-feedback").textContent = "";
  document.getElementById("quiz-score").textContent =
    `Score: ${score} / ${answered.size}`;
  const next = document.getElementById("next-question");
  next.textContent =
    activeIndex === questions.length - 1 ? "Finish quiz" : "Next question";
  next.disabled =
    !answered.has(activeIndex) || activeIndex === questions.length - 1;
  answerGrid.replaceChildren();
  item.options.forEach((answer, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `ak-quiz-answer ak-quiz-${palette[index]}`;
    button.disabled = answered.has(activeIndex);
    const shape = document.createElement("span");
    shape.className = "ak-quiz-answer-shape";
    shape.textContent = ["▲", "◆", "●", "■"][index];
    const text = document.createElement("span");
    text.textContent = answer;
    button.append(shape, text);
    button.addEventListener("click", () => chooseAnswer(index));
    if (answered.has(activeIndex) && index === item.answerIndex)
      button.classList.add("is-correct");
    answerGrid.append(button);
  });
  if (answered.has(activeIndex))
    document.getElementById("quiz-feedback").textContent =
      item.explanation || "Answer checked.";
}

async function chooseAnswer(index) {
  if (answered.has(activeIndex)) return;
  const item = questions[activeIndex];
  answered.add(activeIndex);
  const correct = index === item.answerIndex;
  if (correct) score += 1;
  document
    .querySelectorAll(".ak-quiz-answer")
    .forEach((button, buttonIndex) => {
      button.disabled = true;
      if (buttonIndex === item.answerIndex) button.classList.add("is-correct");
      else if (buttonIndex === index) button.classList.add("is-incorrect");
    });
  document.getElementById("quiz-feedback").textContent =
    `${correct ? "Correct! " : "Not quite. "}${item.explanation || ""}`;
  document.getElementById("quiz-score").textContent =
    `Score: ${score} / ${answered.size}`;
  const next = document.getElementById("next-question");
  next.disabled = false;
  if (activeIndex === questions.length - 1) {
    next.disabled = true;
    next.textContent = `Finished · ${score}/${questions.length}`;
    if (currentUser) await recordDailyActivity(currentUser).catch(() => {});
  }
}

document.getElementById("new-quiz").addEventListener("click", () => {
  editor.hidden = true;
  questions = [];
  setStatus("Choose a reviewer to generate another temporary quiz.");
  editor.scrollIntoView({ behavior: "smooth", block: "start" });
});
