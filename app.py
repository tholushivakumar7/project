import os
from datetime import datetime, date
from flask import Flask, render_template, request, redirect, url_for, flash, jsonify
from flask_login import LoginManager, login_user, logout_user, login_required, current_user
from werkzeug.security import generate_password_hash, check_password_hash
from sqlalchemy import func

from models import db, User, Subject, Attendance, LeaveRequest, Notification
app = Flask(__name__)
app.config['SECRET_KEY'] = 'dev-secret-key-123'
app.config['SQLALCHEMY_DATABASE_URI'] = 'sqlite:///attendtrack.db'
app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False

db.init_app(app)

login_manager = LoginManager()
login_manager.login_view = 'login'
login_manager.init_app(app)

@login_manager.user_loader
def load_user(user_id):
    return User.query.get(int(user_id))

@app.route('/')
def index():
    if current_user.is_authenticated:
        if current_user.role == 'student':
            return redirect(url_for('student_dashboard'))
        elif current_user.role == 'faculty':
            return redirect(url_for('faculty_dashboard'))
    return redirect(url_for('login'))

@app.route('/login', methods=['GET', 'POST'])
def login():
    if current_user.is_authenticated:
        return redirect(url_for('index'))
        
    if request.method == 'POST':
        username = request.form.get('username')
        password = request.form.get('password')
        
        user = User.query.filter_by(username=username).first()
        if user and check_password_hash(user.password_hash, password):
            login_user(user)
            return redirect(url_for('index'))
        else:
            flash('Login unsuccessful. Please check username and password.', 'error')
            
    return render_template('login.html')

@app.route('/logout')
@login_required
def logout():
    logout_user()
    return redirect(url_for('login'))

# --- STUDENT ROUTES ---
@app.route('/student/dashboard')
@login_required
def student_dashboard():
    if current_user.role != 'student':
        return redirect(url_for('index'))
    return render_template('student_dashboard.html', user=current_user)

@app.route('/api/student/stats')
@login_required
def student_stats():
    if current_user.role != 'student':
        return jsonify({'error': 'Unauthorized'}), 403
    
    # Calculate attendance percentages
    subjects = Subject.query.all()
    stats = []
    
    total_classes_attended = 0
    total_classes = 0
    
    for subject in subjects:
        records = Attendance.query.filter_by(student_id=current_user.id, subject_id=subject.id).all()
        attended = sum(1 for r in records if r.status == 'Present')
        total = len(records)
        
        total_classes_attended += attended
        total_classes += total
        
        percentage = (attended / total * 100) if total > 0 else 0
        stats.append({
            'subject_name': subject.name,
            'subject_code': subject.code,
            'attended': attended,
            'total': total,
            'percentage': round(percentage, 2)
        })
        
    overall_percentage = (total_classes_attended / total_classes * 100) if total_classes > 0 else 0
    
    # Predictor Logic (Overall 75% target)
    target = 0.75
    classes_needed = 0
    buffer_classes = 0
    
    if total_classes > 0:
        if overall_percentage < 75:
            # How many continuous classes needed to reach 75%
            # (attended + x) / (total + x) >= 0.75
            # attended + x >= 0.75*total + 0.75*x
            # 0.25*x >= 0.75*total - attended
            # x >= 3*total - 4*attended
            classes_needed = max(0, int(3 * total_classes - 4 * total_classes_attended))
        else:
            # How many classes they can safely miss and stay >= 75%
            # attended / (total + y) >= 0.75
            # attended >= 0.75*total + 0.75*y
            # 0.75*y <= attended - 0.75*total
            # y <= (4*attended - 3*total) / 3
            buffer_classes = max(0, int((4 * total_classes_attended - 3 * total_classes) / 3))

    return jsonify({
        'overall_percentage': round(overall_percentage, 2),
        'total_classes_attended': total_classes_attended,
        'total_classes': total_classes,
        'subject_stats': stats,
        'predictor': {
            'classes_needed': classes_needed,
            'buffer_classes': buffer_classes
        }
    })

@app.route('/api/student/leave', methods=['POST'])
@login_required
def request_leave():
    if current_user.role != 'student':
        return jsonify({'error': 'Unauthorized'}), 403
    
    data = request.json
    start_date = datetime.strptime(data['start_date'], '%Y-%m-%d').date()
    end_date = datetime.strptime(data['end_date'], '%Y-%m-%d').date()
    
    new_leave = LeaveRequest(
        student_id=current_user.id,
        start_date=start_date,
        end_date=end_date,
        reason=data['reason']
    )
    db.session.add(new_leave)
    db.session.commit()
    
    # Notify faculty
    faculty_users = User.query.filter_by(role='faculty').all()
    for faculty in faculty_users:
        notif = Notification(user_id=faculty.id, message=f"New leave request from {current_user.name}")
        db.session.add(notif)
    db.session.commit()
    
    return jsonify({'success': True, 'message': 'Leave request submitted successfully.'})

@app.route('/api/student/leaves')
@login_required
def get_user_leaves():
    if current_user.role != 'student':
        return jsonify({'error': 'Unauthorized'}), 403
    leaves = LeaveRequest.query.filter_by(student_id=current_user.id).order_by(LeaveRequest.id.desc()).all()
    return jsonify([{
        'id': l.id,
        'start_date': l.start_date.strftime('%Y-%m-%d'),
        'end_date': l.end_date.strftime('%Y-%m-%d'),
        'reason': l.reason,
        'status': l.status
    } for l in leaves])

# --- FACULTY ROUTES ---
@app.route('/faculty/dashboard')
@login_required
def faculty_dashboard():
    if current_user.role != 'faculty':
        return redirect(url_for('index'))
    return render_template('faculty_dashboard.html', user=current_user)

@app.route('/api/faculty/data')
@login_required
def faculty_data():
    if current_user.role != 'faculty':
        return jsonify({'error': 'Unauthorized'}), 403
        
    students = User.query.filter_by(role='student').all()
    subjects = Subject.query.all()
    leaves = LeaveRequest.query.order_by(LeaveRequest.id.desc()).all()
    
    return jsonify({
        'students': [{'id': s.id, 'name': s.name, 'username': s.username} for s in students],
        'subjects': [{'id': s.id, 'name': s.name, 'code': s.code} for s in subjects],
        'leave_requests': [{
            'id': l.id,
            'student_name': l.student.name,
            'start_date': l.start_date.strftime('%Y-%m-%d'),
            'end_date': l.end_date.strftime('%Y-%m-%d'),
            'reason': l.reason,
            'status': l.status
        } for l in leaves]
    })

@app.route('/api/faculty/mark_attendance', methods=['POST'])
@login_required
def mark_attendance():
    if current_user.role != 'faculty':
        return jsonify({'error': 'Unauthorized'}), 403
        
    data = request.json
    subject_id = data.get('subject_id')
    date_str = data.get('date')
    mark_date = datetime.strptime(date_str, '%Y-%m-%d').date()
    attendance_data = data.get('attendance') # list of {student_id: int, status: str}
    
    for item in attendance_data:
        # Check if record already exists
        record = Attendance.query.filter_by(
            student_id=item['student_id'],
            subject_id=subject_id,
            date=mark_date
        ).first()
        
        if record:
            record.status = item['status']
            record.marked_by_id = current_user.id
        else:
            new_record = Attendance(
                date=mark_date,
                status=item['status'],
                student_id=item['student_id'],
                subject_id=subject_id,
                marked_by_id=current_user.id
            )
            db.session.add(new_record)
            
    db.session.commit()
    return jsonify({'success': True, 'message': 'Attendance marked successfully.'})

@app.route('/api/faculty/update_leave/<int:leave_id>', methods=['POST'])
@login_required
def update_leave(leave_id):
    if current_user.role != 'faculty':
        return jsonify({'error': 'Unauthorized'}), 403
        
    data = request.json
    status = data.get('status')
    
    leave = LeaveRequest.query.get(leave_id)
    if not leave:
        return jsonify({'error': 'Leave not found'}), 404
        
    if status in ['Approved', 'Rejected']:
        leave.status = status
        db.session.commit()
        
        # Notify student
        notif = Notification(user_id=leave.student_id, message=f"Your leave request for {leave.start_date.strftime('%Y-%m-%d')} has been {status}.")
        db.session.add(notif)
        db.session.commit()
        
        return jsonify({'success': True})
        
    return jsonify({'error': 'Invalid status'}), 400

@app.route('/api/notifications')
@login_required
def get_notifications():
    notifications = Notification.query.filter_by(user_id=current_user.id).order_by(Notification.id.desc()).all()
    return jsonify([{
        'id': n.id,
        'message': n.message,
        'is_read': n.is_read,
        'created_at': n.created_at.strftime('%Y-%m-%d %H:%M:%S')
    } for n in notifications])

@app.route('/api/notifications/mark_read', methods=['POST'])
@login_required
def mark_notifications_read():
    Notification.query.filter_by(user_id=current_user.id, is_read=False).update({'is_read': True})
    db.session.commit()
    return jsonify({'success': True})

if __name__ == '__main__':
    with app.app_context():
        db.create_all()
    app.run(debug=True, port=5000)
