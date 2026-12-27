const base = import.meta.env.VITE_API_URL || '/api';
export async function recordingBlob(callId, token, download = false) {
  const r = await fetch(`${base}/telecrm/calls/${encodeURIComponent(callId)}/${download ? 'download' : 'stream'}`, {
    headers: { Authorization: 'Bearer ' + token }
  });
  if (!r.ok) throw new Error('Recording unavailable or access denied (' + r.status + ').');
  return { blob: await r.blob(), filename: /filename="?([^";]+)"?/.exec(r.headers.get('content-disposition') || '')?.[1] };
}
export async function downloadRecording(callId, token) {
  const { blob, filename } = await recordingBlob(callId, token, true);
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = url; a.download = filename || ('call_' + callId);
    document.body.appendChild(a); a.click(); a.remove();
  } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}
