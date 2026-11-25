
import multer from "multer";
import path from "node:path";
import { AppError } from "../utils/app-error.js";

const MAX_FILE_SIZE = 5 * 1024 * 1024;

const ALLOWED_EXTENSIONS = new Set([".csv", ".txt"]);

const upload = multer({
  storage: multer.memoryStorage(),

  limits: {
    fileSize: MAX_FILE_SIZE,
    files: 1,
    fields: 0,
    parts: 1,
  },

  fileFilter: (_req, file, callback) => {
    const extension = path.extname(file.originalname).toLowerCase();

    if (!ALLOWED_EXTENSIONS.has(extension)) {
      callback(
        new AppError("Only CSV and TXT files are supported", 400),
      );
      return;
    }

    callback(null, true);
  },
});

export const uploadRecipientFile = upload.single("file");
