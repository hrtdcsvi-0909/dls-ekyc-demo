// Camera helpers.
let current = null;

export async function startCamera(video, facing = "user") {
  stopCamera();
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error("This browser cannot open the camera. Use a recent Chrome or Safari over HTTPS.");
  }
  const constraints = { audio: false, video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } } };
  try {
    current = await navigator.mediaDevices.getUserMedia(constraints);
  } catch (e) {
    if (e && (e.name === "NotAllowedError" || e.name === "SecurityError")) {
      throw new Error("Camera access was blocked. Allow camera access for this site and try again.");
    }
    current = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
  }
  video.srcObject = current;
  video.setAttribute("playsinline", "");
  video.muted = true;
  await video.play();
  if (!video.videoWidth) await new Promise(r => video.addEventListener("loadedmetadata", r, { once: true }));
  return current;
}

export function stopCamera() {
  if (current) current.getTracks().forEach(t => t.stop());
  current = null;
}

export function frame(video, maxW = 1280) {
  const s = Math.min(1, maxW / video.videoWidth);
  const c = document.createElement("canvas");
  c.width = Math.round(video.videoWidth * s);
  c.height = Math.round(video.videoHeight * s);
  c.getContext("2d").drawImage(video, 0, 0, c.width, c.height);
  return c;
}

export function imageFileToCanvas(file, maxW = 1600) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, maxW / img.naturalWidth);
      const c = document.createElement("canvas");
      c.width = Math.round(img.naturalWidth * s);
      c.height = Math.round(img.naturalHeight * s);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c);
    };
    img.onerror = () => reject(new Error("That file could not be read as an image."));
    img.src = URL.createObjectURL(file);
  });
}
