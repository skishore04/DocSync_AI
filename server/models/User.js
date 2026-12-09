import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    githubUsername: {
      type: String,
      default: '',
      trim: true,
    },
    githubAccessToken: {
      type: String,
      default: '',
      select: false,
    },
    hasGithubToken: {
      type: Boolean,
      default: false,
    },
    geminiApiKey: {
      type: String,
      default: '',
      select: false,
    },
    hasGeminiApiKey: {
      type: Boolean,
      default: false,
    },
    geminiModel: {
      type: String,
      default: '',
      trim: true,
    },
    openaiApiKey: {
      type: String,
      default: '',
      select: false,
    },
    hasOpenaiApiKey: {
      type: Boolean,
      default: false,
    },
    openaiModel: {
      type: String,
      default: '',
      trim: true,
    },
  },
  {
    timestamps: true,
  }
);

userSchema.pre('save', function syncTokenFlag(next) {
  if (this.isModified('githubAccessToken')) {
    this.hasGithubToken = Boolean(this.githubAccessToken);
  }
  if (this.isModified('geminiApiKey')) {
    this.hasGeminiApiKey = Boolean(this.geminiApiKey);
  }
  if (this.isModified('openaiApiKey')) {
    this.hasOpenaiApiKey = Boolean(this.openaiApiKey);
  }
  next();
});

userSchema.methods.toPublicJSON = function toPublicJSON() {
  return {
    id: this._id.toString(),
    _id: this._id,
    name: this.name,
    email: this.email,
    githubUsername: this.githubUsername || '',
    hasGithubToken: Boolean(this.hasGithubToken),
    hasGeminiApiKey: Boolean(this.hasGeminiApiKey),
    geminiModel: this.geminiModel || '',
    hasOpenaiApiKey: Boolean(this.hasOpenaiApiKey),
    openaiModel: this.openaiModel || '',
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

export const User = mongoose.model('User', userSchema);
