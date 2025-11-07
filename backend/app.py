from flask import Flask, request, jsonify, send_from_directory
import os, base64, uuid
from flask_cors import CORS
try:
    import face_recognition
    FACE_RECOGNITION_AVAILABLE = True
    FACE_RECOGNITION_ERROR = None
except Exception as _e:
    # Defer a friendly runtime error if the optional dependency isn't available.
    face_recognition = None
    FACE_RECOGNITION_AVAILABLE = False
    FACE_RECOGNITION_ERROR = repr(_e)
import numpy as np
from werkzeug.utils import secure_filename

# Serve frontend static files (index.html, script.js, style.css) from the project's frontend folder
FRONTEND_PATH = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'frontend'))
app = Flask(__name__, static_folder=FRONTEND_PATH, static_url_path='')
CORS(app)

DATA_DIR = "data"
FACE_DIR = os.path.join(DATA_DIR, "faces")
VOICE_DIR = os.path.join(DATA_DIR, "voices")
os.makedirs(FACE_DIR, exist_ok=True)
os.makedirs(VOICE_DIR, exist_ok=True)

users = {}  # in-memory cache (replace with database later)

@app.route('/')
def home():
    return jsonify({"message": "Biometric Identity API Active."})


# Serve the frontend UI at /ui (and also enable static file serving at root)
@app.route('/ui')
def serve_ui():
    return send_from_directory(FRONTEND_PATH, 'index.html')

@app.route('/register', methods=['POST'])
def register():
    data = request.get_json()
    if not data:
        return jsonify({"error": "No JSON data provided"}), 400
    name = data.get("name")
    voice = data.get("voice")
    face_img = data.get("face")

    if not all([name, voice, face_img]):
        return jsonify({"error": "Incomplete data"}), 400

    uid = str(uuid.uuid4())
    face_path = os.path.join(FACE_DIR, f"{uid}.jpg")
    voice_path = os.path.join(VOICE_DIR, f"{uid}.wav")

    # Decode and save
    with open(face_path, "wb") as f:
        f.write(base64.b64decode(face_img.split(",")[1]))
    with open(voice_path, "wb") as f:
        f.write(base64.b64decode(voice.split(",")[1]))

    # Encode face for recognition
    if not FACE_RECOGNITION_AVAILABLE:
        return jsonify({"error": "face_recognition package not available", "detail": FACE_RECOGNITION_ERROR}), 500
    img = face_recognition.load_image_file(face_path)
    encodings = face_recognition.face_encodings(img)
    if not encodings:
        return jsonify({"error": "No face detected"}), 400
    users[uid] = {"name": name, "face_enc": encodings[0].tolist(), "voice_path": voice_path}

    return jsonify({"message": "User registered", "uid": uid})

@app.route('/verify', methods=['POST'])
def verify():
    data = request.get_json()
    if not data:
        return jsonify({"error": "No JSON data provided"}), 400
    face_img = data.get("face")
    voice = data.get("voice")

    if not face_img and not voice:
        return jsonify({"error": "No biometric data"}), 400

    # Decode face input
    if face_img:
        input_path = "temp.jpg"
        with open(input_path, "wb") as f:
            f.write(base64.b64decode(face_img.split(",")[1]))

        if not FACE_RECOGNITION_AVAILABLE:
            return jsonify({"error": "face_recognition package not available", "detail": FACE_RECOGNITION_ERROR}), 500
        img = face_recognition.load_image_file(input_path)
        input_enc = face_recognition.face_encodings(img)
        if not input_enc:
            return jsonify({"error": "Face not detected"}), 400
        input_enc = input_enc[0]

        for uid, info in users.items():
            known_enc = np.array(info["face_enc"])
            match = face_recognition.compare_faces([known_enc], input_enc)[0]
            if match:
                return jsonify({"message": "Identity verified", "name": info["name"], "uid": uid})

    return jsonify({"error": "Identity not found"}), 404

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=8080)
