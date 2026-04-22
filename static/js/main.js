// Common elements and utilities

async function fetchJSON(url, options = {}) {
    const res = await fetch(url, options);
    const data = await res.json();
    return data;
}

// Student Dashboard Logic
async function loadStudentData() 
{
    if (!document.getElementById('attendanceChart')) return;

    try {
        // Fetch stats
        const stats = await fetchJSON('/api/student/stats');

        if (stats.error) {
            console.error('Error loading stats:', stats.error);
            return;
        }

        // Update Overview Cards
        document.getElementById('overall-percentage').innerText = `${stats.overall_percentage}%`;
        document.getElementById('classes-info').innerText = `${stats.total_classes_attended} / ${stats.total_classes} classes attended`;

        const predictorInfo = document.getElementById('predictor-info');
        if (stats.overall_percentage < 75) {
            predictorInfo.style.borderLeftColor = 'var(--danger)';
            predictorInfo.innerHTML = `
                <p>You are below the 75% threshold.</p>
                <p>You need to attend <strong>${stats.predictor.classes_needed}</strong> more consecutive classes to reach 75%.</p>
            `;
        } else {
            predictorInfo.style.borderLeftColor = 'var(--success)';
            predictorInfo.innerHTML = `
                <p>You are maintaining good attendance!</p>
                <p>You can safely miss <strong>${stats.predictor.buffer_classes}</strong> classes and stay at or above 75%.</p>
            `;
        }

        // Render Chart
        const ctx = document.getElementById('attendanceChart').getContext('2d');
        const labels = stats.subject_stats.map(s => s.subject_code);
        const data = stats.subject_stats.map(s => s.percentage);

        new Chart(ctx, {
            type: 'bar',
            data: {
                labels: labels,
                datasets: [{
                    label: 'Attendance %',
                    data: data,
                    backgroundColor: 'rgba(75, 232, 133, 0.6)',
                    borderColor: 'rgba(0, 0, 0, 1)',
                    borderWidth: 1,
                borderRadius: 4
            }]
        },
        options: {
            responsive: true,
            scales: {
                y: {
                    beginAtZero: true,
                    max: 100
                }
            }
        }
    });

    // Load Leaves
    loadStudentLeaves();

    // Leave form handler
    document.getElementById('leave-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const start_date = document.getElementById('start_date').value;
        const end_date = document.getElementById('end_date').value;
        const reason = document.getElementById('reason').value;

        const res = await fetch('/api/student/leave', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ start_date, end_date, reason })
        });
        const result = await res.json();
        if (result.success) {
            alert('Leave requested successfully');
            document.getElementById('leave-form').reset();
            loadStudentLeaves();
        }
    });
    } catch (error) {
        console.error('Error loading student data:', error);
    }
}

async function loadStudentLeaves() {
    const leaves = await fetchJSON('/api/student/leaves');
    const tbody = document.querySelector('#leaves-table tbody');
    tbody.innerHTML = '';

    leaves.forEach(leaf => {
        const tr = document.createElement('tr');
        const badgeClass = `badge-${leaf.status.toLowerCase()}`;
        tr.innerHTML = `
            <td>${leaf.start_date} to ${leaf.end_date}</td>
            <td><span class="badge ${badgeClass}">${leaf.status}</span></td>
        `;
        tbody.appendChild(tr);
    });
}

// Faculty Dashboard Logic
async function loadFacultyData() {
    if (!document.getElementById('students-table')) return;

    try {
        const data = await fetchJSON('/api/faculty/data');

        if (data.error) {
            console.error('Error loading faculty data:', data.error);
            return;
        }

        // Populate Subjects Dropdown
        const subjectSelect = document.getElementById('subject_id');
        subjectSelect.innerHTML = '';
        data.subjects.forEach(sub => {
            const opt = document.createElement('option');
            opt.value = sub.id;
            opt.textContent = `${sub.code} - ${sub.name}`;
            subjectSelect.appendChild(opt);
        });

        // Populate Students for Attendance
        const studentsTbody = document.querySelector('#students-table tbody');
        studentsTbody.innerHTML = '';
        data.students.forEach(student => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${student.name}</td>
                <td>${student.username}</td>
                <td>
                    <select class="attendance-status" data-student-id="${student.id}">
                        <option value="Present">Present</option>
                    <option value="Absent">Absent</option>
                </select>
            </td>
        `;
        studentsTbody.appendChild(tr);
    });

    // Populate Leaves
    renderFacultyLeaves(data.leave_requests);

    // Mark Attendance Form Submission
    document.getElementById('mark-attendance-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const subject_id = document.getElementById('subject_id').value;
        const date = document.getElementById('date').value;

        const attendanceData = [];
        document.querySelectorAll('.attendance-status').forEach(select => {
            attendanceData.push({
                student_id: select.getAttribute('data-student-id'),
                status: select.value
            });
        });

        const res = await fetch('/api/faculty/mark_attendance', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ subject_id, date, attendance: attendanceData })
        });
        const result = await res.json();
        if (result.success) {
            alert('Attendance marked successfully!');
            loadFacultyData(); // Refresh data after marking
        }
    });
    } catch (error) {
        console.error('Error loading faculty data:', error);
    }
}

function renderFacultyLeaves(leaves) {
    const tbody = document.querySelector('#faculty-leaves-table tbody');
    tbody.innerHTML = '';

    leaves.forEach(leaf => {
        const tr = document.createElement('tr');
        const badgeClass = `badge-${leaf.status.toLowerCase()}`;

        let actionButtons = '';
        if (leaf.status === 'Pending') {
            actionButtons = `
                <button type="button" class="btn-success" onclick="updateLeaveStatus(${leaf.id}, 'Approved')">Approve</button>
                <button type="button" class="btn-danger" onclick="updateLeaveStatus(${leaf.id}, 'Rejected')">Reject</button>
            `;
        } else {
            actionButtons = `<span class="badge ${badgeClass}">${leaf.status}</span>`;
        }

        tr.innerHTML = `
            <td>${leaf.student_name}</td>
            <td>${leaf.start_date} to ${leaf.end_date}</td>
            <td>${leaf.reason}</td>
            <td>${actionButtons}</td>
        `;
        tbody.appendChild(tr);
    });
}

async function updateLeaveStatus(leaveId, status) {
    const res = await fetch(`/api/faculty/update_leave/${leaveId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status })
    });
    const result = await res.json();
    if (result.success) {
        // Refresh faculty data
        loadFacultyData();
    }
}

// Notification UI script
let seenNotificationIds = new Set();
let isFirstFetch = true;

document.addEventListener('DOMContentLoaded', () => {
    const navButtons = document.querySelector('.nav-buttons');
    if (navButtons) {
        const notifBtn = document.createElement('button');
        notifBtn.className = 'btn-secondary btn-sm';
        notifBtn.innerHTML = 'Notifications <span id="notif-count" style="background: var(--danger); color: white; border-radius: 50%; padding: 2px 6px; font-size: 10px; display: none;">0</span>';
        notifBtn.onclick = showNotifications;
        navButtons.insertBefore(notifBtn, navButtons.firstChild);
        
        const notifContainer = document.createElement('div');
        notifContainer.id = 'notif-container';
        notifContainer.style.cssText = 'position: absolute; top: 60px; right: 20px; width: 300px; background: rgba(255, 255, 255, 0.95); border: 1px solid rgba(255, 255, 255, 0.3); border-radius: 12px; box-shadow: 0 8px 32px rgba(0, 0, 0, 0.1); display: none; z-index: 1000; max-height: 400px; overflow-y: auto; padding: 15px; backdrop-filter: blur(10px); color: var(--text-dark);';
        document.body.appendChild(notifContainer);

        fetchNotifications();
        setInterval(fetchNotifications, 5000); // Check every 5s for real-time feel
    }
});

function playPopSound() {
    try {
        const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = audioCtx.createOscillator();
        const gainNode = audioCtx.createGain();
        
        osc.type = 'sine';
        osc.frequency.setValueAtTime(600, audioCtx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(1200, audioCtx.currentTime + 0.1);
        
        gainNode.gain.setValueAtTime(0, audioCtx.currentTime);
        gainNode.gain.linearRampToValueAtTime(0.3, audioCtx.currentTime + 0.02);
        gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.2);
        
        osc.connect(gainNode);
        gainNode.connect(audioCtx.destination);
        
        osc.start();
        osc.stop(audioCtx.currentTime + 0.2);
    } catch(e) {
        console.error("Audio playback error", e);
    }
}

function showToast(message) {
    const toast = document.createElement('div');
    toast.style.cssText = 'position: fixed; bottom: 20px; right: 20px; background: var(--primary-color, #4a90e2); color: white; padding: 15px 20px; border-radius: 8px; box-shadow: 0 4px 12px rgba(0,0,0,0.2); z-index: 10000; transform: translateY(100px); opacity: 0; transition: all 0.3s cubic-bezier(0.68, -0.55, 0.265, 1.55);';
    toast.innerHTML = `<strong style="font-size:12px;opacity:0.8;">New Notification:</strong><br><span style="font-size:14px">${message}</span>`;
    document.body.appendChild(toast);
    
    // Animate in
    setTimeout(() => {
        toast.style.transform = 'translateY(0)';
        toast.style.opacity = '1';
    }, 50);
    
    // Animate out
    setTimeout(() => {
        toast.style.transform = 'translateY(100px)';
        toast.style.opacity = '0';
        setTimeout(() => toast.remove(), 300);
    }, 4000);
}

async function fetchNotifications() {
    try {
        const res = await fetch('/api/notifications');
        if (res.ok) {
            const notifications = await res.json();
            const unread = notifications.filter(n => !n.is_read);
            
            let hasNew = false;
            let newestMessage = '';
            
            unread.forEach(n => {
                if (!seenNotificationIds.has(n.id)) {
                    seenNotificationIds.add(n.id);
                    hasNew = true;
                    newestMessage = n.message;
                }
            });
            
            if (hasNew && !isFirstFetch) {
                playPopSound();
                showToast(newestMessage);
            }
            
            isFirstFetch = false;

            const countBadge = document.getElementById('notif-count');
            if (unread.length > 0) {
                countBadge.textContent = unread.length;
                countBadge.style.display = 'inline-block';
            } else {
                countBadge.style.display = 'none';
            }
            
            const container = document.getElementById('notif-container');
            if (notifications.length === 0) {
                container.innerHTML = '<p style="text-align:center; color:#666; margin: 0;">No notifications</p>';
            } else {
                container.innerHTML = '<h4 style="margin-top: 0; margin-bottom: 10px; color: var(--primary-color);">Notifications</h4>' + notifications.map(n => 
                    `<div style="padding: 10px; margin-bottom: 8px; border-radius: 8px; background: ${n.is_read ? 'rgba(0,0,0,0.03)' : 'rgba(74, 144, 226, 0.1)'}; border-left: 3px solid ${n.is_read ? 'transparent' : 'var(--primary-color)'};">
                        <p style="margin: 0 0 5px 0; font-size: 14px;">${n.message}</p>
                        <small style="color: #666; font-size: 11px;">${n.created_at}</small>
                    </div>`
                ).join('');
            }
        }
    } catch(e) {
        console.error("Failed to load notifications", e);
    }
}

async function showNotifications() {
    const container = document.getElementById('notif-container');
    if (container.style.display === 'none') {
        container.style.display = 'block';
        fetchNotifications();
        try {
            await fetch('/api/notifications/mark_read', { method: 'POST' });
            // clear unread from set if we marked them visually (optional, server handles it)
            setTimeout(fetchNotifications, 1000);
        } catch(e) {}
    } else {
        container.style.display = 'none';
    }
}
