(function () {
  let photos = [];
  let currentIndex = 0;
  let lightboxLoadId = 0;

  const gallery = document.getElementById("photo-gallery");
  const lightbox = document.getElementById("lightbox");
  const lightboxImg = document.getElementById("lightbox-img");
  const lightboxCaption = document.getElementById("lightbox-caption");
  const lightboxLocationText = document.getElementById("lightbox-location-text");
  const lightboxLocation = document.getElementById("lightbox-location");
  const lightboxDate = document.getElementById("lightbox-date");
  const closeBtn = document.getElementById("lightbox-close");
  const prevBtn = document.getElementById("lightbox-prev");
  const nextBtn = document.getElementById("lightbox-next");

  function formatDate(dateStr) {
    if (!dateStr) return "";
    const d = new Date(dateStr + "T00:00:00");
    return d.toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  }

  /** Optional per-photo `map` in JSON overrides the Google Maps name search. */
  function mapUrlFor(photo) {
    if (photo.map) return photo.map;
    return (
      "https://www.google.com/maps/search/?api=1&query=" +
      encodeURIComponent(photo.location)
    );
  }

  /** Smaller file for the grid; optional per-photo `thumb` in JSON overrides. */
  function thumbSrcFor(photo) {
    if (photo.thumb) return photo.thumb;
    var s = photo.src;
    if (s.indexOf("photos/") === 0) {
      return "photos/thumbs/" + s.slice("photos/".length);
    }
    return s;
  }

  function renderProfile(profile) {
    document.getElementById("avatar").src = profile.avatar;
    document.getElementById("avatar").alt = profile.name;
    document.getElementById("profile-name").textContent = profile.name;
    document.getElementById("profile-tagline").textContent = profile.tagline;
    document.title = profile.name + " — Travel";
  }

  function yearFromPhoto(photo) {
    if (!photo.date) return "Unknown";
    return photo.date.slice(0, 4);
  }

  function groupPhotosByYear(photoList) {
    var groups = [];
    var byYear = new Map();
    photoList.forEach(function (photo, index) {
      var year = yearFromPhoto(photo);
      if (!byYear.has(year)) {
        var group = { year: year, items: [] };
        byYear.set(year, group);
        groups.push(group);
      }
      byYear.get(year).items.push({ photo: photo, index: index });
    });
    return groups;
  }

  function setupGridScrollReveal() {
    var items = gallery.querySelectorAll(".grid-item");
    if (!items.length) return;

    function revealAll() {
      items.forEach(function (el) {
        el.classList.add("is-revealed");
      });
    }

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      revealAll();
      return;
    }

    var io = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-revealed");
          io.unobserve(entry.target);
        });
      },
      { root: null, rootMargin: "60px 0px 60px 0px", threshold: 0.01 }
    );

    items.forEach(function (item) {
      io.observe(item);
    });
  }

  function gridItemAriaLabel(photo, index) {
    var parts = [];
    if (photo.caption) parts.push(photo.caption);
    if (photo.location) parts.push(photo.location);
    var dateLabel = formatDate(photo.date);
    if (dateLabel) parts.push(dateLabel);
    if (parts.length) return parts.join(", ");
    return "Photo " + (index + 1);
  }

  function createGridItem(photo, index) {
    const item = document.createElement("div");
    item.className = "grid-item";
    item.setAttribute("role", "button");
    item.setAttribute("tabindex", "0");
    item.setAttribute("aria-label", gridItemAriaLabel(photo, index));

    const img = document.createElement("img");
    var thumb = thumbSrcFor(photo);
    img.src = thumb;
    img.alt = photo.caption || photo.location || "";
    img.loading = "lazy";

    function markImageLoaded() {
      item.classList.add("is-loaded");
    }
    img.addEventListener("load", markImageLoaded);
    img.addEventListener("error", function () {
      if (img.dataset.fallback === "1") {
        markImageLoaded();
        return;
      }
      if (thumb !== photo.src) {
        img.dataset.fallback = "1";
        img.src = photo.src;
        return;
      }
      markImageLoaded();
    });
    if (img.complete && img.naturalWidth > 0) {
      markImageLoaded();
    }

    item.appendChild(img);

    var locationText = (photo.location || "").trim();
    var dateText = formatDate(photo.date);
    if (locationText || dateText) {
      const overlay = document.createElement("div");
      overlay.className = "grid-item-overlay";
      overlay.setAttribute("aria-hidden", "true");

      const meta = document.createElement("div");
      meta.className = "grid-item-meta";

      if (locationText) {
        const locationEl = document.createElement("span");
        locationEl.className = "grid-item-location";
        locationEl.innerHTML =
          '<svg class="grid-pin-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>' +
          "<span></span>";
        locationEl.lastElementChild.textContent = locationText;
        meta.appendChild(locationEl);
      }

      if (dateText) {
        const dateEl = document.createElement("span");
        dateEl.className = "grid-item-date";
        dateEl.textContent = dateText;
        meta.appendChild(dateEl);
      }

      overlay.appendChild(meta);
      item.appendChild(overlay);
    }

    item.addEventListener("click", function () {
      openLightbox(index);
    });
    item.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openLightbox(index);
      }
    });
    return item;
  }

  function renderGrid(photoList) {
    gallery.innerHTML = "";
    groupPhotosByYear(photoList).forEach(function (group) {
      const section = document.createElement("section");
      section.className = "year-section";
      section.setAttribute("aria-labelledby", "year-" + group.year);

      const heading = document.createElement("h2");
      heading.className = "year-heading";
      heading.id = "year-" + group.year;
      heading.textContent = group.year;
      section.appendChild(heading);

      const yearGrid = document.createElement("div");
      yearGrid.className = "photo-grid";
      group.items.forEach(function (entry) {
        yearGrid.appendChild(createGridItem(entry.photo, entry.index));
      });
      section.appendChild(yearGrid);
      gallery.appendChild(section);
    });
    setupGridScrollReveal();
  }

  /** Keeps Tab and screen readers inside the open photo viewer. */
  function setBackgroundInert(inert) {
    document.querySelectorAll("body > :not(.lightbox):not(script)").forEach(function (el) {
      el.inert = inert;
    });
  }

  /* ---- Year links ---- */

  var yearNav = document.getElementById("year-nav");
  var yearMarks = [];
  // The last years are too short to reach the top of a tall screen, so a
  // clicked year stays highlighted until the page scrolls away from it.
  var pinnedMark = null;
  var pinnedScrollY = 0;

  function renderYearNav() {
    yearMarks = Array.from(gallery.querySelectorAll(".year-heading")).map(function (heading) {
      var link = document.createElement("a");
      link.className = "year-nav-link";
      link.href = "#" + heading.id;
      link.textContent = heading.textContent;
      heading.tabIndex = -1;
      var mark = { heading: heading, link: link };
      link.addEventListener("click", function (e) {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        history.replaceState(history.state, "", link.href);
        jumpToYear(mark);
      });
      yearNav.appendChild(link);
      return mark;
    });
    yearNav.hidden = yearMarks.length < 2;
    if (yearNav.hidden) return;

    var queued = false;
    function queueUpdate() {
      if (queued) return;
      queued = true;
      requestAnimationFrame(function () {
        queued = false;
        updateCurrentYear();
      });
    }
    window.addEventListener("scroll", queueUpdate, { passive: true });
    window.addEventListener("resize", queueUpdate);
    updateCurrentYear();
  }

  function jumpToYear(mark) {
    // Instant: a smooth scroll would load every thumbnail along the way.
    mark.heading.scrollIntoView({ block: "start", behavior: "instant" });
    mark.heading.focus({ preventScroll: true });
    pinnedMark = mark;
    pinnedScrollY = window.scrollY;
    updateCurrentYear();
  }

  /** The current year is the last one whose heading is above a line just below
      the years; the line slides to the bottom as the page runs out of scroll. */
  function updateCurrentYear() {
    if (pinnedMark && Math.abs(window.scrollY - pinnedScrollY) > 2) pinnedMark = null;
    var current = pinnedMark;
    if (!current) {
      var viewport = window.innerHeight;
      var top = 90;
      var remaining = document.documentElement.scrollHeight - viewport - window.scrollY;
      var line = Math.max(top, viewport - Math.max(0, remaining));
      current = yearMarks[0];
      yearMarks.forEach(function (mark) {
        if (mark.heading.getBoundingClientRect().top <= line) current = mark;
      });
    }
    if (current.link.classList.contains("is-current")) return;

    yearMarks.forEach(function (mark) {
      mark.link.classList.toggle("is-current", mark === current);
      if (mark === current) mark.link.setAttribute("aria-current", "true");
      else mark.link.removeAttribute("aria-current");
    });
    // On a phone the years overflow, so keep the current one in the middle.
    yearNav.scrollTo({
      left: current.link.offsetLeft - (yearNav.clientWidth - current.link.offsetWidth) / 2,
      behavior: "instant",
    });
  }

  /** The headings are rendered by script, so the browser misses #year-2021. */
  function jumpToYearInUrl() {
    yearMarks.forEach(function (mark) {
      if (window.location.hash === "#" + mark.heading.id) jumpToYear(mark);
    });
  }

  /* ---- Photo links ----
     An open photo is in the URL as #photo=<filename without extension>, so it
     can be shared, and it has its own history entry, so Back closes it. */

  function photoId(photo) {
    return photo.src.replace(/^.*\//, "").replace(/\.[^.]+$/, "");
  }

  function photoHash(index) {
    return "#photo=" + encodeURIComponent(photoId(photos[index]));
  }

  /** Index of the photo named in the URL, or -1. */
  function indexFromUrl() {
    var match = /^#photo=(.+)$/.exec(window.location.hash);
    if (!match) return -1;
    var id;
    try {
      id = decodeURIComponent(match[1]);
    } catch (err) {
      return -1;
    }
    return photos.findIndex(function (photo) {
      return photoId(photo) === id;
    });
  }

  function isLightboxOpen() {
    return lightbox.classList.contains("active");
  }

  /** Makes the viewer match the URL: on load, Back/Forward and edited links. */
  function syncLightboxToUrl() {
    var index = indexFromUrl();
    if (index === -1) {
      if (isLightboxOpen()) hideLightbox();
      history.scrollRestoration = "auto";
    } else if (!isLightboxOpen()) {
      showLightbox(index);
    } else if (index !== currentIndex) {
      currentIndex = index;
      updateLightboxContent();
    }
  }

  function openLightbox(index) {
    // Otherwise closing restores the old scroll position at an unpredictable
    // moment, undoing the scroll to the photo last viewed.
    history.scrollRestoration = "manual";
    history.pushState({ openedFromGrid: true }, "", photoHash(index));
    showLightbox(index);
  }

  function showLightbox(index) {
    currentIndex = index;
    updateLightboxContent();
    lightbox.classList.add("active");
    document.body.classList.add("lightbox-open");
    setBackgroundInert(true);
    closeBtn.focus();
  }

  function closeLightbox() {
    if (!isLightboxOpen()) return;
    var openedFromGrid = history.state && history.state.openedFromGrid;
    hideLightbox();
    if (openedFromGrid) {
      history.back();
    } else {
      // Arrived on a photo link: stay on the gallery instead of leaving it.
      history.replaceState(null, "", window.location.pathname + window.location.search);
    }
  }

  function hideLightbox() {
    lightbox.classList.remove("active");
    document.body.classList.remove("lightbox-open");
    setBackgroundInert(false);
    const items = gallery.querySelectorAll(".grid-item");
    var item = items[currentIndex];
    if (!item) return;
    item.focus({ preventScroll: true });
    // Next frame, so the browser's own scroll restoration on Back runs first.
    requestAnimationFrame(function () {
      item.scrollIntoView({ block: "nearest", behavior: "instant" });
    });
  }

  function navigate(direction) {
    currentIndex =
      (currentIndex + direction + photos.length) % photos.length;
    // Replace, so Back closes the viewer rather than stepping through photos.
    history.replaceState(history.state, "", photoHash(currentIndex));
    updateLightboxContent();
  }

  function updateLightboxContent() {
    var loadId = ++lightboxLoadId;
    function stale() {
      return loadId !== lightboxLoadId;
    }

    const photo = photos[currentIndex];
    var fullSrc = photo.src;
    var thumb = thumbSrcFor(photo);

    lightboxImg.alt = photo.caption || photo.location || "";

    if (thumb !== fullSrc) {
      lightboxImg.src = thumb;
      var hi = new Image();
      hi.onload = function () {
        if (stale()) return;
        lightboxImg.src = fullSrc;
      };
      hi.onerror = function () {
        if (stale()) return;
        lightboxImg.src = fullSrc;
      };
      hi.src = fullSrc;
    } else {
      lightboxImg.src = fullSrc;
    }

    var captionText = (photo.caption || "").trim();
    lightboxCaption.textContent = captionText;
    lightboxCaption.classList.toggle("is-empty", !captionText);

    if (photo.location) {
      lightboxLocation.style.display = "inline-flex";
      lightboxLocation.href = mapUrlFor(photo);
      lightboxLocationText.textContent = photo.location;
    } else {
      lightboxLocation.style.display = "none";
    }

    lightboxDate.textContent = formatDate(photo.date);

    prevBtn.style.display = photos.length > 1 ? "block" : "none";
    nextBtn.style.display = photos.length > 1 ? "block" : "none";
  }

  closeBtn.addEventListener("click", closeLightbox);
  prevBtn.addEventListener("click", function () { navigate(-1); });
  nextBtn.addEventListener("click", function () { navigate(1); });
  addSwipe(lightbox, navigate);
  window.addEventListener("popstate", syncLightboxToUrl);

  lightbox.addEventListener("click", function (e) {
    if (e.target === lightbox) closeLightbox();
  });

  document.addEventListener("keydown", function (e) {
    if (!isLightboxOpen()) return;
    // Alt/Cmd + arrow is the browser's own Back and Forward.
    if (e.altKey || e.metaKey || e.ctrlKey) return;
    if (e.key === "Escape") closeLightbox();
    if (e.key === "ArrowLeft") navigate(-1);
    if (e.key === "ArrowRight") navigate(1);
  });

  fetch("photos.json")
    .then(function (res) { return res.json(); })
    .then(function (data) {
      var cols = Math.max(1, Math.min(4, data.gridColumns || 3));
      document.documentElement.style.setProperty("--cols", cols);
      document.documentElement.style.setProperty("--cols-cfg", cols);

      renderProfile(data.profile);
      photos = data.photos;
      renderGrid(photos);
      renderYearNav();
      jumpToYearInUrl();
      syncLightboxToUrl();
    })
    .catch(function (err) {
      console.error("Failed to load photos.json:", err);
      gallery.innerHTML =
        '<p style="color:var(--text-secondary);text-align:center;padding:40px;">Could not load photos. Make sure photos.json exists.</p>';
    });
})();
