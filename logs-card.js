/* What the map and logs pages share about log entries: how they are grouped,
   named and written out. Exposes window.LogCard. */
(function () {
  "use strict";

  // [type, heading, heading when there is only one], in the order shown
  const TYPES = [
    ["sight", "Sights", "Sight"],
    ["trail", "Trails", "Trail"],
    ["activity", "Activities", "Activity"],
    ["event", "Events", "Event"],
    ["food", "Food", "Food"],
    ["drive", "Drives", "Drive"],
    ["wildlife", "Wildlife", "Wildlife"],
    ["stay", "Stays", "Stay"],
    ["note", "Notes", "Note"],
  ];

  const slugify = (text) => String(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  const hasDetails = (entry) => (entry.notes || []).length > 0 || (entry.items || []).length > 0;

  function photosByLocation(photos) {
    const byName = new Map();
    photos.forEach((photo) => {
      const name = (photo.location || "").trim();
      if (!name) return;
      if (!byName.has(name)) byName.set(name, []);
      byName.get(name).push(photo);
    });
    return byName;
  }

  /** One group per geocoded location; each becomes a place on the map. */
  function groupByLocation(entries) {
    const byLocation = new Map();
    entries.forEach((entry) => {
      if (!entry.location) return;
      if (!byLocation.has(entry.location)) {
        byLocation.set(entry.location, {
          location: entry.location,
          region: entry.region,
          country: entry.country,
          area: entry.area,
          entries: [],
        });
      }
      const group = byLocation.get(entry.location);
      group.entries.push(entry);
      if (group.area !== entry.area) group.area = "";
    });
    return byLocation;
  }

  /** Prefer the area name; otherwise trim the region or country suffix off the
      location key, so "Cascade Falls, Minnesota" titles as "Cascade Falls". */
  function groupTitle(group) {
    if (group.area) return group.area;
    let title = group.location || group.region;
    [group.region, group.country].forEach((suffix) => {
      if (suffix && title !== suffix && title.endsWith(", " + suffix)) {
        title = title.slice(0, -(suffix.length + 2));
      }
    });
    return title;
  }

  function groupSubtitle(group) {
    const parts = [group.region];
    if (group.country && group.country !== group.region) parts.push(group.country);
    return parts.filter(Boolean).join(", ");
  }

  /** One entry as an <li>. hideName leaves out a name the heading above already
      gives; place is an optional town to show under the name. */
  function renderEntry(entry, { hideName = false, place = "" } = {}) {
    const li = document.createElement("li");
    const add = (tag, className, text, parent) => {
      const n = document.createElement(tag);
      if (className) n.className = className;
      n.textContent = text;
      parent.append(n);
      return n;
    };
    const verdict = (text, parent) => {
      if (text) add("span", "verdict is-" + slugify(text), text, parent);
    };
    if (!hideName) li.append(entry.name);
    verdict(entry.verdict, li);
    if (place) add("p", "", place, li);
    (entry.notes || []).forEach((note) => add("p", "", note, li));
    (entry.items || []).forEach((item) => {
      verdict(item.verdict, add("p", "", [item.name].concat(item.notes || []).join(". "), li));
    });
    return li;
  }

  window.LogCard = {
    TYPES, groupByLocation, groupSubtitle, groupTitle, hasDetails, photosByLocation, renderEntry, slugify,
  };
})();
