"""Local web server for the fire and smoke detector."""

from __future__ import annotations

import importlib.util
import io
import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Lock
from urllib.parse import urlsplit


ROOT = Path(__file__).resolve().parent
MODEL_PATH = ROOT / "best.pt"
STATIC = ROOT / "static"
DEMO_FILES = {
    "/demo/fire-demo.webm": ROOT / "demo" / "fire-demo.webm",
    "/demo/fire-basket.webm": ROOT / "demo" / "fire-basket.webm",
    "/demo/industrial-smoke.webm": ROOT / "demo" / "industrial-smoke.webm",
}
os.environ.setdefault("YOLO_CONFIG_DIR", str(ROOT / ".ultralytics"))
MAX_IMAGE_BYTES = 8 * 1024 * 1024
ALLOWED_FILES = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/app.js": ("app.js", "text/javascript; charset=utf-8"),
    "/style.css": ("style.css", "text/css; charset=utf-8"),
}


class Detector:
    def __init__(self, model_path: Path = MODEL_PATH):
        self.model_path = model_path
        self._model = None
        self._lock = Lock()

    def predict(self, image_bytes: bytes, confidence: float) -> dict:
        # Keep model loading and inference serialized: camera requests can overlap.
        with self._lock:
            if self._model is None:
                from ultralytics import YOLO

                self._model = YOLO(str(self.model_path))

            from PIL import Image, UnidentifiedImageError

            try:
                image = Image.open(io.BytesIO(image_bytes))
                image.verify()
                image = Image.open(io.BytesIO(image_bytes)).convert("RGB")
            except (UnidentifiedImageError, OSError, ValueError) as exc:
                raise ValueError("Ảnh không hợp lệ hoặc không đọc được.") from exc

            if image.width * image.height > 20_000_000:
                raise ValueError("Ảnh quá lớn; giới hạn 20 megapixel.")

            result = self._model.predict(source=image, conf=confidence, imgsz=640, verbose=False)[0]
            detections = []
            if result.boxes is not None:
                for box in result.boxes:
                    class_id = int(box.cls.item())
                    name = result.names[class_id]
                    if name not in ("smoke", "fire"):
                        continue
                    detections.append({
                        "class": name,
                        "confidence": round(float(box.conf.item()), 4),
                        "box": [round(float(v), 1) for v in box.xyxy[0].tolist()],
                    })
            return {"width": image.width, "height": image.height, "detections": detections}


class Handler(BaseHTTPRequestHandler):
    detector = Detector()

    def _respond(self, code: int, body: bytes, content_type: str) -> None:
        self.send_response(code)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def _json(self, code: int, value: dict) -> None:
        self._respond(code, json.dumps(value, ensure_ascii=False).encode("utf-8"), "application/json; charset=utf-8")

    def do_GET(self) -> None:
        path = urlsplit(self.path).path
        if path in DEMO_FILES:
            self._respond(200, DEMO_FILES[path].read_bytes(), "video/webm")
            return
        if path == "/api/health":
            self._json(200, {
                "model_exists": self.detector.model_path.is_file(),
                "ultralytics_installed": importlib.util.find_spec("ultralytics") is not None,
            })
            return
        if path not in ALLOWED_FILES:
            self.send_error(404)
            return
        filename, content_type = ALLOWED_FILES[path]
        self._respond(200, (STATIC / filename).read_bytes(), content_type)

    def do_POST(self) -> None:
        if urlsplit(self.path).path != "/api/detect":
            self.send_error(404)
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self._json(400, {"error": "Thiếu kích thước ảnh hợp lệ."})
            return
        if not 0 < length <= MAX_IMAGE_BYTES:
            self._json(413, {"error": "Ảnh phải nhỏ hơn 8 MB."})
            return
        if self.headers.get("Content-Type", "").split(";")[0] not in ("image/jpeg", "image/png", "image/webp"):
            self._json(415, {"error": "Chỉ hỗ trợ ảnh JPEG, PNG hoặc WebP."})
            return
        try:
            confidence = float(self.headers.get("X-Confidence", "0.4"))
        except ValueError:
            confidence = 0.4
        confidence = min(0.95, max(0.1, confidence))
        try:
            result = self.detector.predict(self.rfile.read(length), confidence)
        except ValueError as exc:
            self._json(400, {"error": str(exc)})
            return
        except Exception as exc:
            self.log_error("Detection failed: %s", exc)
            self._json(503, {"error": "Không chạy được mô hình. Kiểm tra cài đặt và best.pt trong terminal."})
            return
        self._json(200, result)


def main() -> None:
    host = os.environ.get("FIRE_WEB_HOST", "127.0.0.1")
    port = int(os.environ.get("FIRE_WEB_PORT", "8000"))
    server = ThreadingHTTPServer((host, port), Handler)
    print(f"Mở http://{host}:{port} trong trình duyệt", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
