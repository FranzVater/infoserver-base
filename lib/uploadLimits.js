// Upload size limits per file type, used by /node/files/upload (server check)
// and by uploadProgress.js (check in the browser before sending).
//
// Defaults can be overridden per instance in server.ini:
//    [Upload]
//    MaxImageMB = 50
//    MaxVideoMB = 2048
//    MaxOtherMB = 200

import path from 'node:path';
import { config } from './config.js';

export const IMAGE_EXTS = ['jpg','jpeg','png','gif','tif','tiff','bmp','webp','heic','heif','psd'];
export const VIDEO_EXTS = ['mp4','mov','m4v','webm','mkv','avi','3gp','mts'];

const mb = (v, def) => { const n = Number(v); return (Number.isFinite(n) && n > 0 ? n : def) * 1024 * 1024; };

export const UPLOAD_LIMITS = {
   image: mb(config.upload?.MaxImageMB,   50),
   video: mb(config.upload?.MaxVideoMB, 2048),
   other: mb(config.upload?.MaxOtherMB,  200),
};

// Largest of the three limits: the hard cap for the multipart parser
export const UPLOAD_MAX = Math.max(...Object.values(UPLOAD_LIMITS));

export function uploadKind(filename) {
   const ext = path.extname(String(filename ?? '')).slice(1).toLowerCase();
   return IMAGE_EXTS.includes(ext) ? 'image' : VIDEO_EXTS.includes(ext) ? 'video' : 'other';
}

export function uploadLimit(filename) {
   return UPLOAD_LIMITS[uploadKind(filename)];
}

// "50 MB", "2 GB"
export function formatSize(bytes) {
   const m = bytes / 1024 / 1024;
   return m >= 1024 ? `${+(m / 1024).toFixed(1)} GB` : `${Math.round(m)} MB`;
}
