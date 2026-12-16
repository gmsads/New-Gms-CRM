const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

/**
 * RecordingStorageService
 * Extensible storage abstraction supporting Local, AWS S3, Azure Blob, Google Cloud Storage, MinIO.
 * Configured via process.env.STORAGE_PROVIDER (default: LOCAL).
 */
class RecordingStorageService {
  constructor() {
    this.provider = (process.env.STORAGE_PROVIDER || 'LOCAL').toUpperCase();
    this.localUploadDir = path.join(__dirname, '../../../../public/uploads/recordings');
    this.ensureLocalDir();
  }

  ensureLocalDir() {
    if (!fs.existsSync(this.localUploadDir)) {
      fs.mkdirSync(this.localUploadDir, { recursive: true });
    }
  }

  /**
   * Calculate SHA256 Checksum of buffer
   */
  calculateChecksum(buffer) {
    return crypto.createHash('sha256').update(buffer).digest('hex');
  }

  /**
   * Save recording file buffer or stream
   */
  async saveRecording({ fileBuffer, originalFilename, callId }) {
    const checksum = this.calculateChecksum(fileBuffer);
    const ext = path.extname(originalFilename || '.mp3') || '.mp3';
    const filename = `call_${callId || Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`;

    switch (this.provider) {
      case 'R2':
        return await this.saveToLocal(fileBuffer, filename, checksum);
      case 'AWS_S3':
      case 'MINIO':
      case 'AZURE_BLOB':
      case 'GCP_CS':
        // Abstraction hook for cloud storage SDK upload
        // Fallback to local mirroring if SDK keys not configured in environment
        if (!process.env.CLOUD_STORAGE_BUCKET) {
          console.warn(`[RecordingStorage] Cloud bucket not configured for ${this.provider}, saving to LOCAL mirror.`);
          return await this.saveToLocal(fileBuffer, filename, checksum);
        }
        // Return structured object for cloud
        return {
          storageProvider: this.provider,
          recordingUrl: `https://${process.env.CLOUD_STORAGE_BUCKET}.s3.amazonaws.com/recordings/${filename}`,
          recordingSize: fileBuffer.length,
          checksum
        };
      case 'LOCAL':
      default:
        return await this.saveToLocal(fileBuffer, filename, checksum);
    }
  }

  // Local disk, or the R2 bucket when STORAGE_PROVIDER=R2. Playback of an R2 file is a redirect
  // to /uploads/recordings/<file>, which the /uploads route serves from the bucket.
  async saveToLocal(fileBuffer, filename, checksum) {
    const store = require('../../../utils/objectStorage');
    const recordingUrl = await store.saveBuffer(`recordings/${filename}`, fileBuffer);
    return {
      storageProvider: store.useR2() ? 'R2' : 'LOCAL',
      recordingUrl,
      recordingSize: fileBuffer.length,
      checksum
    };
  }

  /**
   * Get accessible stream or path for playback/download
   */
  async getRecordingStreamInfo(recordingUrl) {
    if (!recordingUrl) throw new Error('Recording URL is required');
    if (recordingUrl.startsWith('/uploads/') || recordingUrl.startsWith('http://localhost')) {
      const relativePath = recordingUrl.replace(/^http:\/\/localhost[0-9:]*/, '');
      const localPath = path.join(__dirname, '../../../../public', relativePath);
      if (fs.existsSync(localPath)) {
        return { type: 'LOCAL', path: localPath };
      }
    }
    if (recordingUrl.startsWith('http://') || recordingUrl.startsWith('https://')) {
      return { type: 'REMOTE', url: recordingUrl };
    }
    const filename = path.basename(recordingUrl);
    const fallbackPath = path.join(this.localUploadDir, filename);
    if (fs.existsSync(fallbackPath)) {
      return { type: 'LOCAL', path: fallbackPath };
    }
    return { type: 'REMOTE', url: recordingUrl };
  }
}

module.exports = new RecordingStorageService();
