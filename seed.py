import os
from werkzeug.security import generate_password_hash
from app import app, db
from models import User, Subject

def seed_db():
    with app.app_context():
        # Clean existing
        db.drop_all()
        db.create_all()

        # Seed Faculty
        faculty_pwd = generate_password_hash('password123')
        faculty1 = User(username='prof.smith', password_hash=faculty_pwd, name='Prof. Smith', role='faculty')
        db.session.add(faculty1)

        # Seed Students
        student_pwd = generate_password_hash('student123')
        student1 = User(username='24N816722', password_hash=student_pwd, name='Manideep', role='student')
        student2 = User(username='24N81A6723', password_hash=student_pwd, name='Ritesh', role='student')
        db.session.add(student1)
        db.session.add(student2)

        # Seed Subjects
        subj1 = Subject(name='Data Structures', code='CS201')
        subj2 = Subject(name='Database Systems', code='CS202')
        subj3 = Subject(name='Web Technologies', code='CS203')
        db.session.add_all([subj1, subj2, subj3])

        db.session.commit()
        print("Database seeded successfully!")
        print("Faculty login: prof.smith / password123")
        print(f"Student login: {student1.username} / student123")
        print(f"Student login: {student2.username} / student123")

if __name__ == '__main__':
    seed_db()
