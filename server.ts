import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import multer from 'multer';
import mammoth from 'mammoth';
import { z } from 'zod';
import { QuizConfigSchema } from './src/shared/quizTypes.ts';
import {
  GeminiServiceError,
  generateStemQuiz,
  verifyOpenEndedAnswer,
  type BinaryAttachment,
} from './server/geminiQuizService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

const TEXT_EXTENSIONS = new Set(['.txt', '.md', '.tex', '.csv', '.json']);
const DOCX_EXTENSIONS = new Set(['.docx']);
const BINARY_MIME_BY_EXT: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 1,
  },
});

function handleSingleFileUpload(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  upload.single('file')(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer.MulterError) {
      const message =
        err.code === 'LIMIT_FILE_SIZE'
          ? 'File exceeds the 10 MB upload limit.'
          : `Upload error: ${err.message}`;
      res.status(400).json({ error: message, code: err.code });
      return;
    }
    res.status(400).json({ error: 'Failed to process uploaded file.' });
  });
}

function getFileExtension(fileName: string): string {
  const ext = path.extname(fileName || '').toLowerCase();
  return ext;
}

function isAllowedUpload(fileName: string): boolean {
  const ext = getFileExtension(fileName);
  return TEXT_EXTENSIONS.has(ext) || DOCX_EXTENSIONS.has(ext) || ext in BINARY_MIME_BY_EXT;
}

async function extractUploadContent(file: Express.Multer.File): Promise<
  | { kind: 'text'; text: string }
  | { kind: 'binary'; attachment: BinaryAttachment }
> {
  const ext = getFileExtension(file.originalname);
  if (!isAllowedUpload(file.originalname)) {
    throw new GeminiServiceError(
      'Unsupported file format. Please upload .pdf, .docx, .txt, .md, .tex, .csv, or lecture images (.png, .jpg, .webp).',
      400,
      'UNSUPPORTED_FILE_TYPE'
    );
  }

  if (TEXT_EXTENSIONS.has(ext)) {
    const decoded = file.buffer.toString('utf-8').trim();
    return { kind: 'text', text: decoded };
  }

  if (DOCX_EXTENSIONS.has(ext)) {
    const result = await mammoth.extractRawText({ buffer: file.buffer });
    return { kind: 'text', text: (result.value || '').trim() };
  }

  const mimeType = BINARY_MIME_BY_EXT[ext] || file.mimetype || 'application/pdf';
  return {
    kind: 'binary',
    attachment: {
      mimeType,
      base64Data: file.buffer.toString('base64'),
      fileName: file.originalname,
    },
  };
}

const VerifyAnswerRequestSchema = z.object({
  questionPrompt: z.string().min(1).max(4000),
  expectedAnswer: z.string().min(1).max(1000),
  acceptedEquivalents: z.array(z.string().max(500)).max(20),
  studentAnswer: z.string().min(1).max(1000),
  formulaUsed: z.string().max(1000).optional().default(''),
});

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/notes/extract', handleSingleFileUpload, async (req, res) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'No file was provided.' });
        return;
      }

      const extracted = await extractUploadContent(req.file);
      if (extracted.kind === 'text') {
        if (!extracted.text) {
          res.status(400).json({ error: 'The uploaded document appears to be empty.' });
          return;
        }
        res.json({
          mode: 'text',
          fileName: req.file.originalname,
          byteSize: req.file.size,
          extractedText: extracted.text.slice(0, 60000),
        });
        return;
      }

      res.json({
        mode: 'binary',
        fileName: req.file.originalname,
        byteSize: req.file.size,
        mimeType: extracted.attachment.mimeType,
      });
    } catch (err) {
      if (err instanceof multer.MulterError) {
        const message =
          err.code === 'LIMIT_FILE_SIZE'
            ? 'File exceeds the 10 MB upload limit.'
            : `Upload error: ${err.message}`;
        res.status(400).json({ error: message });
        return;
      }
      if (err instanceof GeminiServiceError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: 'Failed to process the uploaded lecture file.' });
    }
  });

  app.post('/api/quiz/generate', handleSingleFileUpload, async (req, res) => {
    try {
      const rawNotes = typeof req.body?.notesText === 'string' ? req.body.notesText : '';
      let rawConfig: unknown = req.body?.config;
      if (typeof rawConfig === 'string') {
        try {
          rawConfig = JSON.parse(rawConfig);
        } catch {
          res.status(400).json({ error: 'Invalid quiz configuration JSON.' });
          return;
        }
      }

      const configResult = QuizConfigSchema.safeParse(rawConfig);
      if (!configResult.success) {
        res.status(400).json({
          error: 'Invalid quiz configuration options provided.',
        });
        return;
      }

      let combinedNotesText = rawNotes.slice(0, 60000);
      let attachment: BinaryAttachment | undefined;

      if (req.file) {
        const extracted = await extractUploadContent(req.file);
        if (extracted.kind === 'text') {
          combinedNotesText = [combinedNotesText, extracted.text]
            .filter((s) => s.trim().length > 0)
            .join('\n\n')
            .slice(0, 60000);
        } else {
          attachment = extracted.attachment;
        }
      }

      if (!attachment && combinedNotesText.trim().length < 20) {
        res.status(400).json({
          error: 'Please paste or upload at least a few sentences of STEM lecture notes before generating a quiz.',
        });
        return;
      }

      const quiz = await generateStemQuiz({
        notesText: combinedNotesText,
        config: configResult.data,
        attachment,
      });

      res.json({ quiz });
    } catch (err) {
      if (err instanceof multer.MulterError) {
        const message =
          err.code === 'LIMIT_FILE_SIZE'
            ? 'File exceeds the 10 MB upload limit.'
            : `Upload error: ${err.message}`;
        res.status(400).json({ error: message });
        return;
      }
      if (err instanceof GeminiServiceError) {
        if (err.retryAfterSeconds) {
          res.setHeader('Retry-After', String(err.retryAfterSeconds));
        }
        res.status(err.statusCode).json({
          error: err.message,
          code: err.code,
          retryAfterSeconds: err.retryAfterSeconds,
        });
        return;
      }
      res.status(500).json({ error: 'An unexpected server error occurred while generating the quiz.' });
    }
  });

  app.post('/api/quiz/verify-answer', async (req, res) => {
    try {
      const parsed = VerifyAnswerRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid answer verification payload.' });
        return;
      }

      const result = await verifyOpenEndedAnswer(parsed.data);
      res.json(result);
    } catch (err) {
      if (err instanceof GeminiServiceError) {
        if (err.retryAfterSeconds) {
          res.setHeader('Retry-After', String(err.retryAfterSeconds));
        }
        res.status(err.statusCode).json({
          error: err.message,
          code: err.code,
          retryAfterSeconds: err.retryAfterSeconds,
        });
        return;
      }
      res.status(500).json({ error: 'Failed to verify mathematical equivalence.' });
    }
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`QuizIT server listening on http://0.0.0.0:${port}`);
  });
}

createApp();
