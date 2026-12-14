const counterId = 114850578;
const consentKey = "onetap.analytics-choice";
const disableKey = "disableYaCounter" + counterId;
const settingsButton = document.querySelector("[data-cookie-settings]");

document.body.insertAdjacentHTML("beforeend", `
  <section class="cookie-notice" id="cookie-notice" aria-labelledby="cookie-title" hidden>
    <h2 id="cookie-title">Аналитические cookie</h2>
    <p>С вашего согласия Яндекс Метрика использует cookie. Данные о посещении могут передаваться в Россию. <a href="./privacy.html#privacy-cookies">Подробнее об аналитике</a></p>
    <div class="cookie-actions">
      <button type="button" class="button" data-analytics-choice="allow">Разрешить аналитику</button>
      <button type="button" class="button" data-analytics-choice="deny">Отклонить</button>
    </div>
  </section>
`);

const notice = document.querySelector("#cookie-notice");
const allowButton = notice.querySelector('[data-analytics-choice="allow"]');
let choice = readChoice();
let tag;
let tagReady = false;
let counterActive = false;
let openedFromSettings = false;

function readChoice() {
  try {
    return localStorage.getItem(consentKey);
  } catch {
    return null;
  }
}

function showNotice(visible) {
  notice.hidden = !visible;
  settingsButton.setAttribute("aria-expanded", String(visible));
}

function startCounter() {
  if (choice !== "allow" || counterActive) return;
  counterActive = true;
  window.ym(counterId, "init", {
    ssr: true,
    webvisor: false,
    disableYtm: true,
    clickmap: true,
    trackLinks: true,
    accurateTrackBounce: true,
    referrer: document.referrer,
    url: location.href,
  });
}

function syncCounter() {
  window[disableKey] = choice !== "allow";
  if (choice !== "allow") {
    if (counterActive) {
      window.ym(counterId, "destruct");
      counterActive = false;
    }
    return;
  }

  if (location.hostname !== "onetap.by") return;
  if (tagReady) {
    startCounter();
  } else if (!tag) {
    window.ym ??= function () {
      (window.ym.a ??= []).push(arguments);
    };
    window.ym.l ??= Date.now();
    tag = document.createElement("script");
    tag.async = true;
    tag.src = "https://mc.yandex.ru/metrika/tag.js?id=" + counterId;
    tag.addEventListener("load", () => {
      tagReady = true;
      startCounter();
    }, { once: true });
    tag.addEventListener("error", () => {
      tag.remove();
      tag = undefined;
    }, { once: true });
    document.head.append(tag);
  }
}

settingsButton.hidden = false;
settingsButton.addEventListener("click", () => {
  openedFromSettings = true;
  showNotice(true);
  allowButton.focus();
});

notice.querySelectorAll("[data-analytics-choice]").forEach((button) => {
  button.addEventListener("click", () => {
    choice = button.dataset.analyticsChoice;
    try {
      localStorage.setItem(consentKey, choice);
    } catch {
      // The visitor's decision still applies to this page.
    }
    syncCounter();
    showNotice(false);
    if (openedFromSettings) settingsButton.focus({ preventScroll: true });
    openedFromSettings = false;
  });
});

window.addEventListener("storage", (event) => {
  if (event.key !== consentKey && event.key !== null) return;
  choice = readChoice();
  syncCounter();
  showNotice(choice !== "allow" && choice !== "deny");
});

window.addEventListener("pageshow", (event) => {
  if (!event.persisted) return;
  choice = readChoice();
  syncCounter();
  showNotice(choice !== "allow" && choice !== "deny");
});

syncCounter();
showNotice(choice !== "allow" && choice !== "deny");

window.addEventListener("onetap:accepted", () => {
  if (counterActive && choice === "allow") window.ym(counterId, "reachGoal", "onetap_lead_ok");
});
