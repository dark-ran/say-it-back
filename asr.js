// 음성 받아쓰기: 브라우저 안 Whisper small(transformers.js). 녹음은 밖으로 나가지 않는다.
let asr = null;
export async function loadASR(onProgress) {
  if (asr) return;
  const { pipeline } = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.1');
  const opt = { dtype: 'q4', progress_callback: p => p.status === 'progress' && onProgress?.(`받아쓰기 모델 ${p.file} ${Math.round(p.progress)}%`) };
  try { asr = await pipeline('automatic-speech-recognition', 'onnx-community/whisper-small', { ...opt, device: 'webgpu' }); }
  catch { asr = await pipeline('automatic-speech-recognition', 'onnx-community/whisper-small', opt); }  // WebGPU가 없으면 CPU(느림)
}
export async function transcribe(blob) {
  const ac = new AudioContext({ sampleRate: 16000 });
  const audio = await ac.decodeAudioData(await blob.arrayBuffer()); ac.close();
  const r = await asr(audio.getChannelData(0), { language: 'korean', task: 'transcribe', chunk_length_s: 30, stride_length_s: 5 });
  return r.text.trim().replace(/(\d)\s+(?=(시간|시|분|초|일|주|개월|번|회|포|개|잔|리터|L))/g, '$1');  // Whisper가 "9 시"처럼 띄우는 것 정리
}
// 녹음 시작 → stop()을 부르면 Blob을 돌려준다
export async function startRecording() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const rec = new MediaRecorder(stream), parts = [];
  rec.ondataavailable = e => parts.push(e.data); rec.start();
  return () => new Promise(res => { rec.onstop = () => { stream.getTracks().forEach(t => t.stop()); res(new Blob(parts, { type: rec.mimeType })); }; rec.stop(); });
}
