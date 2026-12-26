// macOS behaviour, kept apart from main.js so it can be tested without a Mac.

// Closing the window on macOS leaves the app in the Dock, but every timer lives in that
// window: schedules and auto-posts silently stopped. Hide it instead; quitting still quits.
function hideOnClose(win, isQuitting) {
  win.on('close', (e) => {
    if (isQuitting()) return;
    e.preventDefault();
    // Hiding a full-screen window leaves a black screen behind.
    if (win.isFullScreen()) { win.once('leave-full-screen', () => win.hide()); win.setFullScreen(false); } else win.hide();
  });
}

// Stops idle sleep and App Nap while auto-post is on. The display may still turn off.
function createKeepAwake(blocker) {
  let id = null;
  return (on) => {
    if (on && id === null) id = blocker.start('prevent-app-suspension');
    else if (!on && id !== null) { blocker.stop(id); id = null; }
    return id !== null;
  };
}

// Some releases are Windows only. Offer one only if it has the file this computer needs.
function hasAsset(release, name) {
  return ((release && release.assets) || []).some((a) => a.name === name && (!a.state || a.state === 'uploaded'));
}

module.exports = { hideOnClose, createKeepAwake, hasAsset };
