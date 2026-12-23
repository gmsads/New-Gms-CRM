const multer = require('multer');
const path = require('path');
const fs = require('fs');
const storage_ = require('../../utils/objectStorage');

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    let folder = 'others';
    if (file.fieldname === 'brochure') folder = 'brochures';
    if (file.fieldname === 'thumbnail') folder = 'thumbnails';
    if (file.fieldname === 'productImage') folder = 'products';
    if (file.fieldname === 'designAsset') folder = 'design';
    if (file.fieldname === 'documents') folder = 'employees/documents';
    if (file.fieldname === 'profileImage') folder = 'employees/profiles';
    if (['proof', 'proofFile', 'file', 'receipt'].includes(file.fieldname)) folder = 'payments/proofs';
    
    const uploadDir = path.join(storage_.UPLOAD_ROOT, folder);
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    // Files are served without login, so names must not be guessable.
    const uniqueSuffix = Date.now() + '-' + require('crypto').randomBytes(12).toString('hex');
    cb(null, file.fieldname + '-' + uniqueSuffix + ext);
  }
});

const fileFilter = (req, file, cb) => {
  const allowedExtensions = ['.jpg', '.jpeg', '.png', '.pdf', '.docx', '.xlsx', '.webp', '.gif'];
  const ext = path.extname(file.originalname).toLowerCase();
  
  if (allowedExtensions.includes(ext)) {
    cb(null, true);
  } else {
    cb(new Error(`Invalid file type. Allowed: ${allowedExtensions.join(', ')}`), false);
  }
};

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB limit
  fileFilter
});

// multer parses multipart bodies inside the route, after the app-level sanitizer has run,
// and turns field names like "email[$ne]" into nested objects. Sanitize again once parsed.
const { sanitizeBody } = require('../../api/middlewares/sanitize');
// With R2 storage, each file is also copied to the bucket before the route handler runs.
const keepFiles = (req, res, next) => storage_.persistRequestFiles(req, res).then(next, (err) => {
  console.error('[upload] could not store file:', err.message);
  res.status(503).json({ success: false, message: 'The file could not be saved. Please try again.' });
});
const sanitizeAfter = (mw) => (req, res, next) => mw(req, res, (err) => (err ? next(err) : keepFiles(req, res, () => sanitizeBody(req, res, next))));
const withSanitizer = (instance) => {
  for (const method of ['single', 'array', 'fields', 'any', 'none']) {
    const original = instance[method].bind(instance);
    instance[method] = (...args) => sanitizeAfter(original(...args));
  }
  return instance;
};

module.exports = withSanitizer(upload);
module.exports.withSanitizer = withSanitizer;

// ── Design and print files ─────────────────────────────────────────────────────
// Print-ready files are big and come in trade formats, so they get their own rules:
// more file types, a larger size limit, and the original file type kept on disk.
const DESIGN_MAX_MB = Number(process.env.DESIGN_UPLOAD_MAX_MB) || 200;
const DESIGN_EXTENSIONS = [
  '.jpg', '.jpeg', '.png', '.webp', '.gif', '.svg', '.tif', '.tiff', '.bmp', '.heic',
  '.pdf', '.ai', '.eps', '.ps', '.psd', '.psb', '.cdr', '.indd', '.idml',
  '.zip', '.rar', '.7z', '.docx', '.xlsx', '.pptx',
];

const designStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(storage_.UPLOAD_ROOT, 'design');
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `design-${Date.now()}-${require('crypto').randomBytes(12).toString('hex')}${ext}`);
  },
});

const designMulter = multer({
  storage: designStorage,
  limits: { fileSize: DESIGN_MAX_MB * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (DESIGN_EXTENSIONS.includes(ext)) return cb(null, true);
    const err = new Error(`${ext || 'This'} files can't be uploaded. Allowed: ${DESIGN_EXTENSIONS.join(', ')}`);
    err.status = 400;
    cb(err, false);
  },
});

// Wraps the upload so a too-big or wrong-type file gets a plain message, not a server error.
const designUpload = (fieldName) => (req, res, next) => {
  designMulter.fields([{ name: fieldName, maxCount: 1 }])(req, res, (err) => {
    if (!err) return keepFiles(req, res, () => sanitizeBody(req, res, next));
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ success: false, message: `This file is too big. The limit is ${DESIGN_MAX_MB} MB.` });
    }
    return res.status(err.status || 400).json({ success: false, message: err.message });
  });
};

module.exports.designUpload = designUpload;
module.exports.DESIGN_MAX_MB = DESIGN_MAX_MB;
module.exports.DESIGN_EXTENSIONS = DESIGN_EXTENSIONS;

// ── Brochures (catalogs) ───────────────────────────────────────────────────────
// Catalog PDFs are often bigger than the 10 MB general limit, so they get their own.
const BROCHURE_MAX_MB = Number(process.env.BROCHURE_UPLOAD_MAX_MB) || 50;
const brochureMulter = multer({
  storage,
  limits: { fileSize: BROCHURE_MAX_MB * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const ok = file.fieldname === 'thumbnail' ? ['.jpg', '.jpeg', '.png', '.webp'] : ['.pdf', '.jpg', '.jpeg', '.png', '.webp'];
    if (ok.includes(ext)) return cb(null, true);
    const err = new Error(`${ext || 'This'} files can't be used here. Allowed: ${ok.join(', ')}`);
    err.status = 400;
    cb(err, false);
  },
});
const brochureUpload = (req, res, next) => {
  brochureMulter.fields([{ name: 'brochure', maxCount: 1 }, { name: 'thumbnail', maxCount: 1 }])(req, res, (err) => {
    if (!err) return keepFiles(req, res, () => sanitizeBody(req, res, next));
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ success: false, message: `This file is too big. The limit is ${BROCHURE_MAX_MB} MB.` });
    }
    return res.status(err.status || 400).json({ success: false, message: err.message });
  });
};
module.exports.brochureUpload = brochureUpload;

// ── Product pictures ───────────────────────────────────────────────────────────
const PRODUCT_IMAGE_TYPES = ['.jpg', '.jpeg', '.png', '.webp'];
const productImageMulter = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (PRODUCT_IMAGE_TYPES.includes(path.extname(file.originalname).toLowerCase())) return cb(null, true);
    const err = new Error('Use a JPG, PNG or WEBP picture.');
    err.status = 400;
    cb(err, false);
  },
});
module.exports.productImageUpload = (req, res, next) => {
  productImageMulter.single('productImage')(req, res, (err) => {
    if (!err) return keepFiles(req, res, () => sanitizeBody(req, res, next));
    if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ success: false, message: 'This picture is too big. The limit is 5 MB.' });
    return res.status(err.status || 400).json({ success: false, message: err.message });
  });
};
module.exports.BROCHURE_MAX_MB = BROCHURE_MAX_MB;
