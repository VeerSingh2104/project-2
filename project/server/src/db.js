import mongoose from 'mongoose';

// Fail fast on queries against fields not in the schema instead of silently ignoring them.
mongoose.set('strictQuery', true);

export async function connectDb(uri) {
  await mongoose.connect(uri);
  console.log(`MongoDB connected: ${mongoose.connection.host}/${mongoose.connection.name}`);
}

export async function disconnectDb() {
  await mongoose.disconnect();
}
