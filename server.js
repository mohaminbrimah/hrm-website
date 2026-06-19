const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const helmet = require('helmet');
const path = require('path');
const fs = require('fs');
const fsp = require('fs').promises;
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || (process.env.NODE_ENV === 'production' ? null : 'dev-secret-change-me');
const ROOT_DIR = __dirname;
const DB_PATH = path.join(ROOT_DIR, 'hrm.db');
const REPORTS_DIR = path.join(ROOT_DIR, 'reports');
const PUBLIC_ASSET_FILES = ['style.css', 'login.js', 'dashboard.js'];
const DEFAULT_ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@hrmsystem.com';
const DEFAULT_ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || (process.env.NODE_ENV === 'production' ? null : 'admin123');

const leaveTypes = [
    { name: 'Annual Leave', code: 'ANNUAL', max_days: 20, description: 'Annual leave entitlement' },
    { name: 'Sick Leave', code: 'SICK', max_days: 5, description: 'Sick leave entitlement' },
    { name: 'Personal Leave', code: 'PERSONAL', max_days: 12, description: 'Personal leave entitlement' }
];

const departments = [
    { name: 'Human Resources', code: 'HR', description: 'HR Department' },
    { name: 'Engineering', code: 'ENG', description: 'Engineering Department' },
    { name: 'Marketing', code: 'MKT', description: 'Marketing Department' },
    { name: 'Design', code: 'DSN', description: 'Design Department' },
    { name: 'Sales', code: 'SAL', description: 'Sales Department' }
];

const sampleEmployees = [
    { employee_id: 'EMP001', first_name: 'Alice', last_name: 'Smith', email: 'alice@hrmsystem.com', phone: '+1 555 0101', department_code: 'ENG', position: 'Senior Software Engineer', hire_date: '2021-01-15', salary: 95000 },
    { employee_id: 'EMP002', first_name: 'Mark', last_name: 'Rivera', email: 'mark@hrmsystem.com', phone: '+1 555 0102', department_code: 'MKT', position: 'Product Manager', hire_date: '2019-03-22', salary: 90000 },
    { employee_id: 'EMP003', first_name: 'Sarah', last_name: 'Jenkins', email: 'sarah@hrmsystem.com', phone: '+1 555 0103', department_code: 'DSN', position: 'UX/UI Designer', hire_date: '2022-11-01', salary: 82000 },
    { employee_id: 'EMP004', first_name: 'David', last_name: 'Chen', email: 'david@hrmsystem.com', phone: '+1 555 0104', department_code: 'MKT', position: 'Marketing Director', hire_date: '2023-10-08', salary: 105000 },
    { employee_id: 'EMP005', first_name: 'Emily', last_name: 'Carter', email: 'emily@hrmsystem.com', phone: '+1 555 0105', department_code: 'HR', position: 'HR Specialist', hire_date: '2020-02-10', salary: 76000 }
];

const db = new sqlite3.Database(DB_PATH, (err) => {
    if (err) {
        console.error('Database connection error:', err);
    } else {
        console.log('Connected to SQLite database');
    }
});

db.on('error', (err) => console.error('Database error:', err));

function dbRun(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.run(sql, params, function(err) {
            if (err) reject(err);
            else resolve(this);
        });
    });
}

function dbGet(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.get(sql, params, (err, row) => {
            if (err) reject(err);
            else resolve(row);
        });
    });
}

function dbAll(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.all(sql, params, (err, rows) => {
            if (err) reject(err);
            else resolve(rows);
        });
    });
}

const asyncHandler = (handler) => (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
};

function requireProductionSecrets() {
    if (process.env.NODE_ENV === 'production') {
        const missing = [];
        if (!JWT_SECRET) missing.push('JWT_SECRET');
        if (!DEFAULT_ADMIN_PASSWORD) missing.push('ADMIN_PASSWORD');
        if (missing.length) {
            console.error(`Missing required environment variables: ${missing.join(', ')}`);
            process.exit(1);
        }
    }
}

requireProductionSecrets();

function isValidDateString(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false;
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function requireLeaveValidation(employee, leaveType, startDate, endDate, daysCount) {
    if (!employee) return 'Employee not found';
    if (employee.status !== 'active') return 'Employee is not active';
    if (!leaveType || leaveType.is_active !== 1) return 'Leave type is not available';
    if (!isValidDateString(startDate) || !isValidDateString(endDate)) return 'Invalid leave dates';
    if (new Date(`${startDate}T00:00:00`) > new Date(`${endDate}T00:00:00`)) return 'Leave start date must be before end date';
    if (!Number.isFinite(Number(daysCount)) || Number(daysCount) <= 0) return 'Leave days must be greater than zero';
    return '';
}

function isLegacyPasswordHash(hash) {
    if (typeof hash !== 'string') return false;
    const [salt, digest] = hash.split(':');
    return /^[a-fA-F0-9]{32}$/.test(salt || '') && /^[a-fA-F0-9]{64}$/.test(digest || '');
}

function pbkdf2Verify(password, salt, digest) {
    return new Promise((resolve, reject) => {
        crypto.pbkdf2(password, salt, 200000, 32, 'sha256', (err, derivedKey) => {
            if (err) return reject(err);
            const check = derivedKey.toString('hex');
            try {
                resolve(crypto.timingSafeEqual(Buffer.from(check, 'hex'), Buffer.from(digest, 'hex')));
            } catch {
                resolve(false);
            }
        });
    });
}

async function verifyPassword(password, storedHash) {
    if (isLegacyPasswordHash(storedHash)) {
        const [salt, digest] = storedHash.split(':');
        return pbkdf2Verify(password, salt, digest);
    }

    return bcrypt.compare(password, storedHash);
}

async function initDatabase() {
    await dbRun('PRAGMA foreign_keys = ON');

    await dbRun(`CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT DEFAULT 'employee',
        employee_id INTEGER UNIQUE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        last_login TIMESTAMP,
        is_active INTEGER DEFAULT 1
    )`);

    await dbRun(`CREATE TABLE IF NOT EXISTS employees (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        employee_id TEXT UNIQUE NOT NULL,
        first_name TEXT NOT NULL,
        last_name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        phone TEXT,
        address TEXT,
        department_id INTEGER,
        position TEXT,
        hire_date DATE NOT NULL,
        termination_date DATE,
        salary REAL,
        status TEXT DEFAULT 'active',
        manager_id INTEGER,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`);

    await dbRun(`CREATE TABLE IF NOT EXISTS departments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT UNIQUE NOT NULL,
        code TEXT UNIQUE NOT NULL,
        description TEXT,
        head_id INTEGER,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`);

    await dbRun(`CREATE TABLE IF NOT EXISTS attendance (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        employee_id INTEGER NOT NULL,
        date DATE NOT NULL,
        check_in TEXT,
        check_out TEXT,
        status TEXT DEFAULT 'present',
        notes TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(employee_id, date)
    )`);

    await dbRun(`CREATE TABLE IF NOT EXISTS leave_types (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        code TEXT UNIQUE NOT NULL,
        max_days INTEGER DEFAULT 0,
        is_active INTEGER DEFAULT 1,
        description TEXT
    )`);

    await dbRun(`CREATE TABLE IF NOT EXISTS leave_balances (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        employee_id INTEGER NOT NULL,
        leave_type_id INTEGER NOT NULL,
        allocated_days INTEGER DEFAULT 0,
        used_days INTEGER DEFAULT 0,
        remaining_days INTEGER DEFAULT 0,
        year INTEGER NOT NULL,
        FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
        FOREIGN KEY (leave_type_id) REFERENCES leave_types(id),
        UNIQUE(employee_id, leave_type_id, year)
    )`);

    await dbRun(`CREATE TABLE IF NOT EXISTS leave_requests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        employee_id INTEGER NOT NULL,
        leave_type_id INTEGER NOT NULL,
        start_date DATE NOT NULL,
        end_date DATE NOT NULL,
        days_count REAL NOT NULL,
        status TEXT DEFAULT 'pending',
        reason TEXT,
        approved_by INTEGER,
        approved_at TIMESTAMP,
        rejection_reason TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (employee_id) REFERENCES employees(id),
        FOREIGN KEY (leave_type_id) REFERENCES leave_types(id),
        FOREIGN KEY (approved_by) REFERENCES users(id)
    )`);

    await dbRun(`CREATE TABLE IF NOT EXISTS reports (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        type TEXT NOT NULL,
        parameters TEXT,
        generated_by INTEGER NOT NULL,
        file_path TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (generated_by) REFERENCES users(id)
    )`);

    await dbRun(`CREATE TABLE IF NOT EXISTS company_settings (
        "key" TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`);

    await dbRun('CREATE INDEX IF NOT EXISTS idx_attendance_date ON attendance(date)');
    await dbRun('CREATE INDEX IF NOT EXISTS idx_attendance_employee_date ON attendance(employee_id, date)');
    await dbRun('CREATE INDEX IF NOT EXISTS idx_leave_requests_status ON leave_requests(status)');
    await dbRun('CREATE INDEX IF NOT EXISTS idx_leave_requests_employee ON leave_requests(employee_id)');
    await dbRun('CREATE INDEX IF NOT EXISTS idx_leave_requests_dates ON leave_requests(start_date, end_date)');
    await dbRun('CREATE INDEX IF NOT EXISTS idx_leave_balances_year_employee ON leave_balances(year, employee_id)');
    await dbRun('CREATE INDEX IF NOT EXISTS idx_employees_department_status ON employees(department_id, status)');

    await seedDefaults();
}

async function seedDefaults() {
    for (const leaveType of leaveTypes) {
        const existing = await dbGet('SELECT id FROM leave_types WHERE code = ?', [leaveType.code]);
        if (!existing) {
            await dbRun('INSERT INTO leave_types (name, code, max_days, description) VALUES (?, ?, ?, ?)',
                [leaveType.name, leaveType.code, leaveType.max_days, leaveType.description]);
        }
    }

    const admin = await dbGet('SELECT id, password_hash FROM users WHERE email = ?', [DEFAULT_ADMIN_EMAIL]);
    if (!admin) {
        if (!DEFAULT_ADMIN_PASSWORD) {
            throw new Error('ADMIN_PASSWORD is required when creating the default admin user');
        }
        await dbRun('INSERT INTO users (email, password_hash, role) VALUES (?, ?, ?)',
            [DEFAULT_ADMIN_EMAIL, await bcrypt.hash(DEFAULT_ADMIN_PASSWORD, 10), 'admin']);
    }

    for (const department of departments) {
        const existing = await dbGet('SELECT id FROM departments WHERE code = ?', [department.code]);
        if (!existing) {
            await dbRun('INSERT INTO departments (name, code, description) VALUES (?, ?, ?)',
                [department.name, department.code, department.description]);
        }
    }

    const departmentRows = await dbAll('SELECT id, code FROM departments');
    const departmentIds = Object.fromEntries(departmentRows.map(row => [row.code, row.id]));

    for (const employee of sampleEmployees) {
        const existing = await dbGet('SELECT id FROM employees WHERE employee_id = ?', [employee.employee_id]);
        if (!existing) {
            await dbRun(`INSERT INTO employees 
                (employee_id, first_name, last_name, email, phone, department_id, position, hire_date, salary, status)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
                employee.employee_id,
                employee.first_name,
                employee.last_name,
                employee.email,
                employee.phone,
                departmentIds[employee.department_code],
                employee.position,
                employee.hire_date,
                employee.salary,
                'active'
            ]);
        }
    }

    const employees = await dbAll('SELECT id FROM employees');
    const leaveTypeRows = await dbAll('SELECT id, code FROM leave_types');
    const allocations = Object.fromEntries(leaveTypes.map(type => [type.code, type.max_days]));
    const currentYear = new Date().getFullYear();

    for (const employee of employees) {
        for (const leaveType of leaveTypeRows) {
            await dbRun(`INSERT OR IGNORE INTO leave_balances 
                (employee_id, leave_type_id, allocated_days, used_days, remaining_days, year)
                VALUES (?, ?, ?, ?, ?, ?)`, [
                employee.id,
                leaveType.id,
                allocations[leaveType.code] || 0,
                0,
                allocations[leaveType.code] || 0,
                currentYear
            ]);
        }
    }

    const today = new Date().toISOString().split('T')[0];
    for (const [index, employee] of employees.entries()) {
        const status = index % 5 === 0 ? 'late' : 'present';
        await dbRun(`INSERT OR IGNORE INTO attendance (employee_id, date, check_in, check_out, status, notes)
            VALUES (?, ?, ?, ?, ?, ?)`, [employee.id, today, '09:00', '17:30', status, 'Automated sample attendance']);
    }

    const pendingLeave = await dbGet("SELECT id FROM leave_requests WHERE status = 'pending'");
    if (!pendingLeave && employees.length >= 2) {
        const annualLeave = await dbGet('SELECT id FROM leave_types WHERE code = ?', ['ANNUAL']);
        if (annualLeave) {
            const endDate = new Date();
            endDate.setDate(endDate.getDate() + 2);
            await dbRun(`INSERT INTO leave_requests (employee_id, leave_type_id, start_date, end_date, days_count, status, reason)
                VALUES (?, ?, ?, ?, ?, ?, ?)`, [
                employees[0].id,
                annualLeave.id,
                today,
                endDate.toISOString().split('T')[0],
                3,
                'pending',
                'Sample pending leave request'
            ]);
        }
    }

    await dbRun(`INSERT OR IGNORE INTO company_settings ("key", value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)`, ['company_name', 'Acme Corporation']);
    await dbRun(`INSERT OR IGNORE INTO company_settings ("key", value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)`, ['leave_year_start', 'January']);
}

const authenticateToken = async (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : authHeader;

    if (!token) return res.sendStatus(401);

    jwt.verify(token, JWT_SECRET, async (err, payload) => {
        if (err) return res.sendStatus(403);

        try {
            const user = await dbGet(`SELECT id, email, role, employee_id, is_active
                FROM users
                WHERE id = ?`, [payload.id]);
            if (!user || user.is_active !== 1) return res.sendStatus(403);

            const employee = user.employee_id ? await dbGet('SELECT first_name, last_name FROM employees WHERE id = ?', [user.employee_id]) : null;
            req.user = {
                ...payload,
                id: user.id,
                email: user.email,
                role: user.role,
                employee_id: user.employee_id ?? payload.employee_id,
                name: employee ? `${employee.first_name} ${employee.last_name}` : user.email
            };
            next();
        } catch {
            res.sendStatus(403);
        }
    });
};

const authorizeRole = (roles) => {
    return (req, res, next) => {
        if (!roles.includes(req.user.role)) {
            return res.status(403).json({ error: 'Access denied' });
        }
        next();
    };
};

app.use(express.json());
app.use(cors());
app.use(helmet());

app.post('/api/auth/login', asyncHandler(async (req, res) => {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = req.body.password || '';
    const user = await dbGet('SELECT * FROM users WHERE email = ? AND is_active = 1', [email]);

    if (!user) {
        return res.status(401).json({ error: 'Invalid credentials' });
    }

    let matches = false;
    try {
        matches = await verifyPassword(password, user.password_hash);
    } catch {
        matches = false;
    }

    if (!matches) {
        return res.status(401).json({ error: 'Invalid credentials' });
    }

    const token = jwt.sign({ id: user.id, email: user.email, role: user.role, employee_id: user.employee_id }, JWT_SECRET, { expiresIn: '24h' });
    await dbRun('UPDATE users SET last_login = CURRENT_TIMESTAMP WHERE id = ?', [user.id]);

    if (isLegacyPasswordHash(user.password_hash)) {
        await dbRun('UPDATE users SET password_hash = ? WHERE id = ?', [await bcrypt.hash(password, 10), user.id]);
    }

    const employee = user.employee_id ? await dbGet('SELECT * FROM employees WHERE id = ?', [user.employee_id]) : null;

    res.json({
        token,
        user: {
            id: user.id,
            email: user.email,
            role: user.role,
            employee_id: user.employee_id,
            name: employee ? `${employee.first_name} ${employee.last_name}` : email
        }
    });
}));

app.get('/api/auth/verify', authenticateToken, (req, res) => {
    res.json({ user: req.user });
});

app.post('/api/auth/logout', authenticateToken, (req, res) => {
    res.json({ message: 'Logged out successfully' });
});

app.get('/api/employees', authenticateToken, asyncHandler(async (req, res) => {
    if (req.user.role === 'employee') {
        const row = await dbGet(`SELECT e.*, d.name as department_name FROM employees e 
            LEFT JOIN departments d ON e.department_id = d.id
            WHERE e.id = ?
            ORDER BY e.id`, [req.user.employee_id]);
        return res.json(row ? [row] : []);
    }

    const rows = await dbAll(`SELECT e.*, d.name as department_name FROM employees e 
        LEFT JOIN departments d ON e.department_id = d.id
        ORDER BY e.id`);
    res.json(rows);
}));

app.get('/api/employees/:id', authenticateToken, asyncHandler(async (req, res) => {
    const query = req.user.role === 'employee'
        ? `SELECT e.*, d.name AS department_name FROM employees e LEFT JOIN departments d ON e.department_id = d.id WHERE e.id = ? AND e.id = ?`
        : `SELECT e.*, d.name AS department_name FROM employees e LEFT JOIN departments d ON e.department_id = d.id WHERE e.id = ?`;
    const row = await dbGet(query, req.user.role === 'employee' ? [req.params.id, req.user.employee_id] : [req.params.id]);

    if (!row) return res.status(404).json({ error: 'Employee not found' });
    res.json(row);
}));

app.post('/api/employees', authenticateToken, authorizeRole(['admin', 'hr']), asyncHandler(async (req, res) => {
    const { employee_id, first_name, last_name, email, phone, address, department_id, position, hire_date, salary } = req.body;
    const result = await dbRun(`INSERT INTO employees (employee_id, first_name, last_name, email, phone, address, department_id, position, hire_date, salary, status) 
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
        employee_id,
        first_name,
        last_name,
        email,
        phone,
        address,
        department_id || null,
        position,
        hire_date,
        salary,
        'active'
    ]);
    res.json({ id: result.lastID, message: 'Employee created' });
}));

app.put('/api/employees/:id', authenticateToken, authorizeRole(['admin', 'hr']), asyncHandler(async (req, res) => {
    const { employee_id, first_name, last_name, email, phone, address, department_id, position, hire_date, salary, status } = req.body;
    await dbRun(`UPDATE employees SET employee_id = ?, first_name = ?, last_name = ?, email = ?, phone = ?, address = ?, 
        department_id = ?, position = ?, hire_date = ?, salary = ?, status = ?, updated_at = CURRENT_TIMESTAMP 
        WHERE id = ?`, [
        employee_id,
        first_name,
        last_name,
        email,
        phone,
        address,
        department_id || null,
        position,
        hire_date,
        salary,
        status,
        req.params.id
    ]);
    res.json({ message: 'Employee updated' });
}));

app.delete('/api/employees/:id', authenticateToken, authorizeRole(['admin', 'hr']), asyncHandler(async (req, res) => {
    const result = await dbRun('UPDATE employees SET status = ?, termination_date = date("now"), updated_at = CURRENT_TIMESTAMP WHERE id = ?', ['inactive', req.params.id]);
    if (result.changes === 0) return res.status(404).json({ error: 'Employee not found' });
    res.json({ message: 'Employee deactivated' });
}));

app.get('/api/departments', authenticateToken, asyncHandler(async (req, res) => {
    const rows = await dbAll(`SELECT d.*, 
        (SELECT COUNT(*) FROM employees e WHERE e.department_id = d.id AND e.status = 'active') as employee_count,
        (SELECT e.first_name || ' ' || e.last_name FROM employees e WHERE e.id = d.head_id) as head_name
        FROM departments d
        ORDER BY d.id`);
    res.json(rows);
}));

app.get('/api/departments/:id', authenticateToken, asyncHandler(async (req, res) => {
    const row = await dbGet(`SELECT d.*, 
        (SELECT COUNT(*) FROM employees e WHERE e.department_id = d.id AND e.status = 'active') AS employee_count,
        (SELECT e.first_name || ' ' || e.last_name FROM employees e WHERE e.id = d.head_id) AS head_name
        FROM departments d
        WHERE d.id = ?`, [req.params.id]);

    if (!row) return res.status(404).json({ error: 'Department not found' });
    res.json(row);
}));

app.post('/api/departments', authenticateToken, authorizeRole(['admin', 'hr']), asyncHandler(async (req, res) => {
    const { name, code, description, head_id } = req.body;
    const result = await dbRun('INSERT INTO departments (name, code, description, head_id) VALUES (?, ?, ?, ?)',
        [name, code, description, head_id || null]);
    res.json({ id: result.lastID, message: 'Department created' });
}));

app.put('/api/departments/:id', authenticateToken, authorizeRole(['admin', 'hr']), asyncHandler(async (req, res) => {
    const { name, code, description, head_id } = req.body;
    await dbRun(`UPDATE departments
        SET name = ?, code = ?, description = ?, head_id = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?`, [name, code, description, head_id || null, req.params.id]);
    res.json({ message: 'Department updated' });
}));

app.delete('/api/departments/:id', authenticateToken, authorizeRole(['admin', 'hr']), asyncHandler(async (req, res) => {
    await dbRun('UPDATE employees SET department_id = NULL WHERE department_id = ?', [req.params.id]);
    await dbRun('DELETE FROM departments WHERE id = ?', [req.params.id]);
    res.json({ message: 'Department deleted' });
}));

app.get('/api/attendance', authenticateToken, asyncHandler(async (req, res) => {
    const { date } = req.query;
    let query;
    let params;

    if (req.user.role === 'employee') {
        query = date
            ? `SELECT a.*, e.first_name || ' ' || e.last_name as employee_name FROM attendance a JOIN employees e ON a.employee_id = e.id WHERE a.employee_id = ? AND a.date = ? ORDER BY a.date DESC`
            : `SELECT a.*, e.first_name || ' ' || e.last_name as employee_name FROM attendance a JOIN employees e ON a.employee_id = e.id WHERE a.employee_id = ? ORDER BY a.date DESC`;
        params = date ? [req.user.employee_id, date] : [req.user.employee_id];
    } else {
        query = date
            ? `SELECT a.*, e.first_name || ' ' || e.last_name as employee_name FROM attendance a JOIN employees e ON a.employee_id = e.id WHERE a.date = ? ORDER BY a.date DESC`
            : `SELECT a.*, e.first_name || ' ' || e.last_name as employee_name FROM attendance a JOIN employees e ON a.employee_id = e.id ORDER BY a.date DESC`;
        params = date ? [date] : [];
    }

    const rows = await dbAll(query, params);
    res.json(rows);
}));

app.get('/api/attendance/:id', authenticateToken, asyncHandler(async (req, res) => {
    const query = req.user.role === 'employee'
        ? `SELECT a.*, e.first_name || ' ' || e.last_name AS employee_name FROM attendance a JOIN employees e ON a.employee_id = e.id WHERE a.id = ? AND a.employee_id = ?`
        : `SELECT a.*, e.first_name || ' ' || e.last_name AS employee_name FROM attendance a JOIN employees e ON a.employee_id = e.id WHERE a.id = ?`;
    const row = await dbGet(query, req.user.role === 'employee' ? [req.params.id, req.user.employee_id] : [req.params.id]);

    if (!row) return res.status(404).json({ error: 'Attendance record not found' });
    res.json(row);
}));

app.post('/api/attendance', authenticateToken, authorizeRole(['admin', 'hr', 'manager']), asyncHandler(async (req, res) => {
    const { employee_id, date, check_in, check_out, status, notes } = req.body;
    const result = await dbRun(`INSERT OR REPLACE INTO attendance (employee_id, date, check_in, check_out, status, notes) 
        VALUES (?, ?, ?, ?, ?, ?)`, [employee_id, date, check_in, check_out, status, notes]);
    res.json({ id: result.lastID, message: 'Attendance recorded' });
}));

app.put('/api/attendance/:id', authenticateToken, authorizeRole(['admin', 'hr', 'manager']), asyncHandler(async (req, res) => {
    const { employee_id, date, check_in, check_out, status, notes } = req.body;
    await dbRun(`UPDATE attendance
        SET employee_id = ?, date = ?, check_in = ?, check_out = ?, status = ?, notes = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?`, [
        employee_id,
        date,
        check_in || null,
        check_out || null,
        status || 'present',
        notes,
        req.params.id
    ]);
    res.json({ message: 'Attendance updated' });
}));

app.get('/api/leaves', authenticateToken, asyncHandler(async (req, res) => {
    const { status } = req.query;
    const employeeFilter = req.user.role === 'employee' ? ' AND lr.employee_id = ?' : '';
    const query = status
        ? `SELECT lr.*, e.first_name || ' ' || e.last_name as employee_name, lt.name as leave_type FROM leave_requests lr JOIN employees e ON lr.employee_id = e.id JOIN leave_types lt ON lr.leave_type_id = lt.id WHERE lr.status = ?${employeeFilter} ORDER BY lr.created_at DESC`
        : `SELECT lr.*, e.first_name || ' ' || e.last_name as employee_name, lt.name as leave_type FROM leave_requests lr JOIN employees e ON lr.employee_id = e.id JOIN leave_types lt ON lr.leave_type_id = lt.id WHERE 1 = 1${employeeFilter} ORDER BY lr.created_at DESC`;
    const rows = await dbAll(query, req.user.role === 'employee' ? (status ? [status, req.user.employee_id] : [req.user.employee_id]) : (status ? [status] : []));

    res.json(rows);
}));

app.post('/api/leaves', authenticateToken, asyncHandler(async (req, res) => {
    const { employee_id, leave_type_id, start_date, end_date, days_count, reason } = req.body;

    if (req.user.role === 'employee' && String(employee_id) !== String(req.user.employee_id)) {
        return res.status(403).json({ error: 'Employees can only request leave for themselves' });
    }

    const employee = await dbGet('SELECT id, status FROM employees WHERE id = ?', [employee_id]);
    const leaveType = await dbGet('SELECT id FROM leave_types WHERE id = ? AND is_active = 1', [leave_type_id]);
    const validationError = requireLeaveValidation(employee, leaveType, start_date, end_date, days_count);
    if (validationError) return res.status(400).json({ error: validationError });

    const currentYear = new Date(start_date).getFullYear();
    const balance = await dbGet(`SELECT remaining_days FROM leave_balances
        WHERE employee_id = ? AND leave_type_id = ? AND year = ?`, [employee_id, leave_type_id, currentYear]);

    if (!balance || balance.remaining_days < Number(days_count)) {
        return res.status(400).json({ error: 'Insufficient leave balance' });
    }

    const overlap = await dbGet(`SELECT id FROM leave_requests
        WHERE employee_id = ? AND leave_type_id = ? AND status IN ('pending', 'approved')
        AND ((start_date BETWEEN ? AND ?) OR (end_date BETWEEN ? AND ?) OR (? BETWEEN start_date AND end_date) OR (? BETWEEN start_date AND end_date))`, [
        employee_id,
        leave_type_id,
        start_date,
        end_date,
        start_date,
        end_date,
        start_date,
        end_date
    ]);

    if (overlap) return res.status(400).json({ error: 'Leave request overlaps with an existing pending or approved request' });

    const result = await dbRun(`INSERT INTO leave_requests (employee_id, leave_type_id, start_date, end_date, days_count, status, reason) 
        VALUES (?, ?, ?, ?, ?, ?, ?)`, [employee_id, leave_type_id, start_date, end_date, days_count, 'pending', reason]);
    res.json({ id: result.lastID, message: 'Leave request submitted' });
}));

app.put('/api/leaves/:id/:action', authenticateToken, authorizeRole(['admin', 'hr', 'manager']), asyncHandler(async (req, res) => {
    const { rejection_reason } = req.body;
    const request = await dbGet('SELECT * FROM leave_requests WHERE id = ?', [req.params.id]);

    if (!request) return res.status(404).json({ error: 'Leave request not found' });

    if (req.params.action === 'approve') {
        if (request.status !== 'pending') return res.status(400).json({ error: 'Only pending leave requests can be approved' });

        await dbRun(`UPDATE leave_requests SET status = 'approved', approved_by = ?, approved_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [req.user.id, req.params.id]);
        await dbRun(`UPDATE leave_balances
            SET used_days = used_days + ?, remaining_days = remaining_days - ?, updated_at = CURRENT_TIMESTAMP
            WHERE employee_id = ? AND leave_type_id = ? AND year = ?`, [
            request.days_count,
            request.days_count,
            request.employee_id,
            request.leave_type_id,
            new Date(request.start_date).getFullYear()
        ]);
        return res.json({ message: 'Leave approved' });
    }

    if (req.params.action === 'reject') {
        if (request.status !== 'pending') return res.status(400).json({ error: 'Only pending leave requests can be rejected' });

        await dbRun(`UPDATE leave_requests SET status = 'rejected', rejection_reason = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [rejection_reason || '', req.params.id]);
        return res.json({ message: 'Leave rejected' });
    }

    res.status(400).json({ error: 'Invalid action' });
}));

app.get('/api/leave-balances', authenticateToken, asyncHandler(async (req, res) => {
    const currentYear = new Date().getFullYear();
    const query = req.user.role === 'employee'
        ? `SELECT lb.*, e.first_name || ' ' || e.last_name as employee_name, lt.name as leave_type
            FROM leave_balances lb
            JOIN employees e ON lb.employee_id = e.id
            JOIN leave_types lt ON lb.leave_type_id = lt.id
            WHERE lb.year = ? AND lb.employee_id = ?`
        : `SELECT lb.*, e.first_name || ' ' || e.last_name as employee_name, lt.name as leave_type
            FROM leave_balances lb
            JOIN employees e ON lb.employee_id = e.id
            JOIN leave_types lt ON lb.leave_type_id = lt.id
            WHERE lb.year = ?`;
    const rows = await dbAll(query, req.user.role === 'employee' ? [currentYear, req.user.employee_id] : [currentYear]);
    res.json(rows);
}));

app.get('/api/leave-types', authenticateToken, asyncHandler(async (req, res) => {
    const rows = await dbAll('SELECT * FROM leave_types WHERE is_active = 1 ORDER BY id');
    res.json(rows);
}));

app.get('/api/settings', authenticateToken, asyncHandler(async (req, res) => {
    const rows = await dbAll('SELECT "key", value FROM company_settings');
    const settings = Object.fromEntries(rows.map(row => [row.key, row.value]));

    res.json({
        companyName: settings.company_name || 'Acme Corporation',
        leaveYearStart: settings.leave_year_start || 'January',
        accountName: req.user.name,
        accountEmail: req.user.email
    });
}));

app.put('/api/settings', authenticateToken, authorizeRole(['admin', 'hr']), asyncHandler(async (req, res) => {
    const companyName = String(req.body.companyName || '').trim();
    const leaveYearStart = String(req.body.leaveYearStart || '').trim();

    if (!companyName || !leaveYearStart) {
        return res.status(400).json({ error: 'Company name and leave year start are required' });
    }

    await dbRun(`INSERT INTO company_settings ("key", value, updated_at)
        VALUES ('company_name', ?, CURRENT_TIMESTAMP)
        ON CONFLICT("key") DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP`, [companyName]);

    await dbRun(`INSERT INTO company_settings ("key", value, updated_at)
        VALUES ('leave_year_start', ?, CURRENT_TIMESTAMP)
        ON CONFLICT("key") DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP`, [leaveYearStart]);

    res.json({ message: 'Company settings updated' });
}));

app.post('/api/reports/generate', authenticateToken, authorizeRole(['admin', 'hr']), asyncHandler(async (req, res) => {
    const { type, startDate, endDate, departmentId } = req.body;
    let rows = [];

    if (type === 'attendance') {
        rows = await dbAll(`SELECT a.*, e.first_name || ' ' || e.last_name as employee_name, d.name as department_name
            FROM attendance a
            JOIN employees e ON a.employee_id = e.id
            LEFT JOIN departments d ON e.department_id = d.id
            WHERE a.date BETWEEN ? AND ?`, [startDate, endDate]);
    } else if (type === 'leave') {
        rows = await dbAll(`SELECT lr.*, e.first_name || ' ' || e.last_name as employee_name, lt.name as leave_type
            FROM leave_requests lr
            JOIN employees e ON lr.employee_id = e.id
            JOIN leave_types lt ON lr.leave_type_id = lt.id
            WHERE lr.start_date BETWEEN ? AND ? OR lr.end_date BETWEEN ? AND ?`, [startDate, endDate, startDate, endDate]);
    } else if (type === 'employee') {
        if (departmentId) {
            rows = await dbAll(`SELECT e.*, d.name as department_name FROM employees e LEFT JOIN departments d ON e.department_id = d.id WHERE e.department_id = ?`, [departmentId]);
        } else {
            rows = await dbAll(`SELECT e.*, d.name as department_name FROM employees e LEFT JOIN departments d ON e.department_id = d.id`);
        }
    } else if (type === 'department') {
        rows = await dbAll(`SELECT d.*, 
            (SELECT COUNT(*) FROM employees e WHERE e.department_id = d.id) as employee_count,
            (SELECT e.first_name || ' ' || e.last_name FROM employees e WHERE e.id = d.head_id) as head_name
            FROM departments d`);
    } else {
        return res.status(400).json({ error: 'Invalid report type' });
    }

    fs.mkdirSync(REPORTS_DIR, { recursive: true });
    const fileName = `${type}_report_${Date.now()}.json`;
    const filePath = path.join(REPORTS_DIR, fileName);
    await fsp.writeFile(filePath, JSON.stringify(rows, null, 2));

    const result = await dbRun('INSERT INTO reports (name, type, parameters, generated_by, file_path) VALUES (?, ?, ?, ?, ?)',
        [`${type} Report`, type, JSON.stringify(req.body), req.user.id, fileName]);

    res.json({ id: result.lastID, message: `${type} report generated`, data: rows });
}));

// Serve the dashboard page without requiring the token on the initial HTML request.
// The client-side script will check authentication and redirect to /login.html if needed.
app.get('/dashboard.html', (req, res) => {
    res.sendFile(path.join(ROOT_DIR, 'dashboard.html'));
});

app.get('/', (req, res) => {
    res.sendFile(path.join(ROOT_DIR, 'login.html'));
});

app.get('/login.html', (req, res) => {
    res.sendFile(path.join(ROOT_DIR, 'login.html'));
});

for (const file of PUBLIC_ASSET_FILES) {
    app.get(`/${file}`, (req, res) => {
        res.sendFile(path.join(ROOT_DIR, file));
    });
}

app.use(express.static(path.join(ROOT_DIR, 'public')));

app.use((err, req, res, next) => {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
});

initDatabase()
    .then(() => {
        fs.mkdirSync(REPORTS_DIR, { recursive: true });
        app.listen(PORT, () => {
            console.log(`HRM Pro server running on http://localhost:${PORT}`);
            console.log(`Default admin email: ${DEFAULT_ADMIN_EMAIL}`);
        });
    })
    .catch((err) => {
        console.error('Failed to initialize database:', err);
        process.exit(1);
    });
