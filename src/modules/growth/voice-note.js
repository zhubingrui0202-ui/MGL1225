import { ref, shallowRef } from 'vue'
import { maxVoiceBytes } from './archive.js'

const formats = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus']
const maxSeconds = 60

export function useVoiceNote() {
  const canRecord = !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined'
  const phase = ref('')
  const seconds = ref(0)
  const recording = shallowRef(null)
  const preview = ref('')
  const hint = ref('')
  let active

  function release(session) {
    clearInterval(session.timer)
    clearTimeout(session.limit)
    session.stream?.getTracks().forEach(track => track.stop())
    session.stream = null
  }

  function cancel() {
    const session = active
    active = null
    phase.value = ''
    if (!session) return
    release(session)
    if (session.recorder?.state === 'recording') session.recorder.stop()
  }

  function clear() {
    cancel()
    if (preview.value) URL.revokeObjectURL(preview.value)
    preview.value = ''
    recording.value = null
    hint.value = ''
  }

  function finish() {
    if (!active || phase.value === 'finishing') return
    if (phase.value === 'requesting') {
      cancel()
      hint.value = '允许使用麦克风后，请再按住说话。'
      return
    }
    phase.value = 'finishing'
    const session = active
    if (session.recorder.state === 'recording') session.recorder.stop()
    release(session)
  }

  async function start() {
    if (!canRecord || active || recording.value) return
    const session = {}
    active = session
    hint.value = ''
    seconds.value = 0
    phase.value = 'requesting'
    try {
      session.stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      // 系统询问麦克风权限期间可能已经松手或关闭了档案，此时不能开始录音。
      if (session !== active) return release(session)
      const mimeType = formats.find(format => MediaRecorder.isTypeSupported?.(format))
      const recorder = new MediaRecorder(session.stream, mimeType ? { mimeType } : undefined)
      session.recorder = recorder
      const chunks = []
      recorder.ondataavailable = event => {
        if (session === active && event.data.size) chunks.push(event.data)
      }
      recorder.onerror = () => {
        if (session !== active) return
        cancel()
        hint.value = '录音中断，请重录或改用文字。'
      }
      recorder.onstop = () => {
        if (session !== active) return
        release(session)
        active = null
        phase.value = ''
        if (!chunks.length || performance.now() - session.startedAt < 300) {
          hint.value = '录音时间太短，请按住说话，松开结束。'
          return
        }
        const blob = new Blob(chunks, { type: recorder.mimeType || chunks[0].type })
        if (blob.size > maxVoiceBytes) {
          hint.value = '这段录音太大了，请分段录制。'
          return
        }
        recording.value = blob
        preview.value = URL.createObjectURL(blob)
      }
      recorder.start()
      session.startedAt = performance.now()
      phase.value = 'recording'
      session.timer = setInterval(() => seconds.value++, 1000)
      session.limit = setTimeout(finish, maxSeconds * 1000)
    } catch (error) {
      if (session !== active) return
      cancel()
      hint.value = error.name === 'NotAllowedError' ? '没有麦克风权限，可以直接打字。' : '暂时无法录音，可以直接打字。'
    }
  }

  return { canRecord, phase, seconds, recording, preview, hint, start, finish, clear }
}
