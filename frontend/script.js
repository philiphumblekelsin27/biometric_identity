const video = document.getElementById("camera");
const canvas = document.getElementById("snapshot");
const cameraSelect = document.getElementById("cameraSelect");
const statusEl = document.getElementById("status");
let voiceData = null,
  faceData = null;

let mediaRecorder,
  chunks = [];

// Populate camera list and start default camera
async function populateCameras() {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const videoInputs = devices.filter((d) => d.kind === "videoinput");
    cameraSelect.innerHTML = "";
    videoInputs.forEach((d, i) => {
      const opt = document.createElement("option");
      opt.value = d.deviceId;
      opt.text = d.label || `Camera ${i + 1}`;
      cameraSelect.appendChild(opt);
    });
    // start with the first camera
    if (videoInputs[0]) startCamera(videoInputs[0].deviceId);
  } catch (err) {
    console.error("Could not enumerate devices", err);
    statusEl.textContent = "Could not access camera devices.";
  }
}

async function startCamera(deviceId) {
  try {
    if (window.currentStream) {
      window.currentStream.getTracks().forEach((t) => t.stop());
    }
    const constraints = {
      video: deviceId
        ? { deviceId: { exact: deviceId } }
        : { facingMode: "user" },
    };
    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    window.currentStream = stream;
    video.srcObject = stream;
    statusEl.textContent = "Camera started.";
    // Try to load face-api models (optional). Models should be served at /models if you want detection.
    if (window.faceapi && !window._faceapiModelsLoaded) {
      try {
        // try loading tiny face detector models from /models
        await faceapi.nets.tinyFaceDetector.load("/models/");
        window._faceapiModelsLoaded = true;
        console.log("face-api models loaded");
      } catch (e) {
        console.warn(
          "face-api models not available at /models, skipping browser-side detection"
        );
      }
    }
  } catch (err) {
    console.error("startCamera error", err);
    statusEl.textContent = "Camera access denied or not available.";
  }
}

cameraSelect.onchange = () => {
  const id = cameraSelect.value;
  startCamera(id);
};

// kick off
populateCameras();

// Try to detect permission status and show request button if needed
async function checkPermissionsAndPrompt() {
  // Some browsers support navigator.permissions; others don't. Use best-effort.
  let audioState = "prompt",
    videoState = "prompt";
  try {
    if (navigator.permissions) {
      try {
        const p = await navigator.permissions.query({ name: "microphone" });
        audioState = p.state;
      } catch (e) {
        /* ignore */
      }
      try {
        const p2 = await navigator.permissions.query({ name: "camera" });
        videoState = p2.state;
      } catch (e) {
        /* ignore */
      }
    }
  } catch (e) {
    /* ignore permission API errors */
  }

  // If both are granted, ensure devices enumerated and camera started
  if (audioState === "granted" && videoState === "granted") {
    try {
      await populateCameras();
    } catch (e) {
      /* ignore */
    }
    return;
  }

  // If not granted, wire up the request button to prompt for permissions (user gesture required on many browsers)
  const reqBtn = document.getElementById("requestPerms");
  if (!reqBtn) return;
  reqBtn.style.display = "inline-block";
  reqBtn.onclick = async () => {
    reqBtn.disabled = true;
    reqBtn.textContent = "Requesting...";
    try {
      // Ask for both audio and video in a single user gesture. If granted, stop tracks and enumerate devices.
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: true,
      });
      // Immediately stop tracks (we'll start camera later via startCamera)
      stream.getTracks().forEach((t) => t.stop());
      statusEl.textContent = "Permissions granted.";
      reqBtn.style.display = "none";
      await populateCameras();
    } catch (err) {
      console.error("Permission request failed", err);
      statusEl.textContent = "Permission request denied or failed.";
      reqBtn.disabled = false;
      reqBtn.textContent = "Allow Camera & Microphone";
    }
  };
}

// check on load
checkPermissionsAndPrompt();

// Capture face (snapshot) and optionally run face-api detection
document.getElementById("capture").onclick = async () => {
  if (!video.videoWidth || !video.videoHeight) {
    statusEl.textContent = "Camera not ready.";
    return;
  }
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(video, 0, 0);
  // optional: draw face box if face-api is available and models loaded
  if (window.faceapi && window._faceapiModelsLoaded) {
    try {
      const detections = await faceapi.detectAllFaces(
        video,
        new faceapi.TinyFaceDetectorOptions()
      );
      ctx.strokeStyle = "#00ff00";
      ctx.lineWidth = 2;
      detections.forEach((d) => {
        const { x, y, width, height } = d.box;
        ctx.strokeRect(x, y, width, height);
      });
    } catch (e) {
      console.warn("face-api detection failed", e);
    }
  }
  faceData = canvas.toDataURL("image/jpeg");
  statusEl.textContent = "Face captured!";
};

// Record voice (4s)
document.getElementById("record").onclick = async () => {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    mediaRecorder = new MediaRecorder(stream);
    chunks = [];
    mediaRecorder.ondataavailable = (e) => chunks.push(e.data);
    mediaRecorder.onstop = () => {
      const blob = new Blob(chunks, { type: "audio/wav" });
      const reader = new FileReader();
      reader.onloadend = () => {
        voiceData = reader.result;
        statusEl.textContent = "Voice captured!";
      };
      reader.readAsDataURL(blob);
    };
    mediaRecorder.start();
    setTimeout(() => mediaRecorder.stop(), 4000);
  } catch (err) {
    console.error("Voice record error", err);
    statusEl.textContent = "Microphone access denied or not available.";
  }
};

// Utility to build API URL to same origin (useful when running backend locally)
function apiUrl(path) {
  return window.location.origin + path;
}

// Register user
document.getElementById("register").onclick = async () => {
  const name = document.getElementById("name").value;
  try {
    const res = await fetch(apiUrl("/register"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, voice: voiceData, face: faceData }),
    });
    const json = await res.json();
    statusEl.textContent = JSON.stringify(json);
  } catch (err) {
    console.error("Register failed", err);
    statusEl.textContent = "Register request failed";
  }
};

// Verify user
document.getElementById("verify").onclick = async () => {
  try {
    const res = await fetch(apiUrl("/verify"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ voice: voiceData, face: faceData }),
    });
    const json = await res.json();
    statusEl.textContent = JSON.stringify(json);
  } catch (err) {
    console.error("Verify failed", err);
    statusEl.textContent = "Verify request failed";
  }
};
