import { app, auth, db } from "../../../firebase-config.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/11.0.0/firebase-auth.js";
import { collection, doc, getCountFromServer, getDoc, getDocs, limit, orderBy, query, where } from "https://www.gstatic.com/firebasejs/11.0.0/firebase-firestore.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/11.0.0/firebase-functions.js";

const $ = (id) => document.getElementById(id);
const rows = $("announcement-rows");
const notice = $("access-notice");

$("menu-button").addEventListener("click", () => $("sidebar").classList.toggle("open"));
$("signout-button").addEventListener("click", async () => {
  await signOut(auth);
  location.replace("login.html");
});

onAuthStateChanged(auth, async (user) => {
  if (!user) return location.replace("login.html");
  try {
    const token = await user.getIdTokenResult(true);
    const role = token.claims.role;
    if (!["super_admin", "admin"].includes(role)) {
      await signOut(auth);
      return location.replace("login.html?access=denied");
    }
    $("user-email").textContent = user.email || "Administrator";
    $("user-avatar").textContent = (user.email || "A").slice(0, 1).toUpperCase();
    $("role-label").textContent = role === "super_admin" ? "Super Admin · full access" : "Admin · announcements and dashboard";
    if (role === "super_admin") document.querySelector(".super-admin-link").hidden = false;
    await Promise.all([loadStudentCount(), loadAnnouncements(), loadMaintenance()]);
  } catch (error) {
    console.error("Admin dashboard load failed", error);
    notice.hidden = false;
    notice.textContent = "Dashboard data could not be loaded. Check Firebase permissions and connection.";
  }
});

async function loadStudentCount() {
  try {
    const getStudentCount = httpsCallable(getFunctions(app), "getStudentCount");
    const result = await getStudentCount();
    $("student-count").textContent = Number(result.data.total).toLocaleString();
  } catch (error) {
    $("student-count").textContent = "Unavailable";
    console.error("Could not read users count", error);
  }
}

async function loadAnnouncements() {
  try {
    const published = query(collection(db, "announcements"), where("status", "==", "published"));
    const [countSnapshot, recentSnapshot] = await Promise.all([
      getCountFromServer(published),
      getDocs(query(collection(db, "announcements"), orderBy("updatedAt", "desc"), limit(6))),
    ]);
    $("announcement-count").textContent = countSnapshot.data().count.toLocaleString();
    renderAnnouncements(recentSnapshot.docs.map((item) => ({ id: item.id, ...item.data() })));
  } catch (error) {
    $("announcement-count").textContent = "Unavailable";
    rows.innerHTML = '<tr><td colspan="4" class="empty-cell">Announcements unavailable (collection may not exist or access is denied).</td></tr>';
    console.error("Could not load announcements", error);
  }
}

function renderAnnouncements(items) {
  rows.replaceChildren();
  if (!items.length) {
    rows.innerHTML = '<tr><td colspan="4" class="empty-cell">No announcements found.</td></tr>';
    return;
  }
  items.forEach((item) => {
    const row = document.createElement("tr");
    const title = document.createElement("td"); title.textContent = item.title || "Untitled announcement";
    const type = document.createElement("td"); type.textContent = item.type || "Update";
    const status = document.createElement("td"); const badge = document.createElement("span");
    badge.className = `badge ${item.status === "published" ? "published" : "draft"}`;
    badge.textContent = item.status || "Draft"; status.append(badge);
    const date = document.createElement("td"); date.textContent = formatDate(item.publishedAt || item.updatedAt || item.createdAt);
    row.append(title, type, status, date); rows.append(row);
  });
}

async function loadMaintenance() {
  try {
    const snapshot = await getDoc(doc(db, "settings", "maintenance"));
    if (!snapshot.exists()) {
      $("maintenance-status").textContent = "Not configured";
      $("maintenance-detail").textContent = "No maintenance setting found";
      return;
    }
    const data = snapshot.data();
    $("maintenance-status").textContent = data.enabled ? "Active" : "Inactive";
    $("maintenance-detail").textContent = data.enabled ? (data.message || "Maintenance notice enabled") : "No active maintenance notice";
  } catch (error) {
    $("maintenance-status").textContent = "Unavailable";
    $("maintenance-detail").textContent = "Could not read maintenance setting";
    console.error("Could not read maintenance setting", error);
  }
}

function formatDate(value) {
  const date = value?.toDate ? value.toDate() : value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(date) : "—";
}
