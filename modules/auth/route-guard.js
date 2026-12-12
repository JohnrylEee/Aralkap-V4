import { auth } from "../../firebase-config.js";
import { hasCompleteStudentInformation } from "../student/student-information.js";
import { onAuthStateChanged, reload } from "https://www.gstatic.com/firebasejs/11.0.0/firebase-auth.js";

const isSubpage = window.location.pathname.includes("/Pages/");
const prefix = isSubpage ? "../" : "";

export function protectAppPage() {
  onAuthStateChanged(auth, async (user) => {
    if (!user) {
      window.location.replace(`${prefix}login.html`);
      return;
    }

    try {
      await reload(user);
      const complete = await hasCompleteStudentInformation(user);
      if (!user.emailVerified || !complete) {
        window.location.replace(`${prefix}signup.html?signup=verify`);
        return;
      }

      // Reveal the page only after auth + profile checks pass
      document.body.classList.add("auth-ready");
    } catch (error) {
      console.error("Auth guard check failed:", error);
      window.location.replace(`${prefix}login.html`);
    }
  });
}

// Optional: use on login.html / signup.html so logged-in users can't open auth pages
export function redirectIfAuthenticated() {
  onAuthStateChanged(auth, async (user) => {
    if (!user) return;
    try {
      await reload(user);
      if (user.emailVerified && (await hasCompleteStudentInformation(user))) {
        window.location.replace(`${prefix}dashboard.html`);
      }
    } catch {
      // Stay on login/signup if check fails
    }
  });
}
