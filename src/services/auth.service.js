const { blockedAccount } = require('../configs/environment');
const bcrypt = require('bcrypt');
const userRepository = require('../repositories/user.repository');

async function register(email, password) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (typeof email !== 'string' || email.length > 255 || !emailRegex.test(email) || email.toLowerCase().endsWith('@demo.invalid') || blockedAccount(email)) {
        const error = new Error('Invalid email format');
        error.status = 400;
        throw error;
    }

    const existingUser = await userRepository.findByEmail(email);
    if (existingUser) {
        const error = new Error('Email already exists');
        error.status = 409;
        throw error;
    }

    const passwordRegex = /^(?=.*[A-Za-z])(?=.*\d).{8,}$/;
    if (Buffer.byteLength(password) > 72) throw Object.assign(new Error('Password exceeds 72 bytes'), {status:400});
    if (!passwordRegex.test(password)) {
        const error = new Error('Password must be at least 8 characters with at least one letter and one number');
        error.status = 400;
        throw error;
    }

    const saltRounds = 10;
    const passwordHash = await bcrypt.hash(password, saltRounds);

    return await userRepository.createUser(email, passwordHash, 'admin');
}

async function promoteUser(userId, role, workspaceId) {
    const user = await userRepository.updateRole(userId, role, workspaceId);
    if (!user) {
        const error = new Error('User not found');
        error.status = 404;
        throw error;
    }

    return user;
}

async function login(email, password) {
    if (typeof email !== 'string' || typeof password !== 'string' || blockedAccount(email)) {
        throw Object.assign(new Error('Invalid email or password'), { status: 401 });
    }
    // 1. Find user
    const user = await userRepository.findByEmail(email);
    if (!user || user.email.endsWith('@demo.invalid') || Buffer.byteLength(password) > 72) {
        const error = new Error('Invalid email or password');
        error.status = 401; // Unauthorized
        throw error;
    }

    // 2. Compare passwords
    const isValidPassword = await bcrypt.compare(password, user.password_hash);
    if (!isValidPassword) {
        const error = new Error('Invalid email or password');
        error.status = 401; // Unauthorized
        throw error;
    }

    return { id: user.id, email: user.email, role: user.role };
}

module.exports = {
    register,
    login,
    promoteUser
};