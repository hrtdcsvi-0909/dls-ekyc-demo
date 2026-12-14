// Router and start-up.
import { stopCamera } from "./camera.js";
import { loadCoreModels } from "./face.js";
import { homeView, aboutView } from "./views/home.js";
import { registerView } from "./views/register.js";
import { holderView } from "./views/holder.js";
import { enforceMenu, verifyView, identifyView } from "./views/enforce.js";
import { officeMenu, checkinView, registryView, auditView } from "./views/office.js";

const routes = {
  "": homeView, "/": homeView, "/about": aboutView,
  "/register": registerView, "/services": holderView,
  "/enforce": enforceMenu, "/enforce/verify": verifyView, "/enforce/identify": identifyView,
  "/office": officeMenu, "/office/checkin": checkinView, "/office/registry": registryView, "/office/audit": auditView,
};

function route() {
  stopCamera();
  const path = location.hash.replace(/^#/, "");
  (routes[path] || homeView)();
}

window.addEventListener("hashchange", route);
route();

// Warm up the face models in the background so the first camera step starts quickly.
const status = document.getElementById("model-status");
loadCoreModels()
  .then(() => { status.textContent = "Face engine ready"; status.title = "Face engine ready"; status.className = "model-status ready"; })
  .catch(e => { status.textContent = "Face engine failed to load"; status.className = "model-status bad"; console.error(e); });

if (!window.isSecureContext) {
  document.getElementById("toasts").insertAdjacentHTML("beforeend",
    '<div class="toast toast-bad show">The camera needs a secure (HTTPS) address. Open this app over https:// or on localhost.</div>');
}
