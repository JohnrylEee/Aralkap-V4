import { auth } from "../../firebase-config.js";
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/11.0.0/firebase-auth.js";

const form = document.getElementById("login-form");
const errorBox = document.getElementById("login-error");

onAuthStateChanged(auth, async (user) => {
  if (!user) return;
  try {
    const token = await user.getIdTokenResult(true);
    const role = token.claims.role;
    if (role === "super_admin" || role === "admin") location.replace("dashboard.html");
    else {
      await signOut(auth);
      errorBox.textContent = "This account does not have Admin Portal access.";
    }
  } catch (error) {
    errorBox.textContent = error.message || "Could not verify administrator access.";
  }
});

form?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = form.querySelector("button[type=submit], button:not([type])");
  button.disabled = true;
  errorBox.textContent = "";
  try {
    const email = form.elements.email.value.trim();
    const password = form.elements.password.value;
    const credential = await signInWithEmailAndPassword(auth, email, password);
    const token = await credential.user.getIdTokenResult(true);
    if (!["super_admin", "admin"].includes(token.claims.role)) {
      await signOut(auth);
      throw new Error("This account does not have Admin Portal access.");
    }
    location.replace("dashboard.html");
  } catch (error) {
    errorBox.textContent = error.code?.startsWith("auth/") ? "Sign-in failed. Check your email and password." : error.message;
  } finally {
    button.disabled = false;
  }
});
