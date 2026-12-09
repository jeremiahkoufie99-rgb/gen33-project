import './env.js';
import mongoose from 'mongoose';

const SERVER_SELECTION_TIMEOUT_MS = 10_000;
const MAX_RETRY_DELAY_MS = 30_000;

export const retryDelayForAttempt = (attempt) =>
  Math.min(1_000 * (2 ** Math.max(0, attempt - 1)), MAX_RETRY_DELAY_MS);

export const selectMongoUri = (env = process.env) => {
  const uri = env.MONGO_URI || env.MONGODB_ATLAS_URI || env.MONGODB_URI;
  if (!uri) {
    throw new Error('MONGO_URI, MONGODB_ATLAS_URI, or MONGODB_URI must be configured in backend/.env.');
  }
  return uri;
};

const connectDB = async () => {
  const uri = selectMongoUri();
  const conn = await mongoose.connect(uri, {
    serverSelectionTimeoutMS: SERVER_SELECTION_TIMEOUT_MS,
  });
  console.log(`✅ MongoDB connected: ${conn.connection.host}`);
};

const connectDBWithRetry = async () => {
  let attempt = 0;

  while (mongoose.connection.readyState !== 1) {
    try {
      await connectDB();
      return;
    } catch (error) {
      attempt += 1;
      const delay = retryDelayForAttempt(attempt);
      const errorCode = error.code || error.cause?.code || error.cause?.cause?.code || error.name || 'connection error';

      console.error(`MongoDB connection attempt ${attempt} failed (${errorCode}).`);
      if (errorCode === 'ENOTFOUND') {
        console.error('MongoDB cluster hostname did not resolve. Verify MONGODB_ATLAS_URI against the connection string in Atlas.');
      } else if (errorCode === 'ETIMEOUT') {
        console.error('MongoDB DNS lookup timed out. Check the configured resolver and Atlas TXT/SRV records.');
      } else if (error.name === 'MongoParseError') {
        console.error('MongoDB connection URI is invalid. Check the configured Atlas URI format.');
      } else if (error.name === 'MongoServerSelectionError') {
        const causeCode = error.cause?.code || error.cause?.cause?.code;
        if (causeCode === 'ENOTFOUND') {
          console.error('MongoDB cluster hostname did not resolve. Verify the connection string against the active cluster in Atlas.');
        } else if (causeCode === 'ETIMEOUT') {
          console.error('MongoDB DNS lookup timed out. Check the configured resolver and Atlas TXT/SRV records.');
        } else {
        console.error('Check Atlas Network Access and outbound access to the cluster on port 27017.');
        }
      }
      console.error(`Retrying MongoDB connection in ${Math.round(delay / 1_000)} seconds.`);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
};

export default connectDBWithRetry;
