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
const themeChoices = isAppPage
  ? document.querySelectorAll("[data-theme-choice]")
  : [];
const supportedThemes = new Set(["light", "dark"]);
const storedThemePreference = localStorage.getItem("aralkap-theme");
const themePreference = supportedThemes.has(storedThemePreference)
  ? storedThemePreference
  : "light";
if (storedThemePreference === "system") {
  localStorage.setItem("aralkap-theme", themePreference);
}
let themeChangedOnThisPage = false;
let currentAppUser = null;
let pendingThemePreference = null;
let persistAccountTheme = null;

function applyTheme(preference) {
  if (!isAppPage) return;
  document.body.setAttribute("data-theme", preference);
  document.body.setAttribute("data-theme-preference", preference);
}

function updateThemeChoices(preference) {
  themeChoices.forEach((choice) => {
    choice.checked = choice.value === preference;
  });
}

if (isAppPage) {
  applyTheme(themePreference);
}

themeChoices.forEach((choice) => {
  choice.checked = choice.value === themePreference;
  choice.addEventListener("change", () => {
    if (!choice.checked || !supportedThemes.has(choice.value)) return;

    themeChangedOnThisPage = true;
    localStorage.setItem("aralkap-theme", choice.value);
    applyTheme(choice.value);
    if (persistAccountTheme) {
      persistAccountTheme(choice.value);
    } else {
      pendingThemePreference = choice.value;
    }
  });
});

window.addEventListener("storage", (event) => {
  if (event.key !== "aralkap-theme" || !supportedThemes.has(event.newValue)) {
    return;
  }
  applyTheme(event.newValue);
  updateThemeChoices(event.newValue);
});

const userAvatarImages = document.querySelectorAll("[data-user-avatar]");
const sharedScriptUrl = document.currentScript?.src;
if ((isAppPage || userAvatarImages.length) && sharedScriptUrl) {
  Promise.all([
    import(new URL("./firebase-config.js", sharedScriptUrl).href),
    import("https://www.gstatic.com/firebasejs/11.0.0/firebase-auth.js"),
    import("https://www.gstatic.com/firebasejs/11.0.0/firebase-firestore.js"),
    import(new URL("./modules/profile/profile-avatars.js", sharedScriptUrl).href),
  ])
    .then((modules) => {
      const [
        { auth, db },
        { onAuthStateChanged },
        { doc, getDoc, setDoc },
        { getProfileAvatarUrl },
      ] = modules;
      let themeWriteQueue = Promise.resolve();
      persistAccountTheme = (preference) => {
        if (!currentAppUser) {
          pendingThemePreference = preference;
          return;
        }
        const user = currentAppUser;
        const savePreference = async () => {
          if (localStorage.getItem("aralkap-theme") !== preference) return;
          try {
            await setDoc(
              doc(db, "users", user.uid),
              { appearance: { theme: preference } },
              { merge: true },
            );
          } catch (error) {
            console.error("Unable to save the account theme preference:", error);
            window.showAppNotification?.(
              "Theme preference not saved",
              "Your theme was applied on this device but could not be saved to your account.",
              "error",
            );
          }
        };
        themeWriteQueue = themeWriteQueue.then(savePreference, savePreference);
      };

      onAuthStateChanged(auth, async (user) => {
        if (!user) return;

        currentAppUser = user;
        let accountData = {};
        let accountDataLoaded = false;
        try {
          const profileSnapshot = await getDoc(doc(db, "users", user.uid));
          accountData = profileSnapshot.exists() ? profileSnapshot.data() : {};
          accountDataLoaded = true;
        } catch (error) {
          console.error("Unable to load account preferences:", error);
          if (isAppPage) {
            window.showAppNotification?.(
              "Account preferences unavailable",
              "Your saved theme could not be loaded. The device preference is still active.",
              "error",
            );
          }
          if (!isAppPage && userAvatarImages.length) {
            window.showAppNotification?.(
              "Profile photo unavailable",
              "Your account photo could not be loaded.",
              "error",
            );
          }
        }

        if (isAppPage) {
          const accountTheme = accountData.appearance?.theme;
          if (pendingThemePreference) {
            const preference = pendingThemePreference;
            pendingThemePreference = null;
            persistAccountTheme(preference);
          } else if (!themeChangedOnThisPage && supportedThemes.has(accountTheme)) {
            localStorage.setItem("aralkap-theme", accountTheme);
            applyTheme(accountTheme);
            updateThemeChoices(accountTheme);
          } else if (
            accountDataLoaded &&
            !themeChangedOnThisPage &&
            accountTheme === "system"
          ) {
            persistAccountTheme(themePreference);
          } else if (
            accountDataLoaded &&
            !themeChangedOnThisPage &&
            !supportedThemes.has(accountTheme) &&
            supportedThemes.has(storedThemePreference)
          ) {
            persistAccountTheme(storedThemePreference);
          }
        }

                const avatarURL = getProfileAvatarUrl(accountData.avatarId) || user.photoURL;
        userAvatarImages.forEach((image) => {
          const fallbackSrc = image.dataset.fallbackAvatar || image.getAttribute("src");
          image.onerror = () => {
            image.onerror = null;
            if (fallbackSrc) image.src = fallbackSrc;
          };
          if (avatarURL) {
            image.src = avatarURL;
          } else if (fallbackSrc) {
            image.src = fallbackSrc;
          }
        });
      });
    })
    .catch((error) => {
      console.error("Unable to initialize account preferences:", error);
      if (isAppPage) {
        window.showAppNotification?.(
          "Account preferences unavailable",
          "Your account theme could not be synchronized. The device preference is still active.",
          "error",
        );
      }
      if (!isAppPage && userAvatarImages.length) {
        window.showAppNotification?.(
          "Profile photo unavailable",
          "Your account photo could not be loaded.",
          "error",
        );
      }
    });
}

const sidebarToggle = document.getElementById("sidebar-toggle");

const studentSidebar = document.getElementById("app-sidebar");
const currentStudentPath = normalizeNavigationPath(window.location.pathname);
studentSidebar?.querySelectorAll(".sidebar-nav a, .sidebar-footer a").forEach((link) => {
  const linkPath = normalizeNavigationPath(new URL(link.href, window.location.href).pathname);
  const isCurrentPage = linkPath === currentStudentPath;
  link.classList.toggle("active", isCurrentPage);
  if (isCurrentPage) {
    link.setAttribute("aria-current", "page");
  } else {
    link.removeAttribute("aria-current");
  }
});

function normalizeNavigationPath(pathname) {
  const normalized = pathname.replace(/\/+$/, "").toLowerCase();
  return normalized || "/";
}

if (sidebarToggle) {
  const mobileView = window.matchMedia("(max-width: 700px)");
  const sidebar = document.getElementById("app-sidebar");
  const sidebarButtons = document.querySelectorAll(
    ".sidebar-collapse-button, .dashboard-mobile-menu",
  );
  const mobileMenuButton = document.querySelector(".dashboard-mobile-menu");
  let lockedPageScrollY = 0;
  let savedBodyScrollStyles = null;
  let savedRootScrollStyles = null;
  let ignoreBrandClickUntil = 0;

  function setMobileScrollLock(locked) {
    if (locked && mobileView.matches && !savedBodyScrollStyles) {
      lockedPageScrollY = window.scrollY;
      savedBodyScrollStyles = {
        position: document.body.style.position,
        top: document.body.style.top,
        left: document.body.style.left,
        right: document.body.style.right,
        width: document.body.style.width,
        overflow: document.body.style.overflow,
      };
      savedRootScrollStyles = {
        overflow: document.documentElement.style.overflow,
        overscrollBehavior: document.documentElement.style.overscrollBehavior,
      };
      document.documentElement.style.overflow = "hidden";
      document.documentElement.style.overscrollBehavior = "none";
      document.body.style.position = "fixed";
      document.body.style.top = `-${lockedPageScrollY}px`;
      document.body.style.left = "0";
      document.body.style.right = "0";
      document.body.style.width = "100%";
      document.body.style.overflow = "hidden";
    } else if (!locked && savedBodyScrollStyles) {
      Object.assign(document.body.style, savedBodyScrollStyles);
      Object.assign(document.documentElement.style, savedRootScrollStyles);
      savedBodyScrollStyles = null;
      savedRootScrollStyles = null;
      window.scrollTo(0, lockedPageScrollY);
    }
  }

  function updateSidebarButtons() {
    sidebarButtons.forEach((button) => {
      button.setAttribute("aria-expanded", String(sidebarToggle.checked));
      button.setAttribute(
        "aria-label",
        mobileView.matches
          ? (sidebarToggle.checked ? "Close navigation" : "Open navigation")
          : (sidebarToggle.checked ? "Expand sidebar" : "Collapse sidebar"),
      );
    });
  }

  function syncSidebar() {
    sidebarToggle.checked = mobileView.matches
      ? false
      : localStorage.getItem("sidebarCollapsed") === "true";
    setMobileScrollLock(false);
    document.documentElement.classList.add("sidebar-ready");
    updateSidebarButtons();
  }

  syncSidebar();

  sidebarToggle.addEventListener("change", () => {
    setMobileScrollLock(sidebarToggle.checked);
    if (!mobileView.matches) {
      localStorage.setItem("sidebarCollapsed", String(sidebarToggle.checked));
    } else if (!sidebarToggle.checked) {
      mobileMenuButton?.focus();
    }
    updateSidebarButtons();
  });

  mobileView.addEventListener("change", syncSidebar);

  sidebarButtons.forEach((button) => {
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const isOpening = !sidebarToggle.checked;
      if (isOpening && mobileView.matches) {
        ignoreBrandClickUntil = Date.now() + 350;
      }
      sidebarToggle.checked = isOpening;
      sidebarToggle.dispatchEvent(new Event("change", { bubbles: true }));

      if (mobileView.matches) {
        if (isOpening) {
          sidebar?.querySelector(".sidebar-nav a")?.focus();
        } else {
          mobileMenuButton?.focus();
        }
      }
    });
  });

  sidebar?.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", (event) => {
      if (
        mobileView.matches &&
        Date.now() < ignoreBrandClickUntil &&
        link.matches(".dashboard-brand, .brand a")
      ) {
        event.preventDefault();
        return;
      }
      if (mobileView.matches && sidebarToggle.checked) {
        sidebarToggle.checked = false;
        sidebarToggle.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && mobileView.matches && sidebarToggle.checked) {
      sidebarToggle.checked = false;
      sidebarToggle.dispatchEvent(new Event("change", { bubbles: true }));
      mobileMenuButton?.focus();
    }
  });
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

document.addEventListener('DOMContentLoaded', () => {
  const hero = document.querySelector('.landing-hero');
  if (!hero) return;

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const heroContent = document.querySelector('.landing-hero-content');
  if (heroContent) {
    const heroAnim = heroContent.animate(
      [
        { opacity: 0, transform: 'translateY(24px)' },
        { opacity: 1, transform: 'translateY(0)' }
      ],
      {
        duration: 900,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        fill: 'both'
      }
    );
    heroAnim.onfinish = () => heroAnim.cancel();
  }

  document.querySelectorAll('.hero-float-widget').forEach((widget, i) => {
    const baseTransform = getComputedStyle(widget).transform;
    const startTransform =
      baseTransform && baseTransform !== 'none'
        ? `${baseTransform} translateY(20px)`
        : 'translateY(20px)';

    const anim = widget.animate(
      [
        { opacity: 0, transform: startTransform },
        { opacity: 1, transform: baseTransform === 'none' ? 'translateY(0)' : baseTransform }
      ],
      {
        duration: 950,
        delay: 150 + i * 90,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        fill: 'both'
      }
    );

    anim.onfinish = () => anim.cancel();
  });

  const scrollTargets = Array.from(
    document.querySelectorAll(
      '.solutions-header, .pillar-card, .dashboard-showcase-wrapper, .bento-header, .bento-card, .landing-cta'
    )
  );

  const revealElement = (el) => {
    if (el.dataset.revealed === 'true') return;
    el.dataset.revealed = 'true';

    const anim = el.animate(
      [
        { opacity: 0, transform: 'translateY(28px) scale(0.98)' },
        { opacity: 1, transform: 'translateY(0) scale(1)' }
      ],
      {
        duration: 750,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        fill: 'forwards'
      }
    );

    anim.onfinish = () => {
      el.style.opacity = '';
      el.style.animation = '';
      anim.cancel();
    };
  };

  scrollTargets.forEach((el) => {
    el.style.animation = 'none';
    el.style.opacity = '0';
  });

  if (!('IntersectionObserver' in window)) {
    scrollTargets.forEach(revealElement);
    return;
  }

  const observer = new IntersectionObserver(
    (entries, obs) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        revealElement(entry.target);
        obs.unobserve(entry.target);
      });
    },
    {
      threshold: 0.08
    }
  );

  scrollTargets.forEach((el) => observer.observe(el));
});

window.askConfirmation = function ({
    title = "Are you sure?",
    message = "This action cannot be undone.",
    confirmText = "Confirm",
    cancelText = "Cancel",
    variant = "danger"
} = {}) {
    return new Promise((resolve) => {
        let modal = document.getElementById("ak-confirm-modal");
        if (!modal) {
            modal = document.createElement("div");
            modal.id = "ak-confirm-modal";
            modal.className = "ak-confirm-modal";
            modal.hidden = true;
            modal.innerHTML = `
                <div class="ak-confirm-card" role="dialog" aria-modal="true" aria-labelledby="ak-confirm-title">
                    <h3 id="ak-confirm-title"></h3>
                    <p id="ak-confirm-message"></p>
                    <div class="ak-confirm-actions">
                        <button type="button" class="ak-confirm-cancel"></button>
                        <button type="button" class="ak-confirm-accept"></button>
                    </div>
                </div>
            `;
            document.body.appendChild(modal);
        }

        const titleEl = modal.querySelector("#ak-confirm-title");
        const messageEl = modal.querySelector("#ak-confirm-message");
        const cancelBtn = modal.querySelector(".ak-confirm-cancel");
        const acceptBtn = modal.querySelector(".ak-confirm-accept");

        titleEl.textContent = title;
        messageEl.textContent = message;
        cancelBtn.textContent = cancelText;
        acceptBtn.textContent = confirmText;
        acceptBtn.classList.toggle("is-primary", variant === "primary");

        modal.hidden = false;
        acceptBtn.focus();

        const cleanup = (result) => {
            modal.hidden = true;
            cancelBtn.removeEventListener("click", onCancel);
            acceptBtn.removeEventListener("click", onAccept);
            document.removeEventListener("keydown", onKeydown);
            resolve(result);
        };

        const onCancel = () => cleanup(false);
        const onAccept = () => cleanup(true);
        const onKeydown = (e) => {
            if (e.key === "Escape") cleanup(false);
        };

        cancelBtn.addEventListener("click", onCancel);
        acceptBtn.addEventListener("click", onAccept);
        document.addEventListener("keydown", onKeydown);
    });
};

document.addEventListener("click", async (event) => {
    const logoutBtn = event.target.closest("[data-account-signout], .logout-button, #settings-signout");
    if (!logoutBtn || logoutBtn.dataset.confirmedSignout === "true") return;

    event.preventDefault();
    event.stopImmediatePropagation();

  
    const confirmed = await window.askConfirmation({
        title: "Log out of AralKap?",
        message: "You will be signed out of your student space on this device.",
        confirmText: "Log out",
        cancelText: "Stay signed in",
        variant: "danger"
    });

    if (confirmed) {
        logoutBtn.dataset.confirmedSignout = "true";
        logoutBtn.click();
        delete logoutBtn.dataset.confirmedSignout;
    }
}, true);

if (document.body.classList.contains("app-page") && sharedScriptUrl) {
    const loginUrl = new URL("./login.html", sharedScriptUrl).href;
    const verifyUrl = new URL("./signup.html?signup=verify", sharedScriptUrl).href;

    Promise.all([
        import(new URL("./firebase-config.js", sharedScriptUrl).href),
        import("https://www.gstatic.com/firebasejs/11.0.0/firebase-auth.js"),
        import(new URL("./modules/student/student-information.js", sharedScriptUrl).href)
    ])
        .then(async ([{ auth }, { onAuthStateChanged, reload }, { hasCompleteStudentInformation }]) => {
            if (typeof auth.authStateReady === "function") {
                await auth.authStateReady();
            }

            onAuthStateChanged(auth, async (user) => {
                if (!user) {
                    window.location.replace(loginUrl);
                    return;
                }

                try {
                    if (!user.emailVerified) {
                        await reload(user);
                    }
                    const complete = await hasCompleteStudentInformation(user);
                    if (!user.emailVerified || !complete) {
                        window.location.replace(verifyUrl);
                        return;
                    }
                    document.body.classList.add("auth-ready");
                } catch (error) {
                    console.error("Auth check error:", error);
                    if (auth.currentUser) {
                        document.body.classList.add("auth-ready");
                    } else {
                        window.location.replace(loginUrl);
                    }
                }
            });
        })
        .catch((error) => {
            console.error("Route guard initialization error:", error);
            document.body.classList.add("auth-ready");
        });
}
