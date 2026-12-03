/**
 * Accessible header navigation:
 * - Mobile drawer (#mobile-menu-btn, #mobile-drawer) toggling BOTH .is-open and hidden
 * - Desktop dropdown menus ([data-dropdown-toggle]) with aria-expanded & hidden
 * - Escape key & outside-click dismissal with focus restoration
 */
export function initNav() {
  const mobileBtn = document.getElementById("mobile-menu-btn");
  const mobileDrawer = document.getElementById("mobile-drawer");
  const dropdownToggles = Array.from(document.querySelectorAll("[data-dropdown-toggle]"));

  const dropdowns = dropdownToggles
    .map((btn) => {
      const menuId = btn.getAttribute("aria-controls");
      const menu = menuId
        ? document.getElementById(menuId)
        : btn.closest(".nav-dropdown")?.querySelector(".nav-dropdown-menu");
      const wrapper = btn.closest(".nav-dropdown") || btn.parentElement;
      if (!menu) return null;
      return { btn, menu, wrapper };
    })
    .filter(Boolean);

  function setDrawerOpen(open, restoreFocus = false) {
    if (!mobileBtn || !mobileDrawer) return;
    mobileDrawer.classList.toggle("is-open", open);
    mobileDrawer.hidden = !open;
    mobileBtn.setAttribute("aria-expanded", String(open));
    mobileBtn.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    if (!open && restoreFocus) {
      mobileBtn.focus();
    }
  }

  function setDropdownOpen(item, open, restoreFocus = false) {
    if (!item) return;
    item.menu.hidden = !open;
    item.btn.setAttribute("aria-expanded", String(open));
    if (!open && restoreFocus) {
      item.btn.focus();
    }
  }

  function closeAllDropdowns(exceptItem = null, restoreFocus = false) {
    for (const item of dropdowns) {
      if (item === exceptItem) continue;
      const wasOpen = item.btn.getAttribute("aria-expanded") === "true" || !item.menu.hidden;
      if (wasOpen) {
        const focusInside =
          restoreFocus &&
          document.activeElement &&
          (item.menu.contains(document.activeElement) || item.btn === document.activeElement);
        setDropdownOpen(item, false, Boolean(focusInside));
      } else {
        item.menu.hidden = true;
        item.btn.setAttribute("aria-expanded", "false");
      }
    }
  }

  // Initialize mobile drawer state cleanly
  if (mobileBtn && mobileDrawer) {
    const initiallyOpen = mobileDrawer.classList.contains("is-open");
    setDrawerOpen(initiallyOpen, false);

    mobileBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      const isOpen = mobileDrawer.classList.contains("is-open");
      if (!isOpen) closeAllDropdowns();
      setDrawerOpen(!isOpen, false);
    });

    mobileDrawer.addEventListener("click", (event) => {
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      if (link) {
        setDrawerOpen(false, false);
      }
    });

    const desktopMedia =
      typeof window.matchMedia === "function" ? window.matchMedia("(min-width: 961px)") : null;
    const handleDesktopBreakpoint = () => {
      const isDesktop = desktopMedia ? desktopMedia.matches : window.innerWidth >= 961;
      if (isDesktop && (mobileDrawer.classList.contains("is-open") || !mobileDrawer.hidden)) {
        setDrawerOpen(false, false);
      }
    };
    if (desktopMedia) {
      if (typeof desktopMedia.addEventListener === "function") {
        desktopMedia.addEventListener("change", handleDesktopBreakpoint);
      } else if (typeof desktopMedia.addListener === "function") {
        desktopMedia.addListener(handleDesktopBreakpoint);
      }
    }
    window.addEventListener("resize", handleDesktopBreakpoint, { passive: true });
    handleDesktopBreakpoint();
  }

  // Wire desktop dropdowns
  for (const item of dropdowns) {
    item.menu.hidden = true;
    item.btn.setAttribute("aria-expanded", "false");

    item.btn.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const isOpen = item.btn.getAttribute("aria-expanded") === "true" && !item.menu.hidden;
      closeAllDropdowns(isOpen ? null : item, false);
      setDropdownOpen(item, !isOpen, false);
    });

    item.btn.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        closeAllDropdowns(item, false);
        setDropdownOpen(item, true, false);
        const firstLink = item.menu.querySelector("a, button");
        if (firstLink instanceof HTMLElement) firstLink.focus();
      }
    });

    item.menu.addEventListener("click", (event) => {
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      if (link) {
        setDropdownOpen(item, false, false);
      }
    });

    if (item.wrapper) {
      item.wrapper.addEventListener("focusout", (event) => {
        if (item.btn.getAttribute("aria-expanded") !== "true" && item.menu.hidden) return;
        const nextFocused = event.relatedTarget instanceof Node ? event.relatedTarget : null;
        if (!nextFocused || !item.wrapper.contains(nextFocused)) {
          setDropdownOpen(item, false, false);
        }
      });
    }
  }

  // Close open dropdowns / mobile drawer on outside click
  document.addEventListener("click", (event) => {
    const target = event.target instanceof Node ? event.target : null;
    if (!target) return;

    for (const item of dropdowns) {
      if (item.btn.getAttribute("aria-expanded") === "true") {
        const inside = item.wrapper && item.wrapper.contains(target);
        if (!inside) {
          setDropdownOpen(item, false, false);
        }
      }
    }

    if (mobileBtn && mobileDrawer && mobileDrawer.classList.contains("is-open")) {
      const insideDrawer = mobileDrawer.contains(target) || mobileBtn.contains(target);
      if (!insideDrawer) {
        setDrawerOpen(false, false);
      }
    }
  });

  // Close on Escape with focus restoration
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;

    let closedDropdown = false;
    for (const item of dropdowns) {
      if (item.btn.getAttribute("aria-expanded") === "true" || !item.menu.hidden) {
        const focusInside =
          document.activeElement &&
          (item.menu.contains(document.activeElement) || item.btn === document.activeElement);
        setDropdownOpen(item, false, Boolean(focusInside));
        closedDropdown = true;
      }
    }

    if (!closedDropdown && mobileBtn && mobileDrawer && mobileDrawer.classList.contains("is-open")) {
      const focusInside =
        document.activeElement &&
        (mobileDrawer.contains(document.activeElement) || mobileBtn === document.activeElement);
      setDrawerOpen(false, Boolean(focusInside) && mobileBtn.offsetParent !== null);
    }
  });
}
