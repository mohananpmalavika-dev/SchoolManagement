'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  Check,
  CheckCheck,
  ClipboardCheck,
  CreditCard,
  GraduationCap,
  Heart,
  Menu,
  MessageCircle,
  Plus,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { BrandMark, BrandName } from './BrandIdentity';

// The public contact is the sales address in the existing school brochure.
const contact = 'mailto:service@omsystemandservice.in?subject=School%20walkthrough%20request';
const experiences = {
  school: {
    label: 'School leaders',
    title: 'See the whole school. Find your next step.',
    description:
      'Start with a clear picture of attendance, fees and upcoming dates. Move straight to the work that needs your attention.',
    tasks: ['Welcome a new student', 'Review attendance', 'Follow up on fees'],
    heading: 'Your school, at a glance',
    greeting: 'A little clarity. A lot more possibility.',
    stat: 'Attendance today',
    value: '96%',
    note: 'A clear view of the school day',
    event: 'Meet the new families',
    time: 'School hall · 10:00 am',
    message: 'The day is taking shape.',
  },
  teacher: {
    label: 'Teachers',
    title: 'Less busywork. More time for bright minds.',
    description:
      'Take attendance, share a lesson and give thoughtful feedback. Keep your classes and family conversations close at hand.',
    tasks: ['Take the class register', 'Share an assignment', 'Message a family'],
    heading: 'Your teaching day',
    greeting: 'A fresh day of little breakthroughs.',
    stat: 'Your next class',
    value: '5A',
    note: 'English · Room 12',
    event: 'Reading together',
    time: 'Class 5A · 10:00 am',
    message: 'Everything for your next lesson.',
  },
  family: {
    label: 'Families',
    title: 'Feel closer to every school day.',
    description:
      'Follow your child’s learning, check homework and keep in touch with teachers. Find school updates and fee information without the back and forth.',
    tasks: ['See homework for today', 'Read a teacher’s update', 'Check fees and receipts'],
    heading: 'Your family’s school day',
    greeting: 'The small moments. The bigger picture.',
    stat: 'Homework to explore',
    value: '3',
    note: 'Shared by your child’s teachers',
    event: 'Parent–teacher meeting',
    time: 'Your next school conversation',
    message: 'You’re part of the conversation.',
  },
} as const;
type Experience = keyof typeof experiences;

function SchoolDayPreview({
  experience = 'school',
  large = false,
}: {
  experience?: Experience;
  large?: boolean;
}) {
  const content = experiences[experience];
  return (
    <div className={'school-day-preview ' + (large ? 'preview-large' : '')}>
      <div className="preview-windowbar">
        <span className="preview-window-dots">
          <i />
          <i />
          <i />
        </span>
        <span>
          <BrandName /> / Your school day
        </span>
        <span className="preview-avatar">A</span>
      </div>
      <div className="preview-body">
        <div className="preview-rail" aria-hidden="true">
          <BrandMark />
          <span className="selected">
            <GraduationCap size={18} />
          </span>
          <Users size={17} />
          <BookOpen size={17} />
          <CreditCard size={17} />
          <MessageCircle size={17} />
          <span className="preview-rail-bottom">
            <Heart size={17} />
          </span>
        </div>
        <div className="school-preview-content">
          <div className="preview-heading">
            <span>YOUR EVERYDAY, TOGETHER</span>
            <span>
              <span className="preview-status-dot" /> A new school day
            </span>
          </div>
          <h3>{content.heading}</h3>
          <p>{content.greeting}</p>
          <div className="preview-welcome">
            <span className="preview-sun" aria-hidden="true">
              ✳
            </span>
            <div>
              <small>A GOOD DAY STARTS HERE</small>
              <strong>{content.message}</strong>
              <span>People. Learning. Possibility.</span>
            </div>
          </div>
          <div className="preview-stats">
            <div>
              <span>{content.stat}</span>
              <strong>
                {content.value}
                <ClipboardCheck size={21} />
              </strong>
              <small>{content.note}</small>
            </div>
            <div>
              <span>School calendar</span>
              <strong>
                Today
                <CalendarDays size={21} />
              </strong>
              <small>Room for what matters</small>
            </div>
          </div>
          <div className="preview-bottom">
            <div className="preview-calendar">
              <span>COMING UP</span>
              <strong>{content.event}</strong>
              <small>{content.time}</small>
              <div className="preview-people">
                <i>AM</i>
                <i>SK</i>
                <i>JL</i>
                <span>Better, together</span>
              </div>
            </div>
            <div className="preview-chart">
              <span>A WEEK OF LEARNING</span>
              <div aria-hidden="true">
                {[45, 65, 53, 83, 73, 94, 85].map((height, index) => (
                  <i key={index} style={{ height: height + '%' }} />
                ))}
              </div>
              <small>Every day makes a difference.</small>
            </div>
          </div>
        </div>
      </div>
      <div className="preview-caption">Illustrative preview · Sample information</div>
    </div>
  );
}

export function SchoolHomepage() {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const [experience, setExperience] = useState<Experience>('school');
  const content = experiences[experience];
  return (
    <div className="school-home">
      <a className="marketing-skip" href="#home-content">
        Skip to content
      </a>
      <header
        className="home-header"
        onKeyDown={(event) => {
          if (event.key === 'Escape' && menuOpen) {
            setMenuOpen(false);
            menuTrigger.current?.focus();
          }
        }}
      >
        <Link href="/" className="brand home-brand" aria-label="Back to home">
          <BrandMark />
          <span>
            <BrandName />
            <small>A BETTER SCHOOL DAY</small>
          </span>
        </Link>
        <nav
          className={'home-nav ' + (menuOpen ? 'is-open' : '')}
          id="home-navigation"
          aria-label="Main navigation"
        >
          <a href="#possibilities" onClick={() => setMenuOpen(false)}>
            Why <BrandName />?
          </a>
          <a href="#school-day" onClick={() => setMenuOpen(false)}>
            A day, simplified
          </a>
          <a href="#questions" onClick={() => setMenuOpen(false)}>
            Questions, answered
          </a>
          <Link href="/login" className="home-mobile-signin">
            Sign in <ArrowUpRight size={16} />
          </Link>
        </nav>
        <div className="home-header-actions">
          <Link href="/login" className="home-signin">
            Sign in <ArrowUpRight size={15} />
          </Link>
          <a href={contact} className="home-button home-button-dark home-header-cta">
            Let’s talk <ArrowUpRight size={16} />
          </a>
          <button
            ref={menuTrigger}
            className="home-menu-button"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-controls="home-navigation"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(!menuOpen)}
          >
            {menuOpen ? <X size={23} /> : <Menu size={23} />}
          </button>
        </div>
      </header>
      <main id="home-content">
        <section className="home-hero">
          <div className="home-hero-copy">
            <span className="home-eyebrow">
              <span /> A LITTLE LESS ADMIN. A LOT MORE SCHOOL.
            </span>
            <h1>
              Make room for
              <br />a <em>better</em>
              <br />
              school day<span className="hero-period">.</span>
            </h1>
            <p>
              Bring your people, learning and everyday school life together. Less chasing. More
              connecting. More time for what matters.
            </p>
            <div className="home-hero-actions">
              <a className="home-button home-button-dark" href={contact}>
                Let’s talk about your school <ArrowUpRight size={18} />
              </a>
              <a className="home-text-link" href="#school-day">
                Take a look around <ArrowDown size={16} />
              </a>
            </div>
            <div className="hero-reassurance">
              <ShieldCheck size={16} />
              <span>One place for your school. A welcome for everyone.</span>
            </div>
          </div>
          <div className="home-hero-visual">
            <div className="hero-visual-topline">
              <span>THOUGHTFULLY CONNECTED.</span>
              <span>BEAUTIFULLY SIMPLE.</span>
            </div>
            <div className="hero-orbit" aria-hidden="true" />
            <div className="hero-preview-wrap">
              <SchoolDayPreview />
            </div>
            <div className="hero-floating-note">
              <span>
                <CheckCheck size={21} />
              </span>
              <div>
                <strong>One less thing to chase.</strong>
                <small>One more moment to teach.</small>
              </div>
              <Sparkles size={17} />
            </div>
            <span className="hero-visual-footnote">
              A fresh perspective on the everyday <ArrowUpRight size={16} />
            </span>
            <span className="hero-star" aria-hidden="true">
              ✳
            </span>
          </div>
        </section>
        <section className="home-ribbon" aria-label="School life, connected">
          <span>
            FROM THE FIRST HELLO
            <br />
            <strong>TO THE NEXT BIG STEP.</strong>
          </span>
          <div>
            <GraduationCap size={21} /> Admissions
          </div>
          <div>
            <ClipboardCheck size={21} /> Attendance
          </div>
          <div>
            <CreditCard size={21} /> Fees & payments
          </div>
          <div>
            <BookOpen size={21} /> Learning
          </div>
          <div>
            <MessageCircle size={21} /> Family connections
          </div>
        </section>
        <section className="home-section home-possibilities" id="possibilities">
          <div className="home-section-heading">
            <div>
              <span className="home-eyebrow">LESS FRICTION. MORE POSSIBILITY.</span>
              <h2>
                School is full of moving parts.
                <br />
                Let’s bring them <em>together.</em>
              </h2>
            </div>
            <p>
              A thoughtful home for the work behind great school days. Clear for your team.
              Welcoming for your families.
            </p>
          </div>
          <div className="home-feature-grid">
            <article className="home-feature feature-admissions">
              <span className="home-feature-icon">
                <GraduationCap size={24} />
              </span>
              <h3>
                A warm welcome.
                <br />A clear next step.
              </h3>
              <p>
                Keep enquiries, applications and student records together, from the first
                conversation to the first day.
              </p>
              <div className="admissions-steps" aria-label="Admission steps">
                <span>
                  <Check size={14} /> Enquiry
                </span>
                <i />
                <span>
                  <Check size={14} /> Application
                </span>
                <i />
                <span className="last">
                  Welcome <Heart size={14} />
                </span>
              </div>
              <span className="feature-footnote">
                ADMISSIONS & STUDENT RECORDS <ArrowUpRight size={18} />
              </span>
            </article>
            <article className="home-feature feature-fees">
              <span className="home-feature-icon">
                <CreditCard size={24} />
              </span>
              <h3>
                Clarity for the office.
                <br />
                Confidence for families.
              </h3>
              <p>
                Find invoices, payments and receipts in one place. Make follow-ups feel like a
                conversation.
              </p>
              <div className="fee-illustration">
                <span>
                  <CheckCheck size={19} />
                </span>
                <div>
                  <strong>Everything in its place.</strong>
                  <small>Invoices · Payments · Receipts</small>
                </div>
              </div>
              <span className="feature-footnote">
                FEES & SCHOOL FINANCES <ArrowUpRight size={18} />
              </span>
            </article>
            <article className="home-feature feature-learning">
              <span className="home-feature-icon">
                <BookOpen size={24} />
              </span>
              <h3>
                Keep learning
                <br />
                at the heart of it.
              </h3>
              <p>
                Give teachers room to teach, and families a clearer view of homework, feedback and
                progress.
              </p>
              <div className="learning-illustration">
                <span>Aa</span>
                <span>1 + 2</span>
                <span>
                  <Sparkles size={27} />
                </span>
              </div>
              <span className="feature-footnote">
                CLASSES & FAMILY CONNECTIONS <ArrowUpRight size={18} />
              </span>
            </article>
          </div>
          <div className="home-more">
            <span>And all the little things that make a school work.</span>
            <p>
              <CalendarDays size={17} /> Timetables <span>·</span>
              <Users size={17} /> Staff <span>·</span>
              <Heart size={17} /> Preschool <span>·</span>
              <ShieldCheck size={17} /> School services
            </p>
          </div>
        </section>
        <section className="home-day-section" id="school-day">
          <div className="home-section home-day-inner">
            <div className="home-day-copy">
              <span className="home-eyebrow">ONE SCHOOL. EVERYONE INCLUDED.</span>
              <h2>
                A little easier.
                <br />
                For <em>everyone.</em>
              </h2>
              <div
                className="home-personas"
                role="group"
                aria-label="Choose whose school day to explore"
              >
                {(Object.keys(experiences) as Experience[]).map((key) => (
                  <button
                    type="button"
                    key={key}
                    aria-pressed={experience === key}
                    aria-controls="school-day-details"
                    onClick={() => setExperience(key)}
                  >
                    {experiences[key].label}
                  </button>
                ))}
              </div>
              <div id="school-day-details" aria-live="polite">
                <h3>{content.title}</h3>
                <p>{content.description}</p>
                <ul>
                  {content.tasks.map((task) => (
                    <li key={task}>
                      <Check size={16} />
                      {task}
                    </li>
                  ))}
                </ul>
              </div>
              <Link className="home-text-link" href="/login">
                Already part of a school? Sign in <ArrowRight size={17} />
              </Link>
            </div>
            <div className="home-day-visual">
              <SchoolDayPreview experience={experience} large />
            </div>
          </div>
        </section>
        <section className="home-section home-start">
          <div className="home-section-heading">
            <div>
              <span className="home-eyebrow">A THOUGHTFUL FIRST STEP.</span>
              <h2>
                Start with your school.
                <br />
                Build from <em>there.</em>
              </h2>
            </div>
            <a className="home-button home-button-outline" href={contact}>
              Plan a conversation <ArrowUpRight size={17} />
            </a>
          </div>
          <div className="home-start-grid">
            {[
              [
                '01',
                'Tell us about your day.',
                'What takes time? What gets missed? Start with the things your school wants to make easier.',
              ],
              [
                '02',
                'See what fits.',
                'Walk through the school tools with your team and talk through the everyday work that matters to you.',
              ],
              [
                '03',
                'Plan your next chapter.',
                'Discuss your school setup, the information you need to bring across, and how your team will get started.',
              ],
            ].map(([number, title, description]) => (
              <article key={number}>
                <span>{number}</span>
                <h3>{title}</h3>
                <p>{description}</p>
              </article>
            ))}
          </div>
        </section>
        <section className="home-section home-faq" id="questions">
          <div>
            <span className="home-eyebrow">A FEW THINGS YOU MIGHT BE WONDERING.</span>
            <h2>
              Good questions.
              <br />
              <em>Clear answers.</em>
            </h2>
            <p>
              Have something else in mind?
              <br />
              <a className="home-text-link" href={contact}>
                Let’s talk it through <ArrowUpRight size={16} />
              </a>
            </p>
          </div>
          <div className="home-faq-list">
            {[
              [
                'Who is it for?',
                'School leaders, office teams, teachers, students and families. Each person signs in to the pages and information their school has made available to them.',
              ],
              [
                'Can our preschool use it too?',
                'Yes. Preschool tools bring daily care, attendance, activities, photos and child development together. Your school can choose preschool, regular school or a combination.',
              ],
              [
                'Do families need a separate account?',
                'Yes. Your school provides family accounts and links each family to their children. Families can then see the updates, learning and fee information shared with them.',
              ],
              [
                'Can we use it on a phone?',
                'Yes. The school pages adapt to phones, tablets and computers. You can also add the school app to your home screen from a supported browser.',
              ],
              [
                'How do we find out about pricing and setup?',
                'Tell us about your school, your team and the tools you need. We can talk through a suitable plan and the steps to get started.',
              ],
            ].map(([question, answer]) => (
              <details key={question}>
                <summary>
                  {question}
                  <Plus size={19} />
                </summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>
        <section className="home-closing">
          <span className="closing-flower" aria-hidden="true">
            ✳
          </span>
          <div>
            <span className="home-eyebrow">GOOD SCHOOL DAYS BEGIN WITH A CONVERSATION.</span>
            <h2>
              Your people.
              <br />
              Their potential.
              <br />
              <em>One connected school.</em>
            </h2>
            <a className="home-button home-button-lime" href={contact}>
              Let’s make room for better <ArrowUpRight size={19} />
            </a>
            <p>Tell us about your school. We’ll take it from there.</p>
          </div>
          <span className="closing-outline" aria-hidden="true" />
        </section>
      </main>
      <footer className="home-footer">
        <div>
          <Link href="/" className="brand home-brand">
            <BrandMark />
            <span>
              <BrandName />
              <small>A BETTER SCHOOL DAY</small>
            </span>
          </Link>
          <p>People. Learning. Possibility.</p>
        </div>
        <div className="home-footer-links">
          <a href="#possibilities">Explore</a>
          <a href={contact}>Get in touch</a>
          <Link href="/login">
            School sign in <ArrowUpRight size={14} />
          </Link>
        </div>
        <span>
          © {new Date().getFullYear()} <BrandName />. Made for the everyday.
        </span>
      </footer>
    </div>
  );
}
