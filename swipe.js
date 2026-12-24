/** Horizontal swipe for the photo viewer; used by the gallery, map and logs. */
function addSwipe(element, onSwipe) {
  var MIN_DISTANCE = 50;
  var start = null;

  function isPageZoomed() {
    return !!window.visualViewport && window.visualViewport.scale > 1.01;
  }

  element.addEventListener("touchstart", function (e) {
    // A second finger is a pinch, and a zoomed-in photo is being panned.
    if (e.touches.length !== 1 || isPageZoomed()) {
      start = null;
      return;
    }
    start = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }, { passive: true });

  element.addEventListener("touchend", function (e) {
    if (!start) return;
    var dx = e.changedTouches[0].clientX - start.x;
    var dy = e.changedTouches[0].clientY - start.y;
    start = null;
    if (Math.abs(dx) < MIN_DISTANCE || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    onSwipe(dx < 0 ? 1 : -1);
  }, { passive: true });

  element.addEventListener("touchcancel", function () {
    start = null;
  }, { passive: true });
}
