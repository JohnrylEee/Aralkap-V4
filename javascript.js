// One shared notification pattern keeps action feedback clear and consistent.
window.showAppNotification = function (title, message, type = "info") {
  let region = document.querySelector("[data-notification-region]");
  if (!region) {
    region = document.createElement("div");
    region.className = "app-notification-region";
    region.dataset.notificationRegion = "";
    region.setAttribute("aria-label", "Notifications");
    document.body.append(region);
  }
  const notice = document.createElement("section");
  notice.className = `app-notification app-notification--${type}`;
  notice.setAttribute("role", type === "error" ? "alert" : "status");
  const heading = document.createElement("strong");
  heading.textContent = title;
  const detail = document.createElement("span");
  detail.textContent = message;
  notice.append(heading, detail);
  region.append(notice);
  window.setTimeout(() => notice.remove(), 6000);
};

const isAppPage = document.body.classList.contains("app-page");
const themeButtons = isAppPage
  ? document.querySelectorAll(".settings-theme-button")
  : [];

function applyTheme(theme) {
  if (!isAppPage) return;
  document.body.setAttribute("data-theme", theme);
}

if (isAppPage) {
  applyTheme(localStorage.getItem("aralkap-theme") || "light");
}

themeButtons.forEach((button) => {
  button.addEventListener("click", () => {
    const currentTheme = document.body.getAttribute("data-theme");
    const nextTheme = currentTheme === "dark" ? "light" : "dark";

    localStorage.setItem("aralkap-theme", nextTheme);
    applyTheme(nextTheme);
  });
});

const sidebarToggle = document.getElementById("sidebar-toggle");

if (sidebarToggle) {
  const mobileView = window.matchMedia("(max-width: 700px)");

  function syncSidebar() {
    sidebarToggle.checked = mobileView.matches
      ? false
      : localStorage.getItem("sidebarCollapsed") === "true";
    document.documentElement.classList.add("sidebar-ready");
  }

  syncSidebar();

  sidebarToggle.addEventListener("change", () => {
    if (!mobileView.matches) {
      localStorage.setItem("sidebarCollapsed", String(sidebarToggle.checked));
    }
  });

  mobileView.addEventListener("change", syncSidebar);
}

function initializeAuthenticationViews() {
  const authPage = document.querySelector(".auth-page");
  if (!authPage) return;

  const views = authPage.querySelectorAll(".auth-view");

  function showView(viewId) {
    views.forEach((view) => {
      view.hidden = view.id !== viewId;
    });

    authPage.querySelectorAll(".form-message").forEach((message) => {
      message.textContent = "";
    });
  }

  authPage.querySelectorAll("[data-show]").forEach((button) => {
    button.addEventListener("click", () => {
      showView(button.dataset.show);
    });
  });

  authPage.querySelectorAll("[data-toggle-password]").forEach((button) => {
    button.addEventListener("click", () => {
      const input = authPage.querySelector(`#${button.dataset.togglePassword}`);
      if (!input) return;

      const shouldShowPassword = input.type === "password";
      input.type = shouldShowPassword ? "text" : "password";

      const icon = button.querySelector("img");
      if (icon) {
        icon.src = shouldShowPassword ? "Icons/hide.png" : "Icons/show.png";
      }

      button.setAttribute(
        "aria-label",
        shouldShowPassword ? "Hide password" : "Show password",
      );
    });
  });
}

initializeAuthenticationViews();

function initializeLandingNavigation() {
  const menuToggle = document.getElementById("landing-menu-toggle");
  const navLinks = document.getElementById("landing-nav-links");

  if (!menuToggle || !navLinks) return;

  menuToggle.addEventListener("click", () => {
    const isOpen = navLinks.classList.toggle("show");
    menuToggle.setAttribute("aria-expanded", String(isOpen));
  });

  navLinks.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => {
      navLinks.classList.remove("show");
      menuToggle.setAttribute("aria-expanded", "false");
    });
  });
}

function initializeFeatureCarousel() {
  const track = document.getElementById("landing-carousel-track");
  const slides = document.querySelectorAll(".landing-feature-slide");
  const dots = document.querySelectorAll(".carousel-dot");
  const previousButton = document.getElementById("carousel-prev");
  const nextButton = document.getElementById("carousel-next");

  if (!track || slides.length === 0) return;

  let activeIndex = 0;

  function showSlide(index) {
    activeIndex = (index + slides.length) % slides.length;
    const previousIndex = (activeIndex - 1 + slides.length) % slides.length;
    const nextIndex = (activeIndex + 1) % slides.length;

    slides.forEach((slide, slideIndex) => {
      slide.classList.remove("is-active", "is-prev", "is-next");

      if (slideIndex === activeIndex) {
        slide.classList.add("is-active");
      } else if (slideIndex === previousIndex) {
        slide.classList.add("is-prev");
      } else if (slideIndex === nextIndex) {
        slide.classList.add("is-next");
      }
    });

    dots.forEach((dot, dotIndex) => {
      dot.classList.toggle("active", dotIndex === activeIndex);
    });
  }

  previousButton?.addEventListener("click", () => {
    showSlide(activeIndex - 1);
  });

  nextButton?.addEventListener("click", () => {
    showSlide(activeIndex + 1);
  });

  dots.forEach((dot) => {
    dot.addEventListener("click", () => {
      showSlide(Number(dot.dataset.slide));
    });
  });

  showSlide(0);
}

document.addEventListener("DOMContentLoaded", () => {
  initializeLandingNavigation();
  initializeFeatureCarousel();
});

function initializeScrollReveal() {
  const revealElements = document.querySelectorAll(
    ".landing-section-heading, .landing-carousel-window, .landing-cta, " +
      ".landing-footer, .about-story, .about-cta, .about-purpose, " +
      ".about-offers, .landing-hero, .about-hero, .about-team",
  );

  revealElements.forEach((element) => {
    element.classList.add("scroll-reveal");
  });

  if (!("IntersectionObserver" in window)) {
    revealElements.forEach((element) => element.classList.add("visible"));
    return;
  }

  const revealObserver = new IntersectionObserver(
    (entries, observer) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("visible");
        observer.unobserve(entry.target);
      });
    },
    { threshold: 0.35 },
  );

  revealElements.forEach((element) => revealObserver.observe(element));
}

function initializeLandingMotion() {
  if (!document.body.classList.contains("ak-landing-page")) return;

  const elements = document.querySelectorAll(
    ".ak-value-item, .ak-section-heading, .ak-feature-card, " +
      ".ak-how-heading, .ak-step, .ak-final-card",
  );

  elements.forEach((element) => element.classList.add("ak-reveal"));

  if (!("IntersectionObserver" in window)) {
    elements.forEach((element) => element.classList.add("is-visible"));
    return;
  }

  const observer = new IntersectionObserver(
    (entries, currentObserver) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-visible");
        currentObserver.unobserve(entry.target);
      });
    },
    { threshold: 0.18, rootMargin: "0px 0px -40px" },
  );

  elements.forEach((element) => observer.observe(element));
}

initializeScrollReveal();
initializeLandingMotion();

function initializeFloatingMenus() {
  const menus = [
    {
      button: document.getElementById("nav-menu-button"),
      panel: document.getElementById("app-nav-menu"),
    },
    {
      button: document.getElementById("account-menu-button"),
      panel: document.getElementById("account-popover"),
    },
  ].filter(({ button, panel }) => button && panel);

  function closeAllMenus() {
    menus.forEach(({ button, panel }) => {
      panel.hidden = true;
      button.setAttribute("aria-expanded", "false");
    });
  }

  menus.forEach(({ button, panel }) => {
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      const shouldOpen = panel.hidden;
      closeAllMenus();

      if (shouldOpen) {
        panel.hidden = false;
        button.setAttribute("aria-expanded", "true");
      }
    });

    panel.addEventListener("click", (event) => {
      if (event.target.closest("a, [data-close-menu]")) {
        closeAllMenus();
      }
    });
  });

  document.addEventListener("click", (event) => {
    const clickedInsideMenu = menus.some(
      ({ button, panel }) =>
        button.parentElement.contains(event.target) ||
        panel.contains(event.target),
    );

    if (!clickedInsideMenu) closeAllMenus();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeAllMenus();
  });
}

document.addEventListener("DOMContentLoaded", initializeFloatingMenus);
