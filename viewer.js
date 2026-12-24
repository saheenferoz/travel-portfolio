/* Full-screen photo viewer and small photo helpers for the map and gallery. */
(function () {
  "use strict";

  const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  const fileName = (photo) => photo.src.replace(/^.*\//, "");

  /** 900px copy; an optional per-photo `thumb` in photos.json overrides it. */
  function thumbFor(photo) {
    if (photo.thumb) return photo.thumb;
    return photo.src.startsWith("photos/") ? "photos/thumbs/" + fileName(photo) : photo.src;
  }

  /** An optional per-photo `map` in photos.json overrides the name search. */
  function mapUrlFor(photo) {
    return photo.map ||
      "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(photo.location);
  }

  function formatDate(date) {
    if (!date) return "";
    return new Date(date + "T00:00:00").toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  }

  function renderOwner(profile) {
    const avatar = document.getElementById("avatar");
    avatar.src = profile.avatar;
    avatar.alt = profile.name;
    document.getElementById("profile-name").textContent = profile.name;
    const tagline = document.getElementById("profile-tagline");
    if (tagline) tagline.textContent = profile.tagline;
  }

  /** onStep(direction) and onClose() decide what happens; call show() and hide(). */
  function createViewer({ onStep, onClose }) {
    let root = null;
    let loadId = 0;

    function build() {
      root = document.createElement("div");
      root.className = "viewer";
      root.setAttribute("role", "dialog");
      root.setAttribute("aria-modal", "true");
      root.setAttribute("aria-label", "Photo viewer");
      root.innerHTML =
        '<img alt="" draggable="false">' +
        '<p class="viewer-text"><b class="viewer-caption"></b>' +
        '<a class="viewer-place" target="_blank" rel="noopener" title="Open in Google Maps"></a>' +
        '<span class="viewer-date"></span></p>' +
        '<button type="button" class="viewer-close" aria-label="Close photo">×</button>' +
        '<button type="button" class="viewer-prev" aria-label="Previous photo">‹</button>' +
        '<button type="button" class="viewer-next" aria-label="Next photo">›</button>';
      root.addEventListener("click", (e) => {
        if (e.target === root || e.target.closest(".viewer-close")) onClose();
        else if (e.target.closest(".viewer-prev")) onStep(-1);
        else if (e.target.closest(".viewer-next")) onStep(1);
      });
      addSwipe(root, (direction) => {
        if (!root.querySelector(".viewer-next").hidden) onStep(direction);
      });
      // Keeps Tab and screen readers inside the viewer.
      document.querySelectorAll("body > :not(script)").forEach((el) => { el.inert = true; });
      document.body.append(root);
      document.body.classList.add("viewing");
      root.querySelector(".viewer-close").focus();
    }

    /** ratio (width / height) is optional; count adds "(2 of 5)" to the date. */
    function show(photo, { ratio, index = 0, total = 1, count = false } = {}) {
      if (!root) build();
      const thisLoad = ++loadId;
      const img = root.querySelector("img");
      const thumb = thumbFor(photo);

      img.style.setProperty("--ratio", ratio || 1.5);
      img.alt = photo.caption || photo.location || "";
      img.onload = () => {
        if (img.naturalHeight) img.style.setProperty("--ratio", img.naturalWidth / img.naturalHeight);
      };
      img.src = thumb;
      if (thumb !== photo.src) {
        const full = new Image();
        full.onload = full.onerror = () => {
          if (thisLoad === loadId) img.src = photo.src;
        };
        full.src = photo.src;
      }

      const caption = root.querySelector(".viewer-caption");
      caption.textContent = (photo.caption || "").trim();
      caption.hidden = !caption.textContent;
      const place = root.querySelector(".viewer-place");
      place.textContent = photo.location || "";
      place.hidden = !photo.location;
      place.href = mapUrlFor(photo);
      root.querySelector(".viewer-date").textContent =
        formatDate(photo.date) + (count && total > 1 ? ` (${index + 1} of ${total})` : "");
      root.querySelector(".viewer-prev").hidden = root.querySelector(".viewer-next").hidden = total < 2;
    }

    function hide() {
      if (!root) return;
      const closing = root;
      root = null;
      loadId++;
      document.querySelectorAll("body > :not(script)").forEach((el) => { el.inert = false; });
      document.body.classList.remove("viewing");
      closing.inert = true;
      if (reducedMotion()) return closing.remove();
      closing.style.pointerEvents = "none";
      closing.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, easing: "ease", fill: "forwards" })
        .onfinish = () => closing.remove();
    }

    document.addEventListener("keydown", (e) => {
      // Alt/Cmd + arrow is the browser's own Back and Forward.
      if (!root || e.altKey || e.metaKey || e.ctrlKey) return;
      if (e.key === "Escape") {
        // One press closes only the photo, not what is open beneath it.
        e.stopImmediatePropagation();
        onClose();
      } else if ((e.key === "ArrowLeft" || e.key === "ArrowRight") &&
        !root.querySelector(".viewer-next").hidden) {
        onStep(e.key === "ArrowLeft" ? -1 : 1);
      }
    });

    return { show, hide, isOpen: () => !!root };
  }

  window.Photos = {
    createViewer, fileName, formatDate, mapUrlFor, reducedMotion, renderOwner, thumbFor,
  };
})();
