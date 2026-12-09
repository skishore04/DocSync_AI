import express from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { User } from '../models/User.js';
import { requireAuth, signToken } from '../middleware/auth.js';
import { encryptSecret } from '../utils/crypto.js';

const router = express.Router();

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  email: z.string().trim().email('Valid email address is required').toLowerCase(),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
  githubUsername: z.string().trim().max(80).optional().default(''),
  githubAccessToken: z.string().trim().max(500).optional().default(''),
});

const loginSchema = z.object({
  email: z.string().trim().email('Valid email address is required').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
});

const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  githubUsername: z.string().trim().max(80).optional(),
  githubAccessToken: z.string().trim().max(500).optional(),
  clearGithubToken: z.boolean().optional(),
  geminiApiKey: z.string().trim().max(500).optional(),
  clearGeminiApiKey: z.boolean().optional(),
  geminiModel: z.string().trim().max(100).optional(),
  openaiApiKey: z.string().trim().max(500).optional(),
  clearOpenaiApiKey: z.boolean().optional(),
  openaiModel: z.string().trim().max(100).optional(),
});

router.post('/register', async (req, res, next) => {
  try {
    const input = registerSchema.parse(req.body);

    const existing = await User.findOne({ email: input.email });
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const passwordHash = await bcrypt.hash(input.password, 12);
    const encryptedToken = input.githubAccessToken
      ? encryptSecret(input.githubAccessToken)
      : '';

    const user = await User.create({
      name: input.name,
      email: input.email,
      passwordHash,
      githubUsername: input.githubUsername,
      githubAccessToken: encryptedToken,
      hasGithubToken: Boolean(encryptedToken),
    });

    const token = signToken(user);
    return res.status(201).json({
      token,
      user: user.toPublicJSON(),
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const input = loginSchema.parse(req.body);
    const user = await User.findOne({ email: input.email }).select('+passwordHash');

    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const valid = await bcrypt.compare(input.password, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = signToken(user);
    return res.json({
      token,
      user: user.toPublicJSON(),
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/me', requireAuth, async (req, res) => {
  res.json({ user: req.user.toPublicJSON() });
});

router.put('/me', requireAuth, async (req, res, next) => {
  try {
    const input = updateProfileSchema.parse(req.body);
    const user = await User.findById(req.user._id).select(
      '+githubAccessToken +geminiApiKey +openaiApiKey'
    );

    if (!user) {
      return res.status(404).json({ error: 'User not found.' });
    }

    if (input.name !== undefined) user.name = input.name;
    if (input.githubUsername !== undefined) user.githubUsername = input.githubUsername;

    if (input.clearGithubToken) {
      user.githubAccessToken = '';
      user.hasGithubToken = false;
    } else if (input.githubAccessToken) {
      user.githubAccessToken = encryptSecret(input.githubAccessToken);
      user.hasGithubToken = true;
    }

    if (input.clearGeminiApiKey) {
      user.geminiApiKey = '';
      user.hasGeminiApiKey = false;
    } else if (input.geminiApiKey) {
      user.geminiApiKey = encryptSecret(input.geminiApiKey);
      user.hasGeminiApiKey = true;
    }
    if (input.geminiModel !== undefined) user.geminiModel = input.geminiModel;

    if (input.clearOpenaiApiKey) {
      user.openaiApiKey = '';
      user.hasOpenaiApiKey = false;
    } else if (input.openaiApiKey) {
      user.openaiApiKey = encryptSecret(input.openaiApiKey);
      user.hasOpenaiApiKey = true;
    }
    if (input.openaiModel !== undefined) user.openaiModel = input.openaiModel;

    await user.save();
    return res.json({ user: user.toPublicJSON() });
  } catch (err) {
    return next(err);
  }
});

export default router;
