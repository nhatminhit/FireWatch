const $ = (id) => document.getElementById(id);
const video = $('video'), image = $('uploaded-image'), canvas = $('overlay');
const ctx = canvas.getContext('2d');
let stream = null, timer = null, busy = false, currentSource = null, audioContext = null;
let consecutiveAlerts = 0, lastAlarm = 0, lastEvent = 0;

function clock() { $('clock').textContent = new Date().toLocaleString('vi-VN', {hour:'2-digit', minute:'2-digit', day:'2-digit', month:'2-digit', year:'numeric'}); }
clock(); setInterval(clock, 30000);

function setStatus(level, heading, description) {
  $('alert-panel').className = `alert-panel ${level}`;
  $('alert-symbol').textContent = level === 'danger' ? '!' : level === 'warning' ? '!' : '✓';
  $('alert-heading').textContent = heading;
  $('alert-description').textContent = description;
}

function logEvent(message) {
  const list = $('event-list');
  list.querySelector('.no-events')?.remove();
  const li = document.createElement('li');
  const label = document.createElement('span'); label.textContent = message;
  const time = document.createElement('span'); time.className = 'event-time'; time.textContent = new Date().toLocaleTimeString('vi-VN');
  li.append(label, time); list.prepend(li);
  while (list.children.length > 30) list.lastElementChild.remove();
}

function alarm() {
  if (!$('sound-toggle').checked || Date.now() - lastAlarm < 5000) return;
  lastAlarm = Date.now();
  try {
    audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audioContext.state === 'suspended') audioContext.resume();
    [0, .3, .6].forEach((delay) => {
      const oscillator = audioContext.createOscillator(), gain = audioContext.createGain();
      oscillator.type = 'sine'; oscillator.frequency.value = 850;
      gain.gain.setValueAtTime(.0001, audioContext.currentTime + delay);
      gain.gain.exponentialRampToValueAtTime(.16, audioContext.currentTime + delay + .02);
      gain.gain.exponentialRampToValueAtTime(.0001, audioContext.currentTime + delay + .23);
      oscillator.connect(gain).connect(audioContext.destination);
      oscillator.start(audioContext.currentTime + delay); oscillator.stop(audioContext.currentTime + delay + .25);
    });
  } catch (error) { console.warn('Không phát được âm thanh', error); }
}

function clearOverlay() { ctx.clearRect(0, 0, canvas.width, canvas.height); }
function renderDetections(result) {
  canvas.width = result.width; canvas.height = result.height; clearOverlay();
  let smoke = 0, fire = 0;
  for (const detection of result.detections) {
    const isFire = detection.class === 'fire'; if (isFire) fire++; else smoke++;
    const [x1,y1,x2,y2] = detection.box, color = isFire ? '#ff7459' : '#f6c66c';
    ctx.strokeStyle = color; ctx.lineWidth = Math.max(2, result.width / 320); ctx.strokeRect(x1,y1,x2-x1,y2-y1);
    const label = `${isFire ? 'LỬA' : 'KHÓI'} ${Math.round(detection.confidence * 100)}%`;
    ctx.font = `bold ${Math.max(15, result.width / 38)}px Segoe UI, sans-serif`;
    const w = ctx.measureText(label).width + 16, h = Math.max(23, result.width / 28);
    ctx.fillStyle = color; ctx.fillRect(x1, Math.max(0, y1-h), w, h);
    ctx.fillStyle = '#101820'; ctx.fillText(label, x1+8, Math.max(0,y1-h)+h-6);
  }
  $('smoke-count').textContent = smoke; $('fire-count').textContent = fire;
  if (fire || smoke) {
    consecutiveAlerts++;
    const message = fire ? `Phát hiện lửa${smoke ? ' và khói' : ''}` : 'Phát hiện khói';
    setStatus(fire ? 'danger' : 'warning', message, `${fire} vùng lửa · ${smoke} vùng khói`);
    if (consecutiveAlerts >= (currentSource === 'image' ? 1 : 2)) {
      alarm();
      if (Date.now() - lastEvent > 10000) { logEvent(message); lastEvent = Date.now(); }
    }
  } else {
    consecutiveAlerts = 0;
    setStatus('safe', 'Không phát hiện nguy cơ', 'Khung hình hiện tại không có khói hoặc lửa.');
  }
}

async function analyze(blob) {
  if (busy) return; busy = true;
  const started = performance.now();
  try {
    const response = await fetch('/api/detect', {method:'POST', headers:{'Content-Type':blob.type || 'image/jpeg','X-Confidence':String(Number($('confidence').value)/100)},body:blob});
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Không thể phân tích ảnh.');
    renderDetections(data);
    $('latency').textContent = `${Math.round(performance.now()-started)}ms`;
  } catch (error) {
    consecutiveAlerts = 0;
    setStatus('warning', 'Lỗi phân tích', error.message);
  } finally { busy = false; }
}

function stopSource() {
  if (timer) clearInterval(timer); timer = null;
  stream?.getTracks().forEach(track => track.stop()); stream = null;
  video.pause(); video.srcObject = null; video.removeAttribute('src'); video.load(); video.style.display = 'none';
  $('stop-button').disabled = true; $('camera-button').disabled = false; $('demo-button').disabled = false; $('demo-select').disabled = false;
  if (currentSource === 'camera' || currentSource === 'demo') {
    currentSource = null; clearOverlay(); $('empty-state').hidden = false; $('view-tag').hidden = true;
    $('source-label').textContent = 'Chưa kết nối';
    setStatus('safe', 'Đã dừng giám sát', 'Bật camera hoặc chạy video mẫu để tiếp tục.');
    logEvent('Đã dừng giám sát');
  }
}

function startCapture() {
  const capture = document.createElement('canvas');
  timer = setInterval(() => {
    if (busy || !video.videoWidth) return;
    const scale = Math.min(1, 960/video.videoWidth);
    capture.width = Math.round(video.videoWidth*scale); capture.height = Math.round(video.videoHeight*scale);
    capture.getContext('2d').drawImage(video,0,0,capture.width,capture.height);
    capture.toBlob(blob => { if (blob && (currentSource === 'camera' || currentSource === 'demo')) analyze(blob); }, 'image/jpeg', .82);
  }, 1000);
}

$('camera-button').addEventListener('click', async () => {
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Trình duyệt yêu cầu localhost hoặc HTTPS để dùng camera.');
    stopSource();
    audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
    stream = await navigator.mediaDevices.getUserMedia({video:{width:{ideal:1280},height:{ideal:720}},audio:false});
    image.style.display = 'none'; video.style.display = 'block'; video.srcObject = stream;
    await video.play();
    currentSource = 'camera'; $('empty-state').hidden = true; $('view-tag').hidden = false; $('view-tag').textContent = 'CAMERA TRỰC TIẾP';
    $('source-label').textContent = 'Camera trực tiếp'; $('camera-button').disabled = true; $('demo-button').disabled = true; $('demo-select').disabled = true; $('stop-button').disabled = false;
    setStatus('safe', 'Đang giám sát', 'Đang phân tích hình ảnh từ camera.'); logEvent('Đã bật camera');
    startCapture();
  } catch (error) { stopSource(); setStatus('warning','Không mở được camera',error.message); }
});
$('demo-button').addEventListener('click', async () => {
  try {
    stopSource();
    audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
    const selected = $('demo-select').selectedOptions[0];
    image.style.display = 'none'; video.src = `/demo/${selected.value}`; video.loop = true; video.style.display = 'block';
    await video.play();
    currentSource = 'demo'; $('empty-state').hidden = true; $('view-tag').hidden = false; $('view-tag').textContent = 'VIDEO MẪU';
    $('source-label').textContent = selected.textContent; $('camera-button').disabled = true; $('demo-button').disabled = true; $('demo-select').disabled = true; $('stop-button').disabled = false;
    setStatus('safe', 'Đang chạy video mẫu', 'Đang phân tích video bằng mô hình.'); logEvent(`Đã chạy ${selected.textContent}`);
    startCapture();
  } catch (error) { stopSource(); setStatus('warning', 'Không phát được video', error.message); }
});
$('stop-button').addEventListener('click',stopSource);

$('image-input').addEventListener('change', async (event) => {
  const file = event.target.files?.[0]; if (!file) return;
  if ($('sound-toggle').checked) {
    try { audioContext ||= new (window.AudioContext || window.webkitAudioContext)(); audioContext.resume(); } catch {}
  }
  stopSource(); currentSource = 'image'; consecutiveAlerts = 0;
  const url = URL.createObjectURL(file);
  image.onload = () => URL.revokeObjectURL(url);
  image.src = url; image.style.display = 'block'; $('empty-state').hidden = true; $('view-tag').hidden = true;
  $('source-label').textContent = file.name;
  await analyze(file);
  event.target.value = '';
});
$('confidence').addEventListener('input', event => { $('confidence-value').textContent = `${event.target.value}%`; });
$('clear-log').addEventListener('click', () => { $('event-list').innerHTML = '<li class="no-events">Chưa có sự kiện trong phiên này.</li>'; });
window.addEventListener('beforeunload', () => stream?.getTracks().forEach(track => track.stop()));
