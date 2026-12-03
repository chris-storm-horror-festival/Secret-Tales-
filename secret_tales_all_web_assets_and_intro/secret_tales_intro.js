// Secret Tales intro sequence
// Include this script after the matching HTML elements exist.
// Timings: white screen 2.5s, loading image 3.5s, transitions 1.2s.
// Set MUSIC_SOURCE to your soundtrack path to preload it during the intro.
(() => {
  const WHITE_HOLD_MS = 2500;
  const LOAD_HOLD_MS = 3500;
  const FADE_MS = 1200;
  const MUSIC_SOURCE = ""; // e.g. "audio/menu-theme.mp3"

  const intro = document.querySelector("#secret-tales-intro");
  const white = document.querySelector("#white-screen");
  const loadingImage = document.querySelector("#loadscreen");
  const menu = document.querySelector("#secret-tales-menu");
  const music = document.querySelector("#secret-tales-music");

  if (!intro || !white || !loadingImage || !menu) {
    console.error("Secret Tales intro: required HTML elements were not found.");
    return;
  }

  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const preloadImage = img => new Promise(resolve => {
    if (img.complete && img.naturalWidth) return resolve();
    img.addEventListener("load", resolve, { once: true });
    img.addEventListener("error", resolve, { once: true });
  });

  async function runIntro() {
    if (music && MUSIC_SOURCE) {
      music.src = MUSIC_SOURCE;
      music.preload = "auto";
      music.load();
    }

    await preloadImage(loadingImage);
    await wait(WHITE_HOLD_MS);
    white.style.opacity = "0";
    loadingImage.classList.add("visible");

    await wait(LOAD_HOLD_MS);
    intro.style.transition = `opacity ${FADE_MS}ms ease-in-out`;
    intro.style.opacity = "0";
    await wait(FADE_MS);

    intro.hidden = true;
    menu.hidden = false;
    requestAnimationFrame(() => menu.classList.add("visible"));
    window.dispatchEvent(new CustomEvent("secretTales:menuReady"));

    if (music && MUSIC_SOURCE) {
      music.play().catch(() => {
        const resume = () => music.play().catch(() => {});
        window.addEventListener("pointerdown", resume, { once: true });
        window.addEventListener("keydown", resume, { once: true });
      });
    }
  }

  runIntro();
})();
