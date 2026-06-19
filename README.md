# HRM Pro - Human Resource Management System

A comprehensive web-based HR management system with secure login, employee management, attendance tracking, leave management, department organization, and reporting capabilities.

## Features

- **Secure Login System** - JWT-based authentication with role-based access control (admin, hr, manager, employee)
- **Employee Management** - CRUD operations for employee records
- **Attendance Tracking** - Daily check-in/check-out with status tracking
- **Leave Management** - Leave requests, approvals, and balance tracking
- **Department Management** - Department creation and employee assignment
- **Reports Engine** - Generate attendance, leave, employee, and department reports

## Installation

1. Install Node.js if it is not already installed, then open this project folder in Command Prompt or PowerShell:
```bash
cd "C:\Users\RAZAK\Desktop\HRM website"
```

2. Install dependencies if needed:
```bash
npm install
```

3. Start the Node.js server:
```bash
node server.js
```

For production, set these environment variables before startup:
```bash
set JWT_SECRET=your-long-random-secret
set ADMIN_PASSWORD=your-strong-admin-password
```

Or double-click:
```bash
run_server.bat
```

4. Open the website in your browser:
```text
http://localhost:3000
```

## Default Credentials

Email: `admin@hrmsystem.com`

For local development only, the password defaults to `admin123` when `ADMIN_PASSWORD` is not set. In production, set a strong `ADMIN_PASSWORD` before first startup and keep it out of documentation.

## Project Structure

```
/
├── login.html      # Login page
├── login.js         # Login logic
├── dashboard.html   # Main dashboard
├── dashboard.js     # Dashboard functionality
├── server.js        # Node.js backend server
├── init.sql         # Database schema reference
├── style.css        # Styles
└── run_server.bat   # Windows launcher
```

## API Endpoints

### Auth
- `POST /api/auth/login` - User login
- `POST /api/auth/logout` - User logout

### Employees
- `GET /api/employees` - Get all employees
- `POST /api/employees` - Create employee
- `PUT /api/employees/:id` - Update employee
- `DELETE /api/employees/:id` - Deactivate employee

### Departments
- `GET /api/departments` - Get all departments
- `POST /api/departments` - Create department

### Attendance
- `GET /api/attendance` - Get attendance records
- `POST /api/attendance` - Record attendance

### Leaves
- `GET /api/leaves` - Get leave requests
- `POST /api/leaves` - Submit leave request
- `PUT /api/leaves/:id/:action` - Approve/reject leave

### Reports
- `POST /api/reports/generate` - Generate report