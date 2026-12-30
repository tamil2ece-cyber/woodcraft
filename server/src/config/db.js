import dns from 'dns';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

let memoryServer = null;

export async function connectDB() {
  const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/woodcraft';
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    console.log(`MongoDB connected: ${uri.replace(/\/\/[^@]+@/, '//***@')}`);
    return { isMemory: false };
  } catch (err) {
    // Windows / ISP routers sometimes refuse SRV DNS lookups for mongodb+srv://
    if (
      uri.startsWith('mongodb+srv://') &&
      /ECONNREFUSED|ETIMEOUT|ENOTFOUND|querySrv/i.test(err.message)
    ) {
      try {
        dns.setServers(['8.8.8.8', '1.1.1.1']);
        await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
        console.log('MongoDB Atlas connected (via public DNS fallback).');
        return { isMemory: false };
      } catch (retryErr) {
        console.warn(`MongoDB Atlas retry failed (${retryErr.message}).`);
      }
    } else {
      console.warn(`MongoDB connection failed (${err.message}).`);
    }

    console.warn('WARNING: Starting temporary in-memory MongoDB server (data will reset on restart)!');
    memoryServer = await MongoMemoryServer.create();
    const memUri = memoryServer.getUri();
    await mongoose.connect(memUri);
    console.log(`In-memory MongoDB connected: ${memUri}`);
    return { isMemory: true };
  }
}

export async function disconnectDB() {
  await mongoose.disconnect();
  if (memoryServer) {
    await memoryServer.stop();
  }
}
