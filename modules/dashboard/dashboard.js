import { auth, db } from "../../firebase-config.js";
import { hasCompleteStudentInformation } from "../student/student-information.js";
import {
  getActiveAllowanceTotal,
  isAllowanceActive,
  isInCurrentPeriod,
  sumAmounts,
  summarizeExpenses,
} from "../baon/transaction-summary.mjs";
import {
  onAuthStateChanged,
  reload,
  signOut,
} from "https://www.gstatic.com/firebasejs/11.0.0/firebase-auth.js";
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
} from "https://www.gstatic.com/firebasejs/11.0.0/firebase-firestore.js";

const today = localDateKey(new Date());
const currency = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
});
let currentUser = null;
let dashboardTasks = [];
let dashboardUnsubscribers = [];

const elements = {
  welcome: document.getElementById("dashboard-welcome-heading"),
  date: document.getElementById("dashboard-current-date"),
  todo: document.getElementById("dashboard-todo-list"),
  todoStatus: document.getElementById("dashboard-todo-status"),
  todoLabel: document.getElementById("dashboard-todo-progress-label"),
  todoCount: document.getElementById("dashboard-todo-progress-count"),
  todoBar: document.getElementById("dashboard-todo-progress-bar"),
  remaining: document.getElementById("dashboard-money-remaining"),
  allowance: document.getElementById("dashboard-money-allowance"),
  expenses: document.getElementById("dashboard-money-expenses"),
  savings: document.getElementById("dashboard-money-savings"),
  moneyPeriod: document.getElementById("dashboard-money-period"),
  budgetLabel: document.getElementById("dashboard-budget-label"),
  budgetBar: document.getElementById("dashboard-budget-bar"),
  financeStatus: document.getElementById("dashboard-pera-status"),
  reviewers: document.getElementById("dashboard-reviewer-list"),
  streak: document.getElementById("dashboard-streak-count"),
  assistantForm: document.getElementById("dashboard-assistant-form"),
  assistantInput: document.getElementById("dashboard-assistant-input"),
};

const accessReason = new URLSearchParams(window.location.search).get("access");
if (accessReason === "admin-required" || accessReason === "super-admin-required") {
  const message = accessReason === "super-admin-required"
    ? "Only Super Admins can open administrator management."
    : "This account does not have Admin Portal access.";
  window.showAppNotification?.("Admin page unavailable", message, "error");
  window.history.replaceState(null, "", window.location.pathname);
}

document.querySelectorAll("[data-account-signout]").forEach((button) => {
  button.addEventListener("click", async () => {
    try {
      await signOut(auth);
      window.location.href = "login.html";
    } catch (error) {
      console.error("Unable to sign out:", error);
      showAppError("Sign out failed", error.message);
    }
  });
});

if (elements.date) {
  elements.date.textContent = new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(new Date());
}

onAuthStateChanged(auth, async (user) => {
  stopDashboardListeners();
  currentUser = null;
  if (!user) {
    window.location.href = "login.html";
    return;
  }
  try {
    const token = await user.getIdTokenResult(true);
    if (["super_admin", "admin"].includes(token.claims.role)) {
      window.location.replace("admin/dashboard.html");
      return;
    }

    await reload(user);
    if (!user.emailVerified || !(await hasCompleteStudentInformation(user))) {
      window.location.replace("signup.html?signup=verify");
      return;
    }
    if (auth.currentUser?.uid !== user.uid) return;
    currentUser = user;
    elements.welcome.textContent = `Welcome back, ${user.displayName || "Student"}`;
    loadDashboard();
  } catch (error) {
    console.error("Unable to initialize the dashboard:", error);
    showAppError("Dashboard unavailable", error.message);
  }
});

window.addEventListener("aralkap:streak-updated", (event) => {
  const streak = Number(event.detail?.currentStreak);
  if (Number.isFinite(streak) && elements.streak) {
    elements.streak.textContent = String(streak);
  }
});

window.addEventListener("pagehide", stopDashboardListeners);
window.addEventListener("pageshow", (event) => {
  if (event.persisted && currentUser) loadDashboard();
});

elements.assistantForm.addEventListener("submit", (event) => {
  event.preventDefault();
  openAssistant(elements.assistantInput?.value || "");
});

document.querySelectorAll("[data-assistant-prompt]").forEach((button) => {
  button.addEventListener("click", () => openAssistant(button.dataset.assistantPrompt));
});

function loadDashboard() {
  stopDashboardListeners();
  const taskQuery = query(
    collection(db, "users", currentUser.uid, "tasks"),
    orderBy("dueDate", "asc"),
  );
  const transactionQuery = query(
    collection(db, "users", currentUser.uid, "transactions"),
    orderBy("date", "desc"),
  );
  const reviewerCollection = collection(db, "users", currentUser.uid, "reviewers");

  listenToPanel("tasks", taskQuery, (snapshot) => {
    dashboardTasks = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
    renderTodo();
  });
  listenToPanel("transactions", transactionQuery, (snapshot) => {
    const transactions = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
    renderFinance(transactions);
  });
  listenToPanel("reviewers", reviewerCollection, (snapshot) => {
    const reviewers = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
    renderReviewers(reviewers);
  });
  loadAccountDetails().catch((error) => showPanelError("account", error));
}

function listenToPanel(panel, reference, onData) {
  try {
    dashboardUnsubscribers.push(
      onSnapshot(
        reference,
        (snapshot) => {
          onData(snapshot);
        },
        (error) => showPanelError(panel, error),
      ),
    );
  } catch (error) {
    showPanelError(panel, error);
  }
}

function stopDashboardListeners() {
  dashboardUnsubscribers.forEach((unsubscribe) => unsubscribe());
  dashboardUnsubscribers = [];
}

async function loadAccountDetails() {
  const user = currentUser;
  const [profile, streak] = await Promise.all([
    getDoc(doc(db, "users", user.uid)),
    getDoc(doc(db, "users", user.uid, "activity", "streak")),
  ]);
  if (currentUser?.uid !== user.uid) return;
  const fullName = profile.exists() ? profile.data().fullName : "";
  if (fullName && elements.welcome) {
    elements.welcome.textContent = `Welcome back, ${fullName}`;
  }
  if (streak.exists() && elements.streak) {
    const currentStreak = Number(streak.data().currentStreak || 0);
    elements.streak.textContent = String(currentStreak);
  }
}

function renderTodo() {
  elements.todoStatus.hidden = true;
  const todaysTasks = dashboardTasks.filter((task) => task.dueDate === today);
  const completed = todaysTasks.filter(isCompleted).length;
  const percentage = todaysTasks.length
    ? Math.round((completed / todaysTasks.length) * 100)
    : 0;
  elements.todoLabel.textContent = todaysTasks.length
    ? `${completed} of ${todaysTasks.length} tasks completed`
    : "A clear day starts with a plan";
  elements.todoCount.textContent = todaysTasks.length ? `${percentage}%` : "";
  elements.todoBar.style.width = `${percentage}%`;
  updateProgressbar(elements.todoBar, percentage);

    const timeOrder = String(first.dueTime || "23:59").localeCompare(
      String(second.dueTime || "23:59"),
    );
    if (timeOrder) return timeOrder;

    return String(first.title || "").localeCompare(String(second.title || ""));
  };
  const completed = orderedTasks.filter(isCompleted).length;
  const percentage = orderedTasks.length
    ? Math.round((completed / orderedTasks.length) * 100)
    : 0;
  if (elements.todoLabel) {
    elements.todoLabel.textContent = orderedTasks.length
      ? `${completed} of ${orderedTasks.length} tasks completed`
      : "Add a task to build your plan";
  }
  if (elements.todoCount) {
    elements.todoCount.textContent = orderedTasks.length ? `${percentage}%` : "";
  }
  if (elements.todoBar) {
    elements.todoBar.style.width = `${percentage}%`;
    updateProgressbar(elements.todoBar, percentage);
  }

  if (!elements.todo) return;

  if (!orderedTasks.length) {
    elements.todo.replaceChildren(
      emptyState(
        "No tasks yet",
        "Add a task and it will appear here automatically.",
        "Create a to-do",
        "Pages/tasks.html?create=todo",
      ),
    );
    return;
  }

  elements.todo.replaceChildren(...orderedTasks.map(renderTodoRow));


function renderTodoRow(task) {
  const row = createElement("a", `dashboard-todo-row${isCompleted(task) ? " is-complete" : ""}`);
  row.href = "Pages/tasks.html";
  row.setAttribute("aria-label", `Open tasks page for ${task.title || "untitled task"}`);
  const copy = createElement("div", "dashboard-todo-copy");
  copy.append(createElement("strong", "", task.title || "Untitled task"));
  if (task.description) copy.append(createElement("p", "", task.description));
  const labels = createElement("div", "dashboard-task-labels");
  labels.append(priorityBadge(task.priority));
  if (task.dueTime) labels.append(createElement("span", "dashboard-due-label", `Due ${formatTime(task.dueTime)}`));
  else labels.append(createElement("span", "dashboard-due-label", task.category || "Task"));
  labels.append(
    createElement(
      `span`,
      `dashboard-status-pill${isCompleted(task) ? " is-complete" : ""}`,
      isCompleted(task) ? "Completed" : "To Do",
    ),
  );
  row.append(checkbox, copy, labels);
  return row;
}

function renderFinance(transactions) {
  elements.financeStatus.hidden = true;
  const now = new Date();
  const activeAllowance = getActiveAllowanceTotal(transactions, now);
  const monthExpenses = summarizeExpenses(transactions, "This Month", now).totalExpenses;
  const monthAllowanceReceived = sumAmounts(
    transactions.filter((transaction) =>
      transaction.type === "Allowance" &&
      isInCurrentPeriod(transaction.date, "This Month", now),
    ),
  );
  const monthSavings = sumAmounts(
    transactions.filter((transaction) =>
      transaction.type === "Savings" &&
      transaction.status !== "cancelled" &&
      isInCurrentPeriod(transaction.date, "This Month", now),
    ),
  );
  const hasActiveAllowance = transactions.some((transaction) =>
    isAllowanceActive(transaction, now),
  );
  const remaining = Math.max(0, activeAllowance - monthExpenses);
  const used = activeAllowance > 0
    ? Math.min(100, Math.round((monthExpenses / activeAllowance) * 100))
    : 0;

  elements.remaining.textContent = hasActiveAllowance ? currency.format(remaining) : "No allowance";
  elements.moneyPeriod.textContent = hasActiveAllowance
    ? "Current active allowance minus this month’s expenses"
    : "Add an allowance to see your remaining baon.";
  elements.allowance.textContent = currency.format(monthAllowanceReceived);
  elements.expenses.textContent = currency.format(monthExpenses);
  elements.savings.textContent = currency.format(monthSavings);
  elements.budgetLabel.textContent = activeAllowance
    ? `${used}%`
    : "No active allowance";
  elements.budgetBar.style.width = `${used}%`;
  updateProgressbar(elements.budgetBar, used);
}

function renderReviewers(reviewers) {
  reviewers.sort((left, right) => reviewerDateValue(right.createdAt) - reviewerDateValue(left.createdAt));
  if (!reviewers.length) {
    elements.reviewers.replaceChildren(
      emptyState("No saved reviewers yet", "Create a reviewer from your learning materials to keep studying here.", "Generate a reviewer", "Pages/reviewer.html"),
    );
    return;
  }

  elements.reviewers.replaceChildren(
    ...reviewers.slice(0, 3).map((reviewer) => {
      const item = createElement("article", "dashboard-reviewer-item");
      const copy = createElement("div", "dashboard-reviewer-copy");
      copy.append(createElement("strong", "dashboard-reviewer-title", reviewer.title || "Study reviewer"));
      const subject = [reviewer.subjectName || reviewer.subject, reviewer.topicTitle].filter(Boolean).join(" · ");
      if (subject) copy.append(createElement("small", "dashboard-reviewer-subject", subject));
      const createdDate = formatReviewerDate(reviewer.createdAt);
      if (createdDate) {
        copy.append(createElement("small", "dashboard-reviewer-meta", `Created ${createdDate}`));
      }
      const link = createElement("a", "dashboard-continue-link", "Open");
      link.href = `Pages/reviewer.html?reviewer=${encodeURIComponent(reviewer.id)}`;
      link.setAttribute("aria-label", `Open ${reviewer.title || "reviewer"}`);
      item.append(copy, link);
      return item;
    }),
  );
}

function isCompleted(task) {
  return task.completed === true || task.status === "Completed";
}

function localDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatTime(timeString) {
  const [hour, minute] = timeString.split(":").map(Number);
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) return timeString;
  return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" })
    .format(new Date(2000, 0, 1, hour, minute));
}

function reviewerDateValue(timestamp) {
  const date = toDate(timestamp);
  return date ? date.getTime() : 0;
}

function formatReviewerDate(timestamp) {
  const date = toDate(timestamp);
  if (!date) return "";
  return date.toLocaleDateString();
}

function toDate(value) {
  const date = value?.toDate
    ? value.toDate()
    : value instanceof Date
      ? value
      : typeof value === "string" || typeof value === "number"
        ? new Date(value)
        : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
}

function priorityBadge(priority = "Medium") {
  const value = String(priority || "Medium");
  const className = value.toLowerCase().replace(/[^a-z]/g, "");
  return createElement("span", `dashboard-priority dashboard-priority--${className}`, value);
}

function createElement(tag, className = "", text = "") {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

function emptyState(title, message, linkText, href) {
  const wrapper = createElement("div", "dashboard-empty-state");
  wrapper.append(createElement("strong", "", title));
  wrapper.append(createElement("p", "", message));
  if (linkText && href) {
    const link = createElement("a", "dashboard-button dashboard-button-secondary", linkText);
    link.href = href;
    wrapper.append(link);
  }
  return wrapper;
}

function updateProgressbar(bar, value) {
  const track = bar?.closest('[role="progressbar"]');
  if (track) track.setAttribute("aria-valuenow", String(value));
}

function openAssistant(message) {
  const prompt = message.trim();
  if (!prompt) {
    elements.assistantInput?.focus();
    return;
  }
  try {
    sessionStorage.setItem("aralkap-dashboard-assistant-draft", prompt);
    window.location.href = "Pages/Acassistant.html";
  } catch (error) {
    console.error("Unable to pass the assistant prompt:", error);
    showAppError("Could not open Acassistant", "Please try opening Acassistant directly and entering your message.");
  }
}

function showPanelError(panel, error) {
  const copy = "This section could not be loaded. Please refresh to try again.";
  if (panel === "tasks") {
    elements.todoLabel.textContent = "Could not load today’s progress";
    elements.todoCount.textContent = "";
    elements.todoBar.style.width = "0%";
    updateProgressbar(elements.todoBar, 0);
    elements.todo.replaceChildren(createElement("p", "dashboard-status", copy));
  } else if (panel === "transactions") {
    elements.remaining.textContent = "Unavailable";
    elements.moneyPeriod.textContent = "Unable to calculate your current balance.";
    elements.allowance.textContent = "—";
    elements.expenses.textContent = "—";
    elements.savings.textContent = "—";
    elements.budgetLabel.textContent = "Unavailable";
    elements.budgetBar.style.width = "0%";
    updateProgressbar(elements.budgetBar, 0);
    elements.financeStatus.textContent = copy;
    elements.financeStatus.hidden = false;
  } else if (panel === "reviewers") {
    elements.reviewers.replaceChildren(createElement("p", "dashboard-status", copy));
  } else if (panel === "account" && elements.streak) {
    elements.streak.textContent = "—";
  }
  console.error(`Dashboard ${panel} error details:`, error);
}

function showStatus(id, text) {
  const status = document.getElementById(id);
  if (!status) return;
  status.textContent = text;
  status.hidden = false;
  window.setTimeout(() => {
    status.hidden = true;
  }, 5000);
}

function showAppError(title, message) {
  if (window.showAppNotification) {
    window.showAppNotification(title, message || "Please refresh and try again.", "error");
  } else {
    console.error(`${title}: ${message || "Please refresh and try again."}`);
  }
}
