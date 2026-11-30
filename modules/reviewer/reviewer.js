import { auth, db, geminiApiKey, geminiModel } from "../../firebase-config.js";
import { hasCompleteStudentInformation } from "../student/student-information.js";
import {
  onAuthStateChanged,
  signOut,
} from "https://www.gstatic.com/firebasejs/11.0.0/firebase-auth.js";
import {
  addDoc,
  collection,
  deleteDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/11.0.0/firebase-firestore.js";

const form = document.getElementById("reviewer-form");
const fileInput = document.getElementById("study-file");
const textInput = document.getElementById("study-text");
const titleInput = document.getElementById("reviewer-title");
const status = document.getElementById("reviewer-status");
const generateButton = document.getElementById("generate-reviewer");
const savedList = document.getElementById("saved-reviewers");
const savedCount = document.getElementById("reviewer-count");
const output = document.getElementById("study-output");
let currentUser = null;

document
  .querySelector("[data-account-signout]")
  ?.addEventListener("click", async () => {
    await signOut(auth);
    window.location.href = "../login.html";
  });

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    window.location.href = "../login.html";
    return;
  }
  try {
    if (!user.emailVerified || !(await hasCompleteStudentInformation(user))) {
      window.location.href = "../signup.html?signup=verify";
      return;
    }
    currentUser = user;
    const savedReviewers = await loadSavedReviewers();
    const requestedReviewerId = new URLSearchParams(window.location.search).get("reviewer");
    if (requestedReviewerId) {
      const requestedReviewer = savedReviewers.docs.find(
        (reviewer) => reviewer.id === requestedReviewerId,
      );
      if (requestedReviewer) {
        renderStudySet({ id: requestedReviewer.id, ...requestedReviewer.data() });
      } else {
        setStatus("That saved reviewer is no longer available.", true);
      }
    }
  } catch (error) {
    setStatus(error.message || "Could not load your reviewers.", true);
  }
});

function setStatus(text, isError = false) {
  status.textContent = text;
  status.classList.toggle("is-error", isError);
}

fileInput.addEventListener("change", async () => {
  const file = fileInput.files?.[0];
  if (!file) return;
  if (file.size > 10 * 1024 * 1024) {
    fileInput.value = "";
    setStatus("Choose a file smaller than 10 MB.", true);
    return;
  }
  setStatus("Reading your file…");
  try {
    textInput.value = await extractText(file);
    if (!titleInput.value.trim())
      titleInput.value = file.name.replace(/\.[^.]+$/, "");
    setStatus(
      textInput.value.trim()
        ? "Text extracted. Review it before generating."
        : "No text found in this file.",
      !textInput.value.trim(),
    );
  } catch (error) {
    textInput.value = "";
    setStatus(error.message || "Could not read this file.", true);
  }
});

async function extractText(file) {
  const extension = file.name.split(".").pop().toLowerCase();
  if (["txt", "md", "csv"].includes(extension))
    return (await file.text()).slice(0, 16000);
  if (extension !== "pdf")
    throw new Error("Use a PDF, TXT, Markdown, or CSV file.");

  const pdfjs = await import(
    "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs"
  );
  pdfjs.GlobalWorkerOptions.workerSrc =
    "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs";
  const pdf = await pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
  }).promise;
  const pagesToRead = Math.min(pdf.numPages, 40);
  const pages = [];
  for (let pageNumber = 1; pageNumber <= pagesToRead; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    pages.push(content.items.map((item) => item.str || "").join(" "));
    if (pages.join("\n").length >= 16000) break;
  }
  return pages.join("\n\n").slice(0, 16000);
}

async function generateStudySet(notes, options) {
  if (!geminiApiKey || geminiApiKey === "PASTE_YOUR_GEMINI_API_KEY_HERE") {
    throw new Error(
      "Add a Gemini API key in the existing Firebase config before generating study sets.",
    );
  }
  const intensityInstructions =
    options.intensity === "intensive"
      ? "Explain key ideas in depth, include important nuances and connections, and make the key points thorough."
      : "Keep explanations concise and focus on the main ideas.";
  const prompt = `Create a complete study reviewer using only these notes. Identify and explain all important key points; do not impose an arbitrary point count or omit important ideas. Return one JSON object with this shape: {"summary":"string","keyPoints":["string"],"terms":[{"term":"string","definition":"string"}]}. Include useful key terms when they appear in the notes. ${intensityInstructions} If notes are incomplete, mention that in the summary.\n\nNOTES:\n${notes}`;
  let data = null;
  let lastError = null;
  const retryableStatuses = new Set([429, 500, 502, 503, 504]);
  const fallbackModels = [
    ...new Set([geminiModel, "gemini-3.1-flash-lite", "gemini-3.8-flash"]),
  ].filter((model) => model !== geminiModel);
  for (const model of [geminiModel, ...fallbackModels]) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      let response;
      try {
        response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(geminiApiKey)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ role: "user", parts: [{ text: prompt }] }],
              generationConfig: {
                temperature: 0.2,
                maxOutputTokens: 2200,
              },
            }),
          },
        );
        const responseData = await response.json();
        if (response.ok) {
          data = responseData;
          break;
        }

        lastError = new Error(
          responseData.error?.message ||
            `AI request failed (${response.status}).`,
        );
        if (!retryableStatuses.has(response.status) && response.status !== 404)
          throw lastError;
        if (response.status === 404) break;
        if (attempt === 1) break;
        const retryAfter = Number(response.headers.get("Retry-After"));
        const delay =
          retryAfter > 0
            ? retryAfter * 1000
            : 700 * 2 ** attempt + Math.random() * 300;
        setStatus("AI is busy. Retrying once…");
        await new Promise((resolve) => setTimeout(resolve, delay));
      } catch (error) {
        if (
          error === lastError &&
          response &&
          !retryableStatuses.has(response.status)
        )
          throw error;
        lastError = error;
        if (attempt < 1) {
          setStatus("Connection issue. Retrying once…");
          await new Promise((resolve) =>
            setTimeout(resolve, 700 * 2 ** attempt + Math.random() * 300),
          );
        }
      }
    }
    if (data) break;
    if (model !== fallbackModels.at(-1))
      setStatus(`Switching to backup model after ${model} was unavailable…`);
  }
  if (!data) {
    throw new Error(
      lastError?.message ||
        "AI is still busy. Please wait a minute and try again.",
    );
  }
  const raw = data.candidates?.[0]?.content?.parts
    ?.map((part) => part.text || "")
    .join("")
    .trim();
  if (!raw)
    throw new Error(
      "The AI returned an empty response. Try again with clearer notes.",
    );
  const unwrapped = raw.replace(/^```(?:json)?\s*|\s*```$/g, "").trim();
  const jsonStart = unwrapped.indexOf("{");
  const jsonEnd = unwrapped.lastIndexOf("}");
  if (jsonStart < 0 || jsonEnd < jsonStart) {
    throw new Error(
      "The AI response did not contain a usable reviewer. Please try again.",
    );
  }
  const result = JSON.parse(unwrapped.slice(jsonStart, jsonEnd + 1));
  if (typeof result.summary !== "string" || !Array.isArray(result.keyPoints)) {
    throw new Error("The AI response was incomplete. Try generating again.");
  }
  result.keyPoints = result.keyPoints.map(String);
  result.terms = Array.isArray(result.terms) ? result.terms : [];
  return result;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!currentUser) return;
  const notes = textInput.value.trim();
  if (notes.length < 100) {
    setStatus("Add at least 100 characters of study text first.", true);
    return;
  }
  generateButton.disabled = true;
  setStatus("Generating your reviewer…");
  try {
    const options = { intensity: document.getElementById("study-intensity").value };
    const studySet = await generateStudySet(notes.slice(0, 16000), options);
    const title =
      titleInput.value.trim() || fileInput.files?.[0]?.name || "Study reviewer";
    const documentRef = await addDoc(
      collection(db, "users", currentUser.uid, "reviewers"),
      {
        title,
        sourceName: fileInput.files?.[0]?.name || "Pasted notes",
        settings: options,
        summary: studySet.summary,
        keyPoints: studySet.keyPoints,
        terms: studySet.terms,
        createdAt: serverTimestamp(),
      },
    );
    await pruneReviewers();
    studySet.id = documentRef.id;
    studySet.title = title;
    renderStudySet(studySet);
    await loadSavedReviewers();
    setStatus("Reviewer saved to your account.");
  } catch (error) {
    setStatus(error.message || "Could not create the reviewer.", true);
  } finally {
    generateButton.disabled = false;
  }
});

async function loadSavedReviewers() {
  await pruneReviewers();
  const savedQuery = query(
    collection(db, "users", currentUser.uid, "reviewers"),
    orderBy("createdAt", "desc"),
    limit(3),
  );
  const snapshot = await getDocs(savedQuery);
  savedList.replaceChildren();
  savedCount.textContent = `${snapshot.size} ${snapshot.size === 1 ? "reviewer" : "reviewers"}`;
  if (snapshot.empty) {
    const empty = document.createElement("p");
    empty.className = "feature-empty";
    empty.textContent = "No saved reviewers yet.";
    savedList.append(empty);
    return snapshot;
  }
  snapshot.docs.forEach((item) => {
    const data = item.data();
    const button = document.createElement("button");
    button.type = "button";
    button.className = "saved-reviewer-button";
    button.textContent = data.title || "Study reviewer";
    button.addEventListener("click", () =>
      renderStudySet({ id: item.id, ...data }),
    );
    savedList.append(button);
  });
  return snapshot;
}

async function pruneReviewers() {
  const savedQuery = query(
    collection(db, "users", currentUser.uid, "reviewers"),
    orderBy("createdAt", "desc"),
  );
  const snapshot = await getDocs(savedQuery);
  await Promise.all(snapshot.docs.slice(3).map((item) => deleteDoc(item.ref)));
}

function renderStudySet(studySet) {
  output.replaceChildren();
  output.hidden = false;
  output.scrollIntoView({ behavior: "smooth", block: "start" });

  const heading = document.createElement("div");
  heading.className = "section-heading";
  const title = document.createElement("h2");
  title.textContent = studySet.title || "Study reviewer";
  heading.append(title);
  const exportButton = document.createElement("button");
  exportButton.type = "button";
  exportButton.className = "feature-primary-button";
  exportButton.textContent = "Export reviewer";
  exportButton.addEventListener("click", () => exportStudySet(studySet));
  heading.append(exportButton);
  output.append(heading);

  const summary = document.createElement("p");
  summary.className = "reviewer-summary";
  summary.textContent = studySet.summary || "";
  output.append(summary);

  const pointsHeading = document.createElement("h3");
  pointsHeading.textContent = "Key points";
  output.append(pointsHeading);
  const points = document.createElement("ul");
  points.className = "reviewer-points";
  (studySet.keyPoints || []).forEach((point) => {
    const item = document.createElement("li");
    item.textContent = point;
    points.append(item);
  });
  output.append(points);

  if (studySet.terms?.length) {
    const termsHeading = document.createElement("h3");
    termsHeading.textContent = "Key terms";
    output.append(termsHeading);
    const terms = document.createElement("dl");
    terms.className = "reviewer-terms";
    studySet.terms.forEach(({ term, definition }) => {
      const termName = document.createElement("dt");
      termName.textContent = term || "Term";
      const meaning = document.createElement("dd");
      meaning.textContent = definition || "";
      terms.append(termName, meaning);
    });
    output.append(terms);
  }
}

function exportStudySet(studySet) {
  const lines = [studySet.title || "Study reviewer", "", "Summary", studySet.summary || "", "", "Key points", ...(studySet.keyPoints || []).map((point) => `- ${point}`)];
  if (studySet.terms?.length) lines.push("", "Key terms", ...studySet.terms.map(({ term, definition }) => `- ${term}: ${definition}`));
  const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${(studySet.title || "study-reviewer").replace(/[^a-z0-9-_]+/gi, "-")}.md`;
  link.click();
  URL.revokeObjectURL(url);
}
