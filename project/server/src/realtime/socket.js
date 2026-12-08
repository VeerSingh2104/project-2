import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { userFromToken } from '../middleware/auth.js';
import { ROLES } from '../models/User.js';

export const ROOMS = {
  all: 'all',
  managers: 'role:manager',
  user: (id) => `user:${id}`,
};

/**
 * Socket.IO on the same HTTP server as the API. The handshake carries the
 * same JWT as API requests and goes through the same check (userFromToken),
 * so an expired token, a disabled account or a changed password all refuse
 * the connection exactly as they refuse a request.
 *
 * Rooms decide who hears what: everyone signed in ("all"), managers only,
 * and one room per user for messages about their own account.
 */
export function attachRealtime(httpServer) {
  const io = new Server(httpServer, {
    cors: { origin: env.corsOrigins },
    // Clients that miss a heartbeat are dropped within ~45 s and resync on reconnect.
    pingInterval: 20000,
    pingTimeout: 25000,
  });

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (!token) throw new Error('Not signed in');
      socket.data.user = await userFromToken(token);
      next();
    } catch (err) {
      const refused = new Error(err.message || 'Not signed in');
      refused.data = { status: 401 };
      next(refused);
    }
  });

  io.on('connection', (socket) => {
    const user = socket.data.user;
    const rooms = [ROOMS.all, ROOMS.user(user._id)];
    if (user.role === ROLES.MANAGER) rooms.push(ROOMS.managers);
    socket.join(rooms);
  });

  return io;
}
