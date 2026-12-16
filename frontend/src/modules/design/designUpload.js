// Sends one design file straight to the server (not as text), reporting progress.
// Resolves with the server's reply; rejects with a plain message.
const apiRoot = () => ((import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/api\/?$/, ''));

export const DEFAULT_RULES = { maxMB: 200, extensions: [] };

export function fetchUploadRules(token) {
  return fetch(`${apiRoot()}/api/design/upload-rules`, { headers: { Authorization: `Bearer ${token}` } })
    .then((r) => r.json())
    .then((d) => (d.success ? d.data : DEFAULT_RULES))
    .catch(() => DEFAULT_RULES);
}

// Returns a message when the file can't be sent, or '' when it's fine.
export function checkFile(file, rules) {
  const ext = `.${(file.name.split('.').pop() || '').toLowerCase()}`;
  if (rules.extensions.length && !rules.extensions.includes(ext)) return `${ext} files can't be uploaded. Allowed: ${rules.extensions.join(', ')}`;
  if (file.size > rules.maxMB * 1024 * 1024) return `${file.name} is ${(file.size / 1048576).toFixed(1)} MB. The limit is ${rules.maxMB} MB. Zip it or send a smaller copy.`;
  return '';
}

export function uploadDesignFile({ orderId, itemIndex, type, file, token, onProgress }) {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append('type', type);
    form.append('notes', `Uploaded ${type}`);
    form.append('designAsset', file);
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${apiRoot()}/api/design/services/${orderId}/${itemIndex}/files`);
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.upload.onprogress = (ev) => { if (ev.lengthComputable && onProgress) onProgress(Math.round((ev.loaded / ev.total) * 100)); };
    xhr.onload = () => {
      let data = {};
      try { data = JSON.parse(xhr.responseText); } catch { /* not JSON, e.g. a proxy error page */ }
      if (xhr.status < 300 && data.success) return resolve(data);
      if (xhr.status === 413) return reject(new Error(data.message || 'This file is too big.'));
      return reject(new Error(data.message || `Upload failed (server replied ${xhr.status}).`));
    };
    xhr.onerror = () => reject(new Error('Upload failed. Check your internet connection and try again.'));
    xhr.send(form);
  });
}
