import jwt from 'jsonwebtoken';
import User from '../models/User.js';

export function signToken(user) {
  return jwt.sign(
    { id: user._id, role: user.role, name: user.name },
    process.env.JWT_SECRET || 'woodcraft_super_secret_jwt_key_2026',
    { expiresIn: '7d' }
  );
}

export async function authenticate(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Authentication required' });
  }
  const token = header.slice(7);
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET || 'woodcraft_super_secret_jwt_key_2026');
    const user = await User.findById(payload.id).select('-passwordHash');
    if (!user || !user.isActive) {
      return res.status(401).json({ message: 'Invalid or inactive user' });
    }
    req.user = user;
    next();
  } catch {
    return res.status(401).json({ message: 'Invalid or expired token' });
  }
}

export function authorizeRoles(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ message: 'Authentication required' });
    }
    // Strict role enforcement: only explicitly permitted roles are allowed
    if (roles.includes(req.user.role)) {
      return next();
    }
    return res.status(403).json({
      message: `Access denied. Required role: ${roles.join(' or ')}`,
    });
  };
}
