import mongoose from 'mongoose';

export const SYNC_JOB_STATUSES = [
  'QUEUED',
  'PROCESSING',
  'PR_OPEN',
  'MERGED',
  'SKIPPED_NOISE',
  'FAILED',
];

export const SYNC_JOB_TYPES = ['INIT_DOCS', 'COMMIT_SYNC'];

/**
 * Zero-Data-Retention SyncJob schema:
 * Stores ONLY pipeline metadata and GitHub PR pointers — never source code, diffs, or Markdown docs.
 */
const syncJobSchema = new mongoose.Schema(
  {
    repoId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Repository',
      required: true,
      index: true,
    },
    jobType: {
      type: String,
      enum: SYNC_JOB_TYPES,
      default: 'COMMIT_SYNC',
      index: true,
    },
    deliveryId: {
      type: String,
      required: true,
      unique: true,
    },
    commitSha: {
      type: String,
      required: true,
      trim: true,
    },
    commitMessage: {
      type: String,
      default: '',
    },
    author: {
      type: String,
      default: 'unknown',
    },
    branch: {
      type: String,
      default: 'main',
    },
    eventType: {
      type: String,
      default: 'push',
    },
    status: {
      type: String,
      enum: SYNC_JOB_STATUSES,
      default: 'QUEUED',
      index: true,
    },
    changedFiles: {
      type: [String],
      default: [],
    },
    ignoredFiles: {
      type: [String],
      default: [],
    },
    driftScore: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
    },
    driftSummary: {
      type: String,
      default: '',
    },
    branchName: {
      type: String,
      default: null,
      trim: true,
    },
    prUrl: {
      type: String,
      default: null,
    },
    prNumber: {
      type: Number,
      default: null,
    },
    assignedReviewers: {
      type: [String],
      default: [],
    },
    aiProvider: {
      type: String,
      default: null,
    },
    errorMessage: {
      type: String,
      default: null,
    },
    isSimulation: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

syncJobSchema.index({ repoId: 1, createdAt: -1 });

export const SyncJob = mongoose.model('SyncJob', syncJobSchema);
