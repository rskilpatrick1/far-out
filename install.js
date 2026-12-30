"use strict";

// The map works independently of installation, storage access, or the install prompt.
(() => {
  const el = (id) => document.getElementById(id);
  const dialog = el("app-dialog"), install = el("install"), action = el("app-action");
  const status = el("offline-state"), help = el("install-help"), retry = el("app-retry");
  const privateSite = document.documentElement.hasAttribute("data-private-site");
  const standalone = matchMedia("(display-mode: standalone)");
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const supported = isSecureContext && "serviceWorker" in navigator;
  let promptEvent, registration, installed = false;

  function instructions() {
    const inApp = standalone.matches || navigator.standalone || installed;
    install.hidden = !!inApp;
    el("app-about").hidden = false;
    el("app-title").textContent = el("app-about").textContent = inApp ? "Offline access" : "Install Far Out";
    action.hidden = !!inApp || !promptEvent;
    help.hidden = !!inApp || !!promptEvent;
    if (privateSite) {
      el("app-copy").textContent = "The installable version uses the same sky on the public Far Out website. Open it in your browser to save it for offline use.";
      el("app-link").hidden = false;
      help.hidden = true;
    } else if (apple) {
      help.textContent = "In Safari, tap Share, choose Add to Home Screen, turn on Open as Web App if shown, then tap Add. Open the new icon once while online to save the sky.";
    } else if (/Android/.test(navigator.userAgent)) {
      help.textContent = "In Chrome, tap ⋮ and choose Install and create shortcut, Add to Home screen or Install app. Tap Install if prompted.";
    } else if (/Safari/.test(navigator.userAgent) && !/Chrome|Chromium/.test(navigator.userAgent)) {
      help.textContent = "In Safari on Mac, choose File and then Add to Dock. Open it once while online.";
    } else {
      help.textContent = "In Chrome or Edge, look for the install icon in the address bar or the install option in the browser menu.";
    }
  }
  function open() {
    instructions();
    if (!dialog.open) dialog.showModal();
    if (registration?.active) checkOffline();
  }
  el("app-icon").src = "./icons/airwaves-192.png";
  install.onclick = el("app-about").onclick = open;
  el("app-close").onclick = () => dialog.close();
  instructions();
  if (privateSite) return;

  addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    promptEvent = event;
    instructions();
  });
  addEventListener("appinstalled", () => {
    installed = true;
    promptEvent = null;
    instructions();
  });
  standalone.addEventListener("change", instructions);
  action.onclick = async () => {
    const event = promptEvent;
    if (!event) return;
    promptEvent = null;
    action.hidden = true;
    try {
      await event.prompt();
      await event.userChoice;
    } catch {
      // The browser may already have shown or dismissed its own prompt.
    }
    instructions();
  };
  function failed() {
    status.textContent = "Offline setup is incomplete. Check your connection and free space, then retry.";
    retry.hidden = false;
  }
  function checkOffline(repair = false) {
    if (!registration?.active) return;
    const channel = new MessageChannel();
    const timer = setTimeout(() => {
      channel.port1.close();
      failed();
    }, 60000);
    channel.port1.onmessage = ({ data }) => {
      clearTimeout(timer);
      channel.port1.close();
      if (!data.ready) return failed();
      retry.hidden = true;
      status.textContent = registration.waiting
        ? "An update is ready. Close all Far Out windows and reopen to use it."
        : "Ready offline. The map, sounds and catalogs are saved on this device.";
    };
    registration.active.postMessage({ type: repair ? "repair" : "check" }, [channel.port2]);
  }
  async function setup() {
    retry.hidden = true;
    status.textContent = "Saving the sky for offline use (about 17 MB)…";
    try {
      registration = await navigator.serviceWorker.register("./sw.js", { scope: "./", updateViaCache: "none" });
      function watch() {
        const worker = registration.installing;
        if (!worker) return;
        worker.addEventListener("statechange", () => {
          if (worker.state === "redundant" && !registration.active) failed();
          if (worker.state === "activated" || (worker.state === "installed" && registration.active)) checkOffline();
        });
      }
      registration.onupdatefound = watch;
      watch();
      if (registration.active) checkOffline();
      else if (!registration.installing && !registration.waiting) failed();
    } catch {
      failed();
    }
  }
  retry.onclick = () => {
    if (!registration?.active) return setup();
    retry.hidden = true;
    status.textContent = "Saving missing files…";
    checkOffline(true);
  };
  if (supported) {
    setup();
    addEventListener("online", () => {
      if (!retry.hidden) retry.click();
      else registration?.update().catch(() => {});
    });
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && navigator.onLine) registration?.update().catch(() => {});
    });
  } else {
    status.textContent = "Offline storage is unavailable in this browser.";
  }
  if (location.hash === "#install") open();
})();
