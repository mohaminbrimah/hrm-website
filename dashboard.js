const state = {
    token: null,
    user: null,
    employees: [],
    departments: [],
    leaveTypes: [],
    editingEmployeeId: null,
    editingDepartmentId: null,
    editingAttendanceId: null
};

document.addEventListener('DOMContentLoaded', initDashboard);

function initDashboard() {
    state.token = getToken();
    if (!state.token) {
        // Ensure we redirect before any DOM manipulation
        clearAuth();
        window.location.replace('/login.html');
        return;
    }

    bindNavigation();
    bindProfile();
    bindQuickActions();
    bindTabs();
    bindReports();
    bindSettings();
    setupModals();
    renderCurrentUser();
    loadDashboard();
    loadDropdowns();
    loadSettings();
    verifySession();
}

async function verifySession() {
    try {
        const user = await apiFetch('/api/auth/verify');
        if (!user) return;
        state.user = user.user || user;
        storeUser(state.user);
        renderCurrentUser();
    } catch (error) {
        redirectToLogin();
    }
}

function bindNavigation() {
    const navLinks = document.querySelectorAll('.nav-link');
    const views = document.querySelectorAll('.view');
    const pageTitle = document.getElementById('page-title');
    const sidebar = document.querySelector('.sidebar');
    const overlay = document.querySelector('.sidebar-overlay');

    navLinks.forEach(link => {
        link.addEventListener('click', event => {
            event.preventDefault();
            event.stopPropagation();

            const targetId = link.dataset.target;
            if (!targetId) return;

            navLinks.forEach(nav => nav.classList.remove('active'));
            views.forEach(view => view.classList.remove('active'));

            link.classList.add('active');
            const target = document.getElementById(targetId);
            if (target) target.classList.add('active');

            const titles = {
                'dashboard-view': 'Dashboard Overview',
                'employees-view': 'Employee Management',
                'attendance-view': 'Attendance Tracking',
                'leaves-view': 'Leave Management',
                'departments-view': 'Department Management',
                'reports-view': 'Reports & Analytics',
                'settings-view': 'Settings'
            };

            pageTitle.textContent = titles[targetId] || 'Dashboard';

            if (sidebar) sidebar.classList.remove('open');
            if (overlay) overlay.classList.remove('active');

            if (targetId === 'dashboard-view') loadDashboard();
            if (targetId === 'employees-view') loadEmployees();
            if (targetId === 'attendance-view') loadAttendance();
            if (targetId === 'leaves-view') loadLeaves();
            if (targetId === 'departments-view') loadDepartments();
            if (targetId === 'settings-view') loadSettings();
        });
    });

    const mobileMenuBtn = document.getElementById('mobile-menu-toggle');
    if (mobileMenuBtn && sidebar && overlay) {
        mobileMenuBtn.addEventListener('click', () => {
            sidebar.classList.toggle('open');
            overlay.classList.toggle('active');
        });

        overlay.addEventListener('click', () => {
            sidebar.classList.remove('open');
            overlay.classList.remove('active');
        });
    }
}

function bindProfile() {
    const profileBtn = document.getElementById('profile-dropdown-btn');
    const profileDropdown = document.getElementById('profile-dropdown');
    const logoutBtn = document.getElementById('logout-btn');

    profileBtn?.addEventListener('click', event => {
        event.stopPropagation();
        profileDropdown?.classList.toggle('active');
    });

    document.addEventListener('click', () => {
        profileDropdown?.classList.remove('active');
    });

    logoutBtn?.addEventListener('click', async event => {
        event.preventDefault();
        await fetch('/api/auth/logout', {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${state.token}` }
        });
        clearAuth();
        window.location.href = '/login.html';
    });
}

function bindQuickActions() {
    document.getElementById('quick-add-employee')?.addEventListener('click', () => openEmployeeModal());
    document.getElementById('quick-mark-attendance')?.addEventListener('click', () => openAttendanceModal());
    document.getElementById('quick-new-leave')?.addEventListener('click', () => openLeaveModal());

    document.getElementById('add-employee-btn')?.addEventListener('click', () => openEmployeeModal());
    document.getElementById('mark-attendance-btn')?.addEventListener('click', () => openAttendanceModal());
    document.getElementById('add-leave-btn')?.addEventListener('click', () => openLeaveModal());
    document.getElementById('add-department-btn')?.addEventListener('click', () => openDepartmentModal());
}

function bindTabs() {
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.tab-btn').forEach(tab => tab.classList.remove('active'));
            document.querySelectorAll('.tab-content').forEach(tab => tab.classList.remove('active'));
            btn.classList.add('active');
            document.getElementById(`${btn.dataset.tab}-tab`)?.classList.add('active');
        });
    });
}

function bindReports() {
    document.querySelectorAll('.report-card').forEach(card => {
        card.addEventListener('click', () => generateReport(card.dataset.report));
    });
}

function bindSettings() {
    document.getElementById('save-account-settings-btn')?.addEventListener('click', saveAccountSettings);
    document.getElementById('save-company-settings-btn')?.addEventListener('click', submitCompanySettings);
}

function setupModals() {
    document.querySelectorAll('.modal-overlay').forEach(modal => {
        modal.addEventListener('click', event => {
            if (event.target === modal) closeModal(modal);
        });
    });

    document.querySelectorAll('.close-modal, .cancel-modal').forEach(btn => {
        btn.addEventListener('click', () => closeModal(btn.closest('.modal-overlay')));
    });

    document.getElementById('employee-search')?.addEventListener('input', event => {
        const term = event.target.value.toLowerCase();
        document.querySelectorAll('#employee-table tbody tr').forEach(row => {
            row.style.display = row.textContent.toLowerCase().includes(term) ? '' : 'none';
        });
    });

    document.getElementById('attendance-date')?.addEventListener('change', loadAttendance);

    document.getElementById('employee-form')?.addEventListener('submit', submitEmployeeForm);
    document.getElementById('attendance-form')?.addEventListener('submit', submitAttendanceForm);
    document.getElementById('leave-form')?.addEventListener('submit', submitLeaveForm);
    document.getElementById('department-form')?.addEventListener('submit', submitDepartmentForm);
}

async function submitEmployeeForm(event) {
    event.preventDefault();
    const payload = {
        employee_id: document.getElementById('emp-employee-id').value,
        first_name: document.getElementById('emp-first-name').value,
        last_name: document.getElementById('emp-last-name').value,
        email: document.getElementById('emp-email').value,
        phone: document.getElementById('emp-phone').value,
        department_id: document.getElementById('emp-department').value || null,
        position: document.getElementById('emp-position').value,
        hire_date: document.getElementById('emp-hire-date').value,
        salary: document.getElementById('emp-salary').value || null
    };

    const response = state.editingEmployeeId
        ? await apiFetch(`/api/employees/${state.editingEmployeeId}`, {
            method: 'PUT',
            body: JSON.stringify(payload)
        })
        : await apiFetch('/api/employees', {
            method: 'POST',
            body: JSON.stringify(payload)
        });

    if (!response) return;

    closeModal(document.getElementById('employee-modal'));
    state.editingEmployeeId = null;
    document.getElementById('employee-modal-title').textContent = 'Add Employee';
    event.currentTarget.reset();
    loadEmployees();
    loadDropdowns();
}

async function submitAttendanceForm(event) {
    event.preventDefault();
    const payload = {
        employee_id: document.getElementById('att-employee').value,
        date: document.getElementById('att-date').value,
        check_in: document.getElementById('att-check-in').value || null,
        check_out: document.getElementById('att-check-out').value || null,
        status: document.getElementById('att-status').value
    };

    const response = state.editingAttendanceId
        ? await apiFetch(`/api/attendance/${state.editingAttendanceId}`, {
            method: 'PUT',
            body: JSON.stringify(payload)
        })
        : await apiFetch('/api/attendance', {
            method: 'POST',
            body: JSON.stringify(payload)
        });

    if (!response) return;

    closeModal(document.getElementById('attendance-modal'));
    state.editingAttendanceId = null;
    document.getElementById('attendance-modal-title').textContent = 'Mark Attendance';
    event.currentTarget.reset();
    loadAttendance();
}

async function submitLeaveForm(event) {
    event.preventDefault();
    const startDate = new Date(document.getElementById('leave-start').value);
    const endDate = new Date(document.getElementById('leave-end').value);
    const daysCount = Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())
        ? 1
        : Math.ceil(Math.abs(endDate - startDate) / (1000 * 60 * 60 * 24)) + 1;

    const payload = {
        employee_id: document.getElementById('leave-employee').value,
        leave_type_id: document.getElementById('leave-type').value,
        start_date: document.getElementById('leave-start').value,
        end_date: document.getElementById('leave-end').value,
        days_count: daysCount,
        reason: document.getElementById('leave-reason').value
    };

    const response = await apiFetch('/api/leaves', {
        method: 'POST',
        body: JSON.stringify(payload)
    });

    if (!response) return;

    closeModal(document.getElementById('leave-modal'));
    event.currentTarget.reset();
    loadLeaves();
}

async function submitDepartmentForm(event) {
    event.preventDefault();
    const payload = {
        name: document.getElementById('dept-name').value,
        code: document.getElementById('dept-code').value,
        head_id: document.getElementById('dept-head').value || null,
        description: document.getElementById('dept-description').value
    };

    const response = state.editingDepartmentId
        ? await apiFetch(`/api/departments/${state.editingDepartmentId}`, {
            method: 'PUT',
            body: JSON.stringify(payload)
        })
        : await apiFetch('/api/departments', {
            method: 'POST',
            body: JSON.stringify(payload)
        });

    if (!response) return;

    closeModal(document.getElementById('department-modal'));
    state.editingDepartmentId = null;
    document.getElementById('department-modal-title').textContent = 'Add Department';
    event.currentTarget.reset();
    loadDepartments();
    loadDropdowns();
}

async function loadDashboard() {
    const today = new Date().toISOString().split('T')[0];
    const [employees, leaves, departments, attendance] = await Promise.all([
        apiFetch('/api/employees'),
        apiFetch('/api/leaves?status=pending'),
        apiFetch('/api/departments'),
        apiFetch(`/api/attendance?date=${today}`)
    ]);

    if (!employees || !leaves || !departments || !attendance) return;

    state.employees = employees;
    const totalEmployees = document.getElementById('total-employees');
    const pendingLeaves = document.getElementById('pending-leaves');
    const totalDepartments = document.getElementById('total-departments');

    if (totalEmployees) totalEmployees.textContent = employees.length;
    if (pendingLeaves) pendingLeaves.textContent = leaves.length;
    if (totalDepartments) totalDepartments.textContent = departments.length;

    const present = attendance.filter(item => item.status === 'present').length;
    const absent = attendance.filter(item => item.status === 'absent').length;
    const late = attendance.filter(item => item.status === 'late').length;
    const statValues = document.querySelectorAll('.stat-value');
    if (statValues[0]) statValues[0].textContent = present;
    if (statValues[1]) statValues[1].textContent = absent;
    if (statValues[2]) statValues[2].textContent = late;

    const leavesContainer = document.getElementById('recent-leaves');
    if (leavesContainer) {
        leavesContainer.innerHTML = leaves.slice(0, 3).map(item => `
            <div class="request-item">
                <div class="request-details">
                    <div class="request-employee">${escapeHtml(item.employee_name)}</div>
                    <div class="request-meta">
                        <span class="leave-type">${escapeHtml(item.leave_type)}</span>
                        <span class="leave-dates"><i class="fa-regular fa-calendar"></i> ${escapeHtml(item.start_date)} - ${escapeHtml(item.end_date)}</span>
                    </div>
                </div>
                <span class="status-badge ${escapeHtml(item.status)}">${escapeHtml(item.status)}</span>
            </div>
        `).join('');
    }
}

async function loadEmployees() {
    const employees = await apiFetch('/api/employees');
    if (!employees) return;

    state.employees = employees;
    const tbody = document.querySelector('#employee-table tbody');
    if (!tbody) return;

    tbody.innerHTML = employees.map(employee => `
        <tr>
            <td>${escapeHtml(employee.employee_id)}</td>
            <td>
                <div class="employee-name">${escapeHtml(employee.first_name)} ${escapeHtml(employee.last_name)}</div>
            </td>
            <td>${escapeHtml(employee.department_name || 'N/A')}</td>
            <td>${escapeHtml(employee.position || 'N/A')}</td>
            <td>${escapeHtml(employee.hire_date || 'N/A')}</td>
            <td><span class="status-badge ${escapeHtml(employee.status)}">${escapeHtml(employee.status)}</span></td>
            <td>
                <div class="action-btns">
                    <button class="edit-btn" type="button" onclick="editEmployee(${employee.id})"><i class="fa-solid fa-edit"></i></button>
                    <button class="delete-btn" type="button" onclick="deleteEmployee(${employee.id})"><i class="fa-solid fa-trash"></i></button>
                </div>
            </td>
        </tr>
    `).join('');
}

async function loadAttendance() {
    const selectedDate = document.getElementById('attendance-date')?.value;
    const query = selectedDate ? `?date=${selectedDate}` : '';
    const attendance = await apiFetch(`/api/attendance${query}`);
    if (!attendance) return;

    const tbody = document.querySelector('#attendance-table tbody');
    if (!tbody) return;

    tbody.innerHTML = attendance.map(item => `
        <tr>
            <td>${escapeHtml(item.date)}</td>
            <td>${escapeHtml(item.employee_name)}</td>
            <td>${escapeHtml(item.check_in || '-')}</td>
            <td>${escapeHtml(item.check_out || '-')}</td>
            <td><span class="status-badge ${escapeHtml(item.status)}">${escapeHtml(item.status)}</span></td>
            <td>
                <div class="action-btns">
                    <button class="edit-btn" type="button" onclick="editAttendance(${item.id})"><i class="fa-solid fa-edit"></i></button>
                </div>
            </td>
        </tr>
    `).join('');
}

async function loadLeaves() {
    const [leaves] = await Promise.all([
        apiFetch('/api/leaves'),
        loadLeaveBalances()
    ]);

    if (!leaves) return;

    const tbody = document.querySelector('#leave-table tbody');
    if (!tbody) return;

    tbody.innerHTML = leaves.map(item => `
        <tr>
            <td>${escapeHtml(item.employee_name)}</td>
            <td>${escapeHtml(item.leave_type)}</td>
            <td>${escapeHtml(item.start_date)}</td>
            <td>${escapeHtml(item.end_date)}</td>
            <td>${escapeHtml(item.days_count)}</td>
            <td><span class="status-badge ${escapeHtml(item.status)}">${escapeHtml(item.status)}</span></td>
            <td>
                <div class="action-btns">
                    ${item.status === 'pending' ? `
                        <button class="edit-btn" type="button" onclick="approveLeave(${item.id})"><i class="fa-solid fa-check"></i></button>
                        <button class="delete-btn" type="button" onclick="rejectLeave(${item.id})"><i class="fa-solid fa-xmark"></i></button>
                    ` : ''}
                </div>
            </td>
        </tr>
    `).join('');
}

async function loadLeaveBalances() {
    const balances = await apiFetch('/api/leave-balances');
    if (!balances) return;

    const tbody = document.querySelector('#leave-balances-table tbody');
    if (!tbody) return;

    tbody.innerHTML = balances.map(item => `
        <tr>
            <td>${escapeHtml(item.employee_name)}</td>
            <td>${item.leave_type === 'Annual Leave' ? `${item.used_days}/${item.allocated_days}` : '-'}</td>
            <td>${item.leave_type === 'Sick Leave' ? `${item.used_days}/${item.allocated_days}` : '-'}</td>
            <td>${item.leave_type === 'Personal Leave' ? `${item.used_days}/${item.allocated_days}` : '-'}</td>
            <td>${escapeHtml(item.used_days)}</td>
        </tr>
    `).join('');
}

async function loadDepartments() {
    const departments = await apiFetch('/api/departments');
    if (!departments) return;

    state.departments = departments;
    const tbody = document.querySelector('#departments-table tbody');
    if (!tbody) return;

    tbody.innerHTML = departments.map(department => `
        <tr>
            <td>${escapeHtml(department.code)}</td>
            <td>${escapeHtml(department.name)}</td>
            <td>${escapeHtml(department.head_name || 'Not Assigned')}</td>
            <td>${escapeHtml(department.employee_count)}</td>
            <td>
                <div class="action-btns">
                    <button class="edit-btn" type="button" onclick="editDepartment(${department.id})"><i class="fa-solid fa-edit"></i></button>
                    <button class="delete-btn" type="button" onclick="deleteDepartment(${department.id})"><i class="fa-solid fa-trash"></i></button>
                </div>
            </td>
        </tr>
    `).join('');
}

async function loadDropdowns() {
    const [departments, employees, leaveTypes] = await Promise.all([
        apiFetch('/api/departments'),
        apiFetch('/api/employees'),
        apiFetch('/api/leave-types')
    ]);

    if (!departments || !employees || !leaveTypes) return;

    state.departments = departments;
    state.employees = employees;
    state.leaveTypes = leaveTypes;

    const deptSelect = document.getElementById('emp-department');
    if (deptSelect) {
        deptSelect.innerHTML = '<option value="">Select Department</option>' +
            departments.map(department => `<option value="${department.id}">${escapeHtml(department.name)}</option>`).join('');
    }

    const employeeOptions = employees.map(employee => `<option value="${employee.id}">${escapeHtml(`${employee.first_name} ${employee.last_name}`)}</option>`).join('');

    const attEmpSelect = document.getElementById('att-employee');
    if (attEmpSelect) {
        attEmpSelect.innerHTML = '<option value="">Select Employee</option>' + employeeOptions;
    }

    const leaveEmpSelect = document.getElementById('leave-employee');
    if (leaveEmpSelect) {
        leaveEmpSelect.innerHTML = '<option value="">Select Employee</option>' + employeeOptions;
    }

    const leaveTypeSelect = document.getElementById('leave-type');
    if (leaveTypeSelect) {
        leaveTypeSelect.innerHTML = '<option value="">Select Leave Type</option>' +
            leaveTypes.map(type => `<option value="${type.id}">${escapeHtml(type.name)}</option>`).join('');
    }

    const headSelect = document.getElementById('dept-head');
    if (headSelect) {
        headSelect.innerHTML = '<option value="">Select Head (Optional)</option>' + employeeOptions;
    }
}

async function loadSettings() {
    const settings = await apiFetch('/api/settings');
    if (!settings) return;

    const accountName = document.getElementById('settings-name');
    const accountEmail = document.getElementById('settings-email');
    const companyName = document.getElementById('company-name');
    const leaveYearStart = document.getElementById('leave-year-start');

    if (accountName) accountName.value = state.user?.name || settings.accountName || '';
    if (accountEmail) accountEmail.value = state.user?.email || settings.accountEmail || '';
    if (companyName) companyName.value = settings.companyName || 'Acme Corporation';
    if (leaveYearStart) leaveYearStart.value = settings.leaveYearStart || 'January';
}

async function saveAccountSettings() {
    const name = document.getElementById('settings-name')?.value.trim();
    const email = document.getElementById('settings-email')?.value.trim();
    if (!name || !email) {
        showSettingsStatus('account-settings-status', 'Name and email are required', true);
        return;
    }

    state.user = { ...(state.user || {}), name, email };
    storeUser(state.user);
    renderCurrentUser();
    showSettingsStatus('account-settings-status', 'Account settings saved');
}

async function submitCompanySettings() {
    const companyName = document.getElementById('company-name')?.value.trim();
    const leaveYearStart = document.getElementById('leave-year-start')?.value;

    if (!companyName || !leaveYearStart) {
        showSettingsStatus('company-settings-status', 'Company name and leave year start are required', true);
        return;
    }

    const response = await apiFetch('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({ companyName, leaveYearStart })
    });

    if (!response) return;
    showSettingsStatus('company-settings-status', 'Company settings saved');
}

function showSettingsStatus(elementId, message, isError = false) {
    const element = document.getElementById(elementId);
    if (!element) return;
    element.textContent = message;
    element.style.color = isError ? 'var(--danger)' : 'var(--success)';
    setTimeout(() => {
        element.textContent = '';
    }, 4000);
}

function renderCurrentUser() {
    const storedUser = getStoredUser();
    const user = state.user || storedUser;
    const name = user?.name || 'Administrator';
    const initials = user?.name ? user.name.split(' ').map(part => part[0]).join('').substring(0, 2).toUpperCase() : 'AD';

    const nameEl = document.getElementById('user-name');
    const avatarEl = document.getElementById('user-avatar');

    if (nameEl) nameEl.textContent = name;
    if (avatarEl) avatarEl.textContent = initials;
}

function openEmployeeModal() {
    state.editingEmployeeId = null;
    document.getElementById('employee-modal-title').textContent = 'Add Employee';
    document.getElementById('employee-form')?.reset();
    openModal('employee-modal');
}

function openAttendanceModal() {
    state.editingAttendanceId = null;
    document.getElementById('attendance-modal-title').textContent = 'Mark Attendance';
    document.getElementById('attendance-form')?.reset();
    document.getElementById('att-date').value = new Date().toISOString().split('T')[0];
    openModal('attendance-modal');
}

function openLeaveModal() {
    document.getElementById('leave-form')?.reset();
    openModal('leave-modal');
}

function openDepartmentModal() {
    state.editingDepartmentId = null;
    document.getElementById('department-modal-title').textContent = 'Add Department';
    document.getElementById('department-form')?.reset();
    openModal('department-modal');
}

async function editEmployee(id) {
    const employee = await apiFetch(`/api/employees/${id}`);
    if (!employee) return;

    state.editingEmployeeId = id;
    document.getElementById('employee-modal-title').textContent = 'Edit Employee';
    document.getElementById('emp-employee-id').value = employee.employee_id || '';
    document.getElementById('emp-first-name').value = employee.first_name || '';
    document.getElementById('emp-last-name').value = employee.last_name || '';
    document.getElementById('emp-email').value = employee.email || '';
    document.getElementById('emp-phone').value = employee.phone || '';
    document.getElementById('emp-department').value = employee.department_id || '';
    document.getElementById('emp-position').value = employee.position || '';
    document.getElementById('emp-hire-date').value = employee.hire_date || '';
    document.getElementById('emp-salary').value = employee.salary || '';
    openModal('employee-modal');
}

async function editAttendance(id) {
    const attendance = await apiFetch(`/api/attendance/${id}`);
    if (!attendance) return;

    state.editingAttendanceId = id;
    document.getElementById('attendance-modal-title').textContent = 'Edit Attendance';
    document.getElementById('att-date').value = attendance.date || '';
    document.getElementById('att-employee').value = attendance.employee_id || '';
    document.getElementById('att-status').value = attendance.status || 'present';
    document.getElementById('att-check-in').value = attendance.check_in || '';
    document.getElementById('att-check-out').value = attendance.check_out || '';
    openModal('attendance-modal');
}

async function editDepartment(id) {
    const department = await apiFetch(`/api/departments/${id}`);
    if (!department) return;

    state.editingDepartmentId = id;
    document.getElementById('department-modal-title').textContent = 'Edit Department';
    document.getElementById('dept-code').value = department.code || '';
    document.getElementById('dept-name').value = department.name || '';
    document.getElementById('dept-head').value = department.head_id || '';
    document.getElementById('dept-description').value = department.description || '';
    openModal('department-modal');
}

async function deleteEmployee(id) {
    if (!confirm('Deactivate this employee?')) return;
    const response = await apiFetch(`/api/employees/${id}`, { method: 'DELETE' });
    if (response) loadEmployees();
}

async function deleteDepartment(id) {
    if (!confirm('Delete this department?')) return;
    const response = await apiFetch(`/api/departments/${id}`, { method: 'DELETE' });
    if (response) {
        loadDepartments();
        loadDropdowns();
    }
}

async function approveLeave(id) {
    const response = await apiFetch(`/api/leaves/${id}/approve`, { method: 'PUT' });
    if (response) loadLeaves();
}

async function rejectLeave(id) {
    const reason = prompt('Rejection reason:');
    if (!reason) return;

    const response = await apiFetch(`/api/leaves/${id}/reject`, {
        method: 'PUT',
        body: JSON.stringify({ rejection_reason: reason })
    });

    if (response) loadLeaves();
}

async function generateReport(type) {
    const today = new Date();
    const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1).toISOString().split('T')[0];
    const endOfMonth = today.toISOString().split('T')[0];

    const response = await apiFetch('/api/reports/generate', {
        method: 'POST',
        body: JSON.stringify({ type, startDate: startOfMonth, endDate: endOfMonth })
    });

    if (response) alert(`${type} report generated successfully`);
}

function openModal(modalId) {
    const modal = document.getElementById(modalId);
    if (!modal) return;
    modal.classList.add('active');
    document.body.style.overflow = 'hidden';
}

function closeModal(modal) {
    if (!modal) return;
    modal.classList.remove('active');
    document.body.style.overflow = '';
}

async function apiFetch(url, options = {}) {
    const token = state.token || getToken();
    if (!token) {
        redirectToLogin();
        return null;
    }

    const headers = {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        'Authorization': `Bearer ${token}`,
        ...(options.headers || {})
    };

    try {
        const response = await fetch(url, { ...options, headers });
        if (response.status === 401 || response.status === 403) {
            clearAuth();
            redirectToLogin();
            return null;
        }

        if (!response.ok) {
            const error = await response.json().catch(() => ({}));
            throw new Error(error.error || `Request failed with status ${response.status}`);
        }

        return await response.json();
    } catch (error) {
        console.error(error);
        return null;
    }
}

function getToken() {
    return localStorage.getItem('token') || sessionStorage.getItem('token');
}

function getStoredUser() {
    try {
        return JSON.parse(localStorage.getItem('user') || sessionStorage.getItem('user'));
    } catch {
        return null;
    }
}

function storeUser(user) {
    if (!user) return;
    if (localStorage.getItem('token')) {
        localStorage.setItem('user', JSON.stringify(user));
    } else {
        sessionStorage.setItem('user', JSON.stringify(user));
    }
}

function clearAuth() {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    sessionStorage.removeItem('token');
    sessionStorage.removeItem('user');
    state.token = null;
    state.user = null;
}

function redirectToLogin() {
    clearAuth();
    window.location.href = '/login.html';
}

function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    }[char]));
}