import mongoose from 'mongoose';

const repositorySchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    owner: {
      type: String,
      required: true,
      trim: true,
    },
    repoName: {
      type: String,
      required: true,
      trim: true,
    },
    defaultBranch: {
      type: String,
      default: 'main',
      trim: true,
    },
    webhookSecret: {
      type: String,
      required: true,
    },
    targetDocPath: {
      type: String,
      default: 'documentations/PROJECT_DOCS.md',
      trim: true,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    lastSyncedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

repositorySchema.index({ userId: 1, owner: 1, repoName: 1 }, { unique: true });
repositorySchema.index({ owner: 1, repoName: 1 });

export const Repository = mongoose.model('Repository', repositorySchema);
